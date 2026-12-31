import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { now, type Ctx } from './context';
import { requireRole, requireWrite, tenant, type Principal } from './access';
import { invalid, notFound } from './errors';
import { decrypt, encrypt, hmacHex, randomToken } from './crypto';
import { audit } from './audit';

export const WEBHOOK_EVENTS = ['message.status', 'message.inbound', 'campaign.completed', 'payment.succeeded', 'test'] as const;
const BACKOFF_SECONDS = [60, 300, 1800, 7200, 43200];
const MAX_ATTEMPTS = BACKOFF_SECONDS.length + 1;

export function isPrivateIp(raw: string): boolean {
  let ip = raw.toLowerCase();
  // IPv4 written inside IPv6 (::ffff:127.0.0.1 or ::ffff:7f00:1) is checked as IPv4.
  const mapped = ip.match(/^::ffff:(?:0:)?(.+)$/);
  if (mapped) {
    const rest = mapped[1]!;
    if (rest.includes('.')) ip = rest;
    else {
      const [hi = '0', lo = '0'] = rest.split(':');
      const h = parseInt(hi, 16), l = parseInt(lo, 16);
      ip = [h >> 8, h & 255, l >> 8, l & 255].join('.');
    }
  }
  if (ip.includes(':')) return ip === '::1' || ip === '::' || /^(fc|fd|fe[89ab]|ff)/.test(ip) || ip.startsWith('64:ff9b:') || ip.startsWith('2001:db8');
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return a === 10 || a === 127 || a === 0 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || (a === 100 && b >= 64 && b <= 127);
}

/** Blocks webhooks to internal addresses (SSRF). Plain http is allowed outside production only. */
export async function assertSafeUrl(ctx: Ctx, raw: string) {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw invalid('Enter a valid URL', { field: 'url' });
  }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ctx.config.nodeEnv !== 'production')) throw invalid('Webhook URLs must use https', { field: 'url' });
  if (ctx.config.nodeEnv !== 'production' && ctx.config.nodeEnv !== 'staging') return u;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((r) => r.address);
  if (!ips.length || ips.some(isPrivateIp) || host === 'localhost') throw invalid('This webhook address is not allowed', { field: 'url' });
  return u;
}

export async function createWebhook(ctx: Ctx, p: Principal, input: { url: string; events: string[] }) {
  const accountId = requireRole(p, ['owner']);
  requireWrite(p);
  await assertSafeUrl(ctx, input.url);
  const events = input.events.filter((e) => (WEBHOOK_EVENTS as readonly string[]).includes(e));
  if (!events.length) throw invalid('Choose at least one event', { field: 'events' });
  const secret = `whsec_${randomToken(24)}`;
  const ep = await ctx.db.webhookEndpoint.create({ data: { accountId, url: input.url, events, secretEnc: encrypt(secret, ctx.config.encryptionKey) } });
  await audit(ctx, { type: 'user', userId: p.userId, accountId }, 'webhook.create', 'WebhookEndpoint', ep.id, null, { url: ep.url, events });
  return { endpoint: { ...ep, secretEnc: undefined }, secret };
}

export async function listWebhooks(ctx: Ctx, p: Principal) {
  const rows = await ctx.db.webhookEndpoint.findMany({ where: { accountId: tenant(p) }, orderBy: { createdAt: 'desc' } });
  return rows.map(({ secretEnc: _s, ...r }) => r);
}

export async function deleteWebhook(ctx: Ctx, p: Principal, id: string) {
  const accountId = requireRole(p, ['owner']);
  requireWrite(p);
  const r = await ctx.db.webhookEndpoint.deleteMany({ where: { id, accountId } });
  if (!r.count) throw notFound('Webhook');
  await audit(ctx, { type: 'user', userId: p.userId, accountId }, 'webhook.delete', 'WebhookEndpoint', id);
}

export async function listDeliveries(ctx: Ctx, p: Principal, endpointId: string, limit = 50) {
  const ep = await ctx.db.webhookEndpoint.findFirst({ where: { id: endpointId, accountId: tenant(p) } });
  if (!ep) throw notFound('Webhook');
  return ctx.db.webhookDelivery.findMany({ where: { endpointId }, orderBy: { createdAt: 'desc' }, take: Math.min(limit, 200) });
}

