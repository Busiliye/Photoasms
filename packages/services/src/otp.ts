import { calculateSegments, normalizeTzPhone } from '@photoasms/core';
import type { OtpVerification } from '@photoasms/db';
import { now, type Ctx } from './context';
import { requireRole, requireScope, requireWrite, type Principal } from './access';
import { AppError, invalid, notFound } from './errors';
import { hmacHex, otpCode, randomToken, safeEqual } from './crypto';
import { sendSingle } from './messaging';
import { sandboxAccount, sendTest } from './sandbox';

/**
 * One-time codes for customers' own apps: PHOTOASMS makes the code, sends it, and checks what the user typed.
 * The code is stored only as a keyed hash, works once, and expires. Each SMS is billed like any other message;
 * checking a code is free.
 */
export const OTP = { minDigits: 4, maxDigits: 8, maxAttempts: 5, maxMinutes: 30, resendSeconds: 30, maxPerHour: 5 } as const;

export interface OtpInput {
  to: string;
  senderName?: string | null;
  locale?: 'en' | 'sw';
  digits?: number;
  minutes?: number;
  /** Own wording; must contain {code} once, and may contain {minutes}. */
  message?: string;
}

const codeHash = (ctx: Ctx, id: string, code: string) => hmacHex(ctx.config.sessionSecret, `otp:${id}:${code}`);

function otpText(business: string, locale: 'en' | 'sw', message: string | undefined, code: string, minutes: number) {
  const name = [...business.trim()].slice(0, 30).join('');
  const template = message?.trim() || (locale === 'sw' ? `${name}: Namba yako ya uthibitisho ni {code}. Inaisha baada ya dakika {minutes}. Usimpe mtu mwingine.` : `${name}: Your verification code is {code}. It expires in {minutes} min. Do not share it with anyone.`);
  if (template.split('{code}').length !== 2) throw invalid('Your message must contain {code} once', { field: 'message' });
  const text = template.replaceAll('{minutes}', String(minutes)).replace('{code}', code);
  if (/\{[a-zA-Z_]\w*\}/.test(text)) throw invalid('Only {code} and {minutes} can be used in this message', { field: 'message' });
  if (calculateSegments(text).segments > 2) throw invalid('Keep the verification message to 2 SMS or fewer', { field: 'message' });
  return text;
}

