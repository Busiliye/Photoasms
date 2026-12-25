import 'server-only';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { loadEnv } from '@photoasms/config';
import { BullJobQueue, redisConnection } from '@photoasms/queue';
import { AppError, auth, createContext, payments, type Ctx, type Principal } from '@photoasms/services';
import { formatMoney, money, type Currency } from '@photoasms/core';
import type { Redis } from 'ioredis';

export const SESSION_COOKIE = 'pa_session';

type Globals = { ctx?: Ctx; redis?: Redis; queue?: BullJobQueue };
const g = globalThis as unknown as { __photoasms?: Globals };

/** One service context per server process (kept across hot reloads in development). */
export function getCtx(): Ctx {
  g.__photoasms ??= {};
  const s = g.__photoasms;
  if (!s.ctx) {
    const env = loadEnv();
    s.redis = redisConnection(env.REDIS_URL);
    s.queue = new BullJobQueue(s.redis);
    const ctx: Ctx = createContext({ env, queue: s.queue, hooks: { onPayment: async (raw) => void (await payments.handlePaymentCallback(ctx, raw).catch((e) => console.error('[payment]', e))) } });
    s.ctx = ctx;
  }
  return s.ctx;
}

export function getRedis(): Redis {
  getCtx();
  return g.__photoasms!.redis!;
}

/** BullMQ inspector for the admin health page. */
export function queueInspector() {
  getCtx();
  return g.__photoasms!.queue!;
}

export function queueDepth() {
  getCtx();
  return g.__photoasms!.queue!.depth();
}

export async function requestMeta() {
  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown';
  return { ip, userAgent: h.get('user-agent') ?? undefined };
}

export async function setSessionCookie(sessionId: string) {
  const c = await cookies();
  c.set(SESSION_COOKIE, sessionId, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 7 * 24 * 3600 });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Current principal, or null when not logged in. */
export async function currentPrincipal(opts: { allowPendingMfa?: boolean } = {}): Promise<Principal | null> {
  const raw = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  try {
    return await auth.principalFromSession(getCtx(), raw, { ...opts, ip: (await requestMeta()).ip });
  } catch {
    return null;
  }
}

export async function rawSession() {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

/** For customer pages: a logged-in user with an account selected. */
export async function requireCustomer(): Promise<Principal> {
  const p = await currentPrincipal();
  if (!p) redirect('/login');
  if (!p.accountId) redirect(p.staffRole ? '/admin' : '/onboarding');
  return p;
}

export async function requireUser(): Promise<Principal> {
  const p = await currentPrincipal();
  if (!p) redirect('/login');
  return p;
}

export async function requireStaffPage(roles?: readonly string[]): Promise<Principal> {
  const p = await currentPrincipal();
  if (!p) redirect('/login?next=/admin');
  if (!p.staffRole) redirect('/app');
  if (roles && p.staffRole !== 'super_admin' && !roles.includes(p.staffRole)) redirect('/admin?err=' + encodeURIComponent('Your staff role cannot open that page'));
  return p;
}

/** Fixed-window rate limit in Redis. Returns false when over the limit. Fails open if Redis is down. */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<boolean> {
  try {
    const r = getRedis();
    const k = `photoasms:rl:${key}`;
    const n = await r.incr(k);
    if (n === 1) await r.expire(k, windowSec);
    return n <= limit;
  } catch {
    return true;
  }
}

export function fmt(micros: bigint | string | number, currency: Currency | string, kind: 'balance' | 'rate' = 'balance') {
  return formatMoney(money(BigInt(micros), currency as Currency), kind);
}

export function errorMessage(e: unknown): string {
  if (e instanceof AppError || (e && typeof e === 'object' && (e as { name?: string }).name === 'AppError')) return (e as Error).message;
  console.error(e);
  return 'Something went wrong. Please try again.';
}

/** Runs a server action body, then redirects back with ?ok= or ?err=. */
export async function act(back: string, fn: () => Promise<unknown>, okMessage = 'Saved'): Promise<never> {
  let target: string;
  try {
    const r = await fn();
    const msg = typeof r === 'string' ? r : okMessage;
    target = withParam(back, 'ok', msg);
  } catch (e) {
    if (isRedirect(e)) throw e;
    target = withParam(back, 'err', errorMessage(e));
  }
  redirect(target);
}

export function withParam(url: string, k: string, v: string) {
  const [path, q = ''] = url.split('?');
  const sp = new URLSearchParams(q);
  sp.delete('ok');
  sp.delete('err');
  sp.set(k, v);
  return `${path}?${sp.toString()}`;
}

function isRedirect(e: unknown) {
  return !!e && typeof e === 'object' && 'digest' in e && String((e as { digest: unknown }).digest).startsWith('NEXT_REDIRECT');
}

export function str(fd: FormData, k: string) {
  const v = fd.get(k);
  return typeof v === 'string' ? v.trim() : '';
}
export function opt(fd: FormData, k: string) {
  return str(fd, k) || undefined;
}

/** One-time secrets (API keys, webhook secrets) go in a short-lived httpOnly cookie, never in the URL. */
export async function setFlash(name: string, value: string) {
  (await cookies()).set(name, value, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/app', maxAge: 60 });
}
export async function readFlash(name: string) {
  return (await cookies()).get(name)?.value ?? null;
}