/** Queues an event to every active endpoint of the account that subscribed to it. */
export async function emitEvent(ctx: Ctx, accountId: string, event: string, data: Record<string, unknown>) {
  const eps = await ctx.db.webhookEndpoint.findMany({ where: { accountId, active: true, events: { has: event } } });
  for (const ep of eps) {
    const d = await ctx.db.webhookDelivery.create({ data: { endpointId: ep.id, event, payload: { id: `evt_${randomToken(12)}`, type: event, created: now(ctx).toISOString(), data } as never } });
    await ctx.queue.enqueue('webhook.deliver', { deliveryId: d.id }, { jobId: `wh-${d.id}-0` });
  }
  return eps.length;
}

export async function sendTestWebhook(ctx: Ctx, p: Principal, endpointId: string) {
  const accountId = requireRole(p, ['owner']);
  const ep = await ctx.db.webhookEndpoint.findFirst({ where: { id: endpointId, accountId } });
  if (!ep) throw notFound('Webhook');
  const d = await ctx.db.webhookDelivery.create({ data: { endpointId: ep.id, event: 'test', payload: { id: `evt_${randomToken(12)}`, type: 'test', created: now(ctx).toISOString(), data: { message: 'This is a test event from PHOTOASMS' } } } });
  await ctx.queue.enqueue('webhook.deliver', { deliveryId: d.id }, { jobId: `wh-${d.id}-0` });
  return d;
}

/** Signature: X-Photoasms-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "<t>.<body>"> */
export function signPayload(secret: string, body: string, t: number) {
  return `t=${t},v1=${hmacHex(secret, `${t}.${body}`)}`;
}

export function verifySignature(secret: string, body: string, header: string, toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000)): boolean {
  const parts = Object.fromEntries(header.split(',').map((kv) => kv.split('=') as [string, string]));
  const t = Number(parts.t);
  if (!t || Math.abs(nowSec - t) > toleranceSec) return false;
  return hmacHex(secret, `${t}.${body}`) === parts.v1;
}

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal; redirect?: 'manual' }) => Promise<{ status: number }>;

/** Worker job: one delivery attempt; schedules the next retry with backoff on failure. */
export async function deliverWebhook(ctx: Ctx & { fetchImpl?: FetchLike }, deliveryId: string) {
  const d = await ctx.db.webhookDelivery.findUnique({ where: { id: deliveryId }, include: { endpoint: true } });
  if (!d || d.status === 'delivered' || d.status === 'failed') return d;
  const body = JSON.stringify(d.payload);
  const t = Math.floor(now(ctx).getTime() / 1000);
  const secret = decrypt(d.endpoint.secretEnc, ctx.config.encryptionKey);
  let status = 0;
  let error: string | null = null;
  try {
    await assertSafeUrl(ctx, d.endpoint.url);
    const f = ctx.fetchImpl ?? (fetch as unknown as FetchLike);
    const res = await f(d.endpoint.url, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json', 'User-Agent': 'PHOTOASMS-Webhooks/1.0', 'X-Photoasms-Event': d.event, 'X-Photoasms-Delivery': d.id, 'X-Photoasms-Signature': signPayload(secret, body, t) }, body, signal: AbortSignal.timeout(10_000) });
    status = res.status;
  } catch (e) {
    error = (e as Error).message.slice(0, 300);
  }
  const attempts = d.attempts + 1;
  if (status >= 200 && status < 300) {
    return ctx.db.webhookDelivery.update({ where: { id: d.id }, data: { status: 'delivered', attempts, lastStatus: status, lastError: null, deliveredAt: now(ctx), nextRetryAt: null } });
  }
  if (attempts >= MAX_ATTEMPTS) return ctx.db.webhookDelivery.update({ where: { id: d.id }, data: { status: 'failed', attempts, lastStatus: status || null, lastError: error ?? `HTTP ${status}`, nextRetryAt: null } });
  const delay = BACKOFF_SECONDS[attempts - 1]! * 1000;
  const updated = await ctx.db.webhookDelivery.update({ where: { id: d.id }, data: { status: 'retrying', attempts, lastStatus: status || null, lastError: error ?? `HTTP ${status}`, nextRetryAt: new Date(now(ctx).getTime() + delay) } });
  await ctx.queue.enqueue('webhook.deliver', { deliveryId: d.id }, { delayMs: delay, jobId: `wh-${d.id}-${attempts}` });
  return updated;
}
