import { calculateSegments, normalizeTzPhone, optOutLine } from '@photoasms/core';
import type { MessageType, Prisma } from '@photoasms/db';
import { now, type Ctx } from './context';
import { requireScope, type Principal } from './access';
import { AppError, invalid, notFound } from './errors';
import { checkContent } from './content';
import { networkOf } from './pricing';
import { assertCanUseSender } from './senderIds';
import { getSetting } from './settings';
import { randomToken } from './crypto';

/**
 * Sandbox for test API keys. It answers like the live API but nothing is sent, nothing is charged, and it never
 * reads the customer's contacts, wallet or messages. Results depend on the last four digits of the number:
 *   ...0000 → failed, ...9999 → rejected, ...9997 → stays "sent" (no delivery report), anything else → delivered.
 */
const DAILY_LIMIT = 1000;
export const SANDBOX_BULK_LIMIT = 100;

/** The account of a test key. Anything else is refused, so live traffic can never end up here. */
export function sandboxAccount(p: Principal, scope: string): string {
  if (!p.testMode || !p.accountId) throw new AppError('live_key_not_allowed', 'This only works with a test key', 403);
  requireScope(p, scope);
  return p.accountId;
}

function outcome(e164: string): { status: 'delivered' | 'failed' | 'rejected' | 'sent'; errorCode: string | null } {
  const tail = e164.slice(-4);
  if (tail === '0000') return { status: 'failed', errorCode: 'ABSENT_SUBSCRIBER' };
  if (tail === '9999') return { status: 'rejected', errorCode: 'TEST_REJECTED' };
  if (tail === '9997') return { status: 'sent', errorCode: null };
  return { status: 'delivered', errorCode: null };
}

export async function checkSandboxLimit(ctx: Ctx, accountId: string, adding: number) {
  const used = await ctx.db.sandboxMessage.count({ where: { accountId, createdAt: { gte: new Date(now(ctx).getTime() - 86400_000) } } });
  if (used + adding > DAILY_LIMIT) throw new AppError('test_limit', `Test keys can simulate up to ${DAILY_LIMIT} messages per day`, 429);
}

interface TestSend {
  body: string;
  messageType: MessageType;
  senderName?: string | null;
  addOptOut?: boolean;
}

async function prepare(ctx: Ctx, accountId: string, input: TestSend) {
  if (!input.body.trim()) throw invalid('Write a message', { field: 'body' });
  await assertCanUseSender(ctx, accountId, input.senderName);
  const [maxSegments, defaultSender, inboundNumber, content] = await Promise.all([getSetting(ctx, 'maxSegments'), getSetting(ctx, 'defaultSenderId'), getSetting(ctx, 'inboundNumber'), checkContent(ctx, input.body)]);
  let body = input.body.trim();
  if (input.messageType === 'promotional' && (input.addOptOut ?? true)) body += `\n${optOutLine('en', { inboundNumber, linkUrl: `${ctx.config.appUrl.replace(/\/$/, '')}/o/testtest` })}`;
  const seg = calculateSegments(body);
  const errors = [...(seg.segments > maxSegments ? ['too_many_segments'] : []), ...(content.action === 'block' ? ['blocked_content'] : [])];
  if (errors.length) throw new AppError('cannot_send', `Cannot send: ${errors.join(', ')}`, 422);
  return { body, encoding: seg.encoding, segments: seg.segments, messageType: input.messageType, senderName: input.senderName || defaultSender };
}

async function row(ctx: Ctx, accountId: string, e164: string, prepared: Awaited<ReturnType<typeof prepare>>): Promise<Prisma.SandboxMessageUncheckedCreateInput> {
  const t = now(ctx);
  const o = outcome(e164);
  return { id: `test_${randomToken(15)}`, accountId, toE164: e164, network: await networkOf(ctx, e164), ...prepared, ...o, createdAt: t, submittedAt: o.status === 'rejected' ? null : t, finalAt: o.status === 'sent' ? null : t };
}

