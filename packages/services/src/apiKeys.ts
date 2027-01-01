import { now, type Ctx } from './context';
import { requireRole, requireWrite, tenant, type Principal } from './access';
import { invalid, notFound, unauthorized } from './errors';
import { randomToken, safeEqual, sha256 } from './crypto';
import { audit } from './audit';

export const API_SCOPES = ['messages:send', 'messages:read', 'contacts:read', 'contacts:write', 'balance:read'] as const;

/** What a test key can hold: it never reaches contacts. */
export const TEST_SCOPES = ['messages:send', 'messages:read', 'balance:read'] as const;

/**
 * Keys look like pa_live_<prefix>_<secret>. Only a hash is stored; the full key is shown once.
 * Test keys (testMode) go to the sandbox: free, and nothing reaches a phone.
 */
export async function createApiKey(ctx: Ctx, p: Principal, input: { name: string; scopes: string[]; testMode?: boolean }) {
  const accountId = requireRole(p, ['owner']);
  requireWrite(p);
  const testMode = input.testMode === true;
  const scopes = testMode ? [...TEST_SCOPES] : input.scopes.filter((s) => (API_SCOPES as readonly string[]).includes(s));
  if (!scopes.length) throw invalid('Choose at least one permission', { field: 'scopes' });
  if (!input.name.trim()) throw invalid('Name the key', { field: 'name' });
  const prefix = randomToken(6).replace(/[^A-Za-z0-9]/g, 'x').slice(0, 8);
  const secret = randomToken(24);
  const env = !testMode && ctx.config.nodeEnv === 'production' ? 'live' : 'test';
  const key = `pa_${env}_${prefix}_${secret}`;
  const row = await ctx.db.apiKey.create({ data: { accountId, name: input.name.trim(), prefix, hash: sha256(key), scopes, testMode, createdBy: p.userId } });
  await audit(ctx, { type: 'user', userId: p.userId, accountId }, 'api_key.create', 'ApiKey', row.id, null, { name: row.name, scopes, prefix, testMode });
  return { key, apiKey: { ...row, hash: undefined } };
}

export async function listApiKeys(ctx: Ctx, p: Principal) {
  requireRole(p, ['owner']);
  const rows = await ctx.db.apiKey.findMany({ where: { accountId: tenant(p) }, orderBy: { createdAt: 'desc' } });
  return rows.map(({ hash: _h, ...r }) => r);
}

export async function revokeApiKey(ctx: Ctx, p: Principal, id: string) {
  const accountId = requireRole(p, ['owner']);
  requireWrite(p);
  const k = await ctx.db.apiKey.findFirst({ where: { id, accountId } });
  if (!k) throw notFound('API key');
  await ctx.db.apiKey.update({ where: { id }, data: { revokedAt: now(ctx) } });
  await audit(ctx, { type: 'user', userId: p.userId, accountId }, 'api_key.revoke', 'ApiKey', id, { revokedAt: null }, { revokedAt: now(ctx) });
}

export async function principalFromApiKey(ctx: Ctx, raw: string | undefined, ip?: string): Promise<Principal> {
  const m = raw?.match(/^pa_(live|test)_([A-Za-z0-9]{8})_([A-Za-z0-9_-]+)$/);
  if (!m) throw unauthorized('Missing or malformed API key');
  const k = await ctx.db.apiKey.findUnique({ where: { prefix: m[2] }, include: { account: true } });
  if (!k || k.revokedAt || !safeEqual(k.hash, sha256(raw!))) throw unauthorized('Invalid API key');
  if (k.account.status === 'suspended') throw unauthorized('Account suspended');
  if (!k.lastUsedAt || now(ctx).getTime() - k.lastUsedAt.getTime() > 60_000) await ctx.db.apiKey.update({ where: { id: k.id }, data: { lastUsedAt: now(ctx) } });
  return { userId: k.createdBy, accountId: k.accountId, role: 'owner', staffRole: null, apiKeyId: k.id, scopes: k.scopes, testMode: k.testMode, ip };
}