export async function sendOtp(ctx: Ctx, p: Principal, input: OtpInput) {
  const accountId = p.testMode ? sandboxAccount(p, 'messages:send') : requireRole(p, ['owner', 'manager']);
  requireScope(p, 'messages:send');
  requireWrite(p);
  const testMode = p.testMode === true;
  const digits = input.digits ?? 6;
  const minutes = input.minutes ?? 5;
  if (!Number.isInteger(digits) || digits < OTP.minDigits || digits > OTP.maxDigits) throw invalid(`Codes have ${OTP.minDigits} to ${OTP.maxDigits} digits`, { field: 'digits' });
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > OTP.maxMinutes) throw invalid(`Codes can last 1 to ${OTP.maxMinutes} minutes`, { field: 'expires_in_minutes' });
  const n = normalizeTzPhone(input.to);
  if (!n.ok) throw invalid('Invalid phone number', { field: 'to', reason: n.reason });
  const account = await ctx.db.account.findUniqueOrThrow({ where: { id: accountId }, select: { name: true, locale: true } });
  const code = otpCode(digits);
  const body = otpText(account.name, input.locale ?? (account.locale === 'sw' ? 'sw' : 'en'), input.message, code, minutes);
  const t = now(ctx);
  const id = `otp_${randomToken(18)}`;
  const expiresAt = new Date(t.getTime() + minutes * 60_000);

  // One request at a time per number, so parallel calls cannot slip past the resend and hourly limits.
  const row = await ctx.db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`otp:${accountId}:${testMode}:${n.e164}`}))`;
    const recent = await tx.otpVerification.findMany({ where: { accountId, phoneE164: n.e164, testMode, createdAt: { gt: new Date(t.getTime() - 3600_000) } }, orderBy: { createdAt: 'desc' }, take: OTP.maxPerHour, select: { createdAt: true } });
    const wait = recent[0] ? Math.ceil(OTP.resendSeconds - (t.getTime() - recent[0].createdAt.getTime()) / 1000) : 0;
    if (wait > 0) throw new AppError('otp_resend_wait', `Wait ${wait} seconds before sending another code to this number`, 429, { retryAfterSeconds: wait });
    if (recent.length >= OTP.maxPerHour) {
      const retry = Math.ceil((recent[recent.length - 1]!.createdAt.getTime() + 3600_000 - t.getTime()) / 1000);
      throw new AppError('otp_limit', `This number already received ${OTP.maxPerHour} codes in the last hour`, 429, { retryAfterSeconds: retry });
    }
    return tx.otpVerification.create({ data: { id, accountId, apiKeyId: p.apiKeyId, phoneE164: n.e164, codeHash: codeHash(ctx, id, code), maxAttempts: OTP.maxAttempts, testMode, expiresAt, createdAt: t } });
  });

  let messageId: string;
  try {
    if (testMode) messageId = (await sendTest(ctx, p, { to: n.e164, body: body.replaceAll(code, '*'.repeat(digits)), messageType: 'transactional', senderName: input.senderName })).message.id;
    else messageId = (await sendSingle(ctx, p, { to: n.e164, body, messageType: 'transactional', senderName: input.senderName, otp: { code, validUntil: expiresAt } })).message.id;
  } catch (e) {
    await ctx.db.otpVerification.delete({ where: { id: row.id } }); // nothing was sent, so it must not count against the limits
    throw e;
  }
  // The newest code is the only one that works.
  await ctx.db.otpVerification.updateMany({ where: { accountId, phoneE164: n.e164, testMode, status: 'pending', id: { not: id }, createdAt: { lte: t } }, data: { status: 'replaced' } });
  const otp = await ctx.db.otpVerification.update({ where: { id }, data: { messageId } });
  // Only the sandbox reveals the code, because no SMS carries it there.
  return { otp, testCode: testMode ? code : undefined };
}

export type OtpFailure = 'incorrect' | 'expired' | 'too_many_attempts' | 'already_used' | 'replaced';

function failureOf(v: OtpVerification, t: Date): OtpFailure {
  if (v.status === 'verified') return 'already_used';
  if (v.status === 'replaced') return 'replaced';
  if (v.status === 'failed' || v.attempts >= v.maxAttempts) return 'too_many_attempts';
  return v.expiresAt <= t ? 'expired' : 'incorrect';
}

export async function verifyOtp(ctx: Ctx, p: Principal, input: { id: string; code: string }): Promise<{ verified: boolean; reason?: OtpFailure; attemptsLeft: number; otp: OtpVerification }> {
  const accountId = p.testMode ? sandboxAccount(p, 'messages:send') : requireRole(p, ['owner', 'manager']);
  requireScope(p, 'messages:send');
  requireWrite(p);
  const t = now(ctx);
  const where = { id: input.id, accountId, testMode: p.testMode === true };
  const found = await ctx.db.otpVerification.findFirst({ where });
  if (!found) throw notFound('Verification');
  // Count the attempt before looking at the code, so parallel guesses cannot exceed the limit.
  const counted = await ctx.db.otpVerification.updateMany({ where: { ...where, status: 'pending', expiresAt: { gt: t }, attempts: { lt: found.maxAttempts } }, data: { attempts: { increment: 1 } } });
  const current = () => ctx.db.otpVerification.findUniqueOrThrow({ where: { id: found.id } });
  if (!counted.count) {
    const v = await current();
    return { verified: false, reason: failureOf(v, t), attemptsLeft: 0, otp: v };
  }
  if (safeEqual(found.codeHash, codeHash(ctx, found.id, input.code.trim()))) {
    const won = await ctx.db.otpVerification.updateMany({ where: { ...where, status: 'pending' }, data: { status: 'verified', verifiedAt: t } });
    const v = await current();
    return won.count ? { verified: true, attemptsLeft: 0, otp: v } : { verified: false, reason: failureOf(v, t), attemptsLeft: 0, otp: v };
  }
  await ctx.db.otpVerification.updateMany({ where: { ...where, status: 'pending', attempts: { gte: found.maxAttempts } }, data: { status: 'failed' } });
  const v = await current();
  const reason = failureOf(v, t);
  return { verified: false, reason, attemptsLeft: reason === 'incorrect' ? v.maxAttempts - v.attempts : 0, otp: v };
}