export async function sendTest(ctx: Ctx, p: Principal, input: TestSend & { to: string; idempotencyKey?: string }) {
  const accountId = sandboxAccount(p, 'messages:send');
  const prior = () => ctx.db.sandboxMessage.findUnique({ where: { accountId_idempotencyKey: { accountId, idempotencyKey: input.idempotencyKey! } } });
  if (input.idempotencyKey) {
    const m = await prior();
    if (m) return { message: m, duplicate: true };
  }
  const n = normalizeTzPhone(input.to);
  if (!n.ok) throw invalid('Invalid phone number', { field: 'to', reason: n.reason });
  await checkSandboxLimit(ctx, accountId, 1);
  const data = { ...(await row(ctx, accountId, n.e164, await prepare(ctx, accountId, input))), idempotencyKey: input.idempotencyKey ?? null };
  try {
    return { message: await ctx.db.sandboxMessage.create({ data }), duplicate: false };
  } catch (e) {
    const m = (e as Prisma.PrismaClientKnownRequestError).code === 'P2002' && input.idempotencyKey ? await prior() : null;
    if (m) return { message: m, duplicate: true };
    throw e;
  }
}

/** Simulated bulk send: the batch id stands in for the campaign id. */
export async function sendTestBulk(ctx: Ctx, p: Principal, input: TestSend & { to: string[] }) {
  const accountId = sandboxAccount(p, 'messages:send');
  if (input.to.length > SANDBOX_BULK_LIMIT) throw invalid(`Test keys can simulate up to ${SANDBOX_BULK_LIMIT} numbers per bulk send`, { field: 'to' });
  const prepared = await prepare(ctx, accountId, input);
  const valid = new Set<string>();
  const bad: { input: string; reason: string }[] = [];
  let duplicates = 0;
  for (const raw of input.to) {
    const n = normalizeTzPhone(raw);
    if (!n.ok) bad.push({ input: raw, reason: n.reason });
    else if (valid.has(n.e164)) duplicates++;
    else valid.add(n.e164);
  }
  if (!valid.size) throw new AppError('cannot_send', 'Cannot send: no_recipients', 422);
  await checkSandboxLimit(ctx, accountId, valid.size);
  const batchId = `test_${randomToken(15)}`;
  const rows = await Promise.all([...valid].map((e164) => row(ctx, accountId, e164, prepared)));
  await ctx.db.sandboxMessage.createMany({ data: rows.map((r) => ({ ...r, batchId })) });
  return { batchId, recipients: valid.size, invalid: bad, duplicates };
}

export async function getTestMessage(ctx: Ctx, p: Principal, id: string) {
  const accountId = sandboxAccount(p, 'messages:read');
  const m = await ctx.db.sandboxMessage.findFirst({ where: { id, accountId } });
  if (!m) throw notFound('Message');
  return m;
}

export async function listTestMessages(ctx: Ctx, p: Principal, q: { status?: string; to?: string; batchId?: string; network?: string; from?: Date; until?: Date; cursor?: string; limit: number }) {
  const accountId = sandboxAccount(p, 'messages:read');
  const rows = await ctx.db.sandboxMessage.findMany({
    where: { accountId, status: q.status as never, batchId: q.batchId, network: q.network as never, ...(q.to ? { toE164: { contains: q.to.replace(/\s/g, '') } } : {}), createdAt: { gte: q.from, lte: q.until } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: q.limit + 1,
    ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
  });
  return { items: rows.slice(0, q.limit), nextCursor: rows.length > q.limit ? rows[q.limit - 1]!.id : null };
}

export async function getTestBatch(ctx: Ctx, p: Principal, batchId: string) {
  const accountId = sandboxAccount(p, 'messages:read');
  const stats = await ctx.db.sandboxMessage.groupBy({ by: ['network', 'status'], where: { accountId, batchId }, _count: { _all: true } });
  if (!stats.length) throw notFound('Campaign');
  return { id: batchId, recipients: stats.reduce((a, s) => a + s._count._all, 0), stats: stats.map((s) => ({ network: s.network, status: s.status, count: s._count._all, priceMicros: 0n })) };
}
