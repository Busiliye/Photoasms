import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2';
import { generateSecret, generateURI, verifySync } from 'otplib';
import { normalizeTzPhone, type Currency, parseUnits } from '@photoasms/core';
import type { AccountRole } from '@photoasms/db';
import { now, type Ctx } from './context';
import { AppError, forbidden, invalid, notFound, unauthorized } from './errors';
import { decrypt, encrypt, otpCode, randomToken, sha256 } from './crypto';
import { notifySms } from './notify';
import { audit, SYSTEM, type Actor } from './audit';
import { getSetting } from './settings';
import { postTransaction } from './ledger';
import type { Principal } from './access';
import { sendBrandedEmail } from './emails';

export const SESSION_TTL_HOURS = 24 * 7;
export const IDLE_TIMEOUT_MINUTES = 60;
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;
const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_PER_HOUR = 5;

const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const; // argon2id (OWASP minimums)

export const hashPassword = (pw: string) => argonHash(pw, ARGON);
export const verifyPassword = (h: string, pw: string) => argonVerify(h, pw).catch(() => false);

export function checkPasswordStrength(pw: string): void {
  if (pw.length < 8) throw invalid('Password must be at least 8 characters', { field: 'password', reason: 'too_short' });
  if (pw.length > 200) throw invalid('Password is too long', { field: 'password' });
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw invalid('Use letters and numbers in your password', { field: 'password', reason: 'weak' });
}

/** Identifier is a phone number (any Tanzanian format) or an email address. */
export function parseIdentifier(raw: string): { kind: 'phone'; value: string } | { kind: 'email'; value: string } {
  const v = raw.trim();
  if (v.includes('@')) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw invalid('Enter a valid email address', { field: 'identifier' });
    return { kind: 'email', value: v.toLowerCase() };
  }
  const p = normalizeTzPhone(v);
  if (!p.ok) throw invalid('Enter a valid Tanzanian mobile number (+255...)', { field: 'identifier', reason: p.reason });
  return { kind: 'phone', value: p.e164 };
}

/**
 * An email that a phone-verified user has added but not confirmed is not proof of identity: it cannot be used to
 * log in or reset a password, and it does not block the real owner of that address from signing up.
 */
const unconfirmedEmail = (id: { kind: string }, u: { emailVerifiedAt: Date | null; phoneVerifiedAt: Date | null }) => id.kind === 'email' && !u.emailVerifiedAt && !!u.phoneVerifiedAt;

// ---------------- OTP ----------------
const showCodes = (ctx: Ctx) => ctx.config.showTestCodes ?? ctx.config.nodeEnv !== 'production';

export async function sendOtp(ctx: Ctx, target: string, purpose: string, locale = 'en'): Promise<{ sent: true; devCode?: string }> {
  const since = new Date(now(ctx).getTime() - 3600_000);
  const recent = await ctx.db.otpChallenge.count({ where: { target, purpose, createdAt: { gte: since } } });
  if (recent >= OTP_MAX_PER_HOUR) throw new AppError('rate_limited', 'Too many codes requested. Try again later.', 429);
  const code = otpCode();
  await ctx.db.otpChallenge.create({ data: { target, purpose, codeHash: sha256(`${target}:${purpose}:${code}`), expiresAt: new Date(now(ctx).getTime() + OTP_TTL_MINUTES * 60_000) } });
  const brand = await getSetting(ctx, 'brandName');
  const text = locale === 'sw' ? `${brand}: Namba yako ya uthibitisho ni ${code}. Inaisha baada ya dakika ${OTP_TTL_MINUTES}. Usimpe mtu yeyote.` : `${brand}: Your verification code is ${code}. It expires in ${OTP_TTL_MINUTES} minutes. Do not share it.`;
  if (target.includes('@')) await sendBrandedEmail(ctx, target, 'otp', locale, { code, minutes: OTP_TTL_MINUTES });
  else await notifySms(ctx, target, text);
  // The code is returned only outside production so automated tests can complete sign-up.
  return showCodes(ctx) ? { sent: true, devCode: code } : { sent: true };
}

export async function checkOtp(ctx: Ctx, target: string, purpose: string, code: string): Promise<void> {
  const c = await ctx.db.otpChallenge.findFirst({ where: { target, purpose, usedAt: null }, orderBy: { createdAt: 'desc' } });
  if (!c || c.expiresAt < now(ctx)) throw invalid('The code has expired. Request a new one.', { field: 'code', reason: 'expired' });
  if (c.attempts >= OTP_MAX_ATTEMPTS) throw new AppError('rate_limited', 'Too many wrong attempts. Request a new code.', 429);
  if (c.codeHash !== sha256(`${target}:${purpose}:${code.trim()}`)) {
    await ctx.db.otpChallenge.update({ where: { id: c.id }, data: { attempts: { increment: 1 } } });
    throw invalid('The code is not correct', { field: 'code', reason: 'wrong' });
  }
  await ctx.db.otpChallenge.update({ where: { id: c.id }, data: { usedAt: now(ctx) } });
}

// ---------------- Sign-up ----------------
export async function signUp(ctx: Ctx, input: { identifier: string; password: string; name?: string; locale?: string }) {
  const id = parseIdentifier(input.identifier);
  checkPasswordStrength(input.password);
  let existing = await ctx.db.user.findFirst({ where: id.kind === 'phone' ? { phoneE164: id.value } : { email: id.value } });
  if (existing && unconfirmedEmail(id, existing)) {
    // Someone added this address to their profile without confirming it: release it to the person signing up.
    await ctx.db.user.update({ where: { id: existing.id }, data: { email: null } });
    existing = null;
  }
  if (existing && (existing.phoneVerifiedAt || existing.emailVerifiedAt)) throw new AppError('already_registered', 'This number or email is already registered. Log in instead.', 409);
  const passwordHash = await hashPassword(input.password);
  const user = existing
    ? await ctx.db.user.update({ where: { id: existing.id }, data: { passwordHash, name: input.name } })
    : await ctx.db.user.create({ data: { [id.kind === 'phone' ? 'phoneE164' : 'email']: id.value, passwordHash, name: input.name, locale: input.locale ?? 'en' } });
  const otp = await sendOtp(ctx, id.value, 'signup', input.locale);
  return { userId: user.id, target: id.value, ...otp };
}

export async function verifySignUp(ctx: Ctx, input: { identifier: string; code: string }, meta: { ip?: string; userAgent?: string } = {}) {
  const id = parseIdentifier(input.identifier);
  await checkOtp(ctx, id.value, 'signup', input.code);
  const user = await ctx.db.user.findFirstOrThrow({ where: id.kind === 'phone' ? { phoneE164: id.value } : { email: id.value } });
  await ctx.db.user.update({ where: { id: user.id }, data: id.kind === 'phone' ? { phoneVerifiedAt: now(ctx) } : { emailVerifiedAt: now(ctx) } });
  return createSession(ctx, user.id, null, meta, true);
}

/** Onboarding: business profile + wallet currency + terms. Grants a test credit limited to the owner's own number. */
export async function createAccount(ctx: Ctx, userId: string, input: { name: string; type: string; tin?: string; regNo?: string; currency: Currency; acceptTerms: boolean; locale?: string }) {
  if (!input.acceptTerms) throw invalid('You must accept the terms to continue', { field: 'acceptTerms' });
  if (!['TZS', 'USD'].includes(input.currency)) throw invalid('Choose TZS or USD', { field: 'currency' });
  const name = input.name.trim();
  if (name.length < 2) throw invalid('Enter your business name', { field: 'name' });
  const lowDefaults = await getSetting(ctx, 'lowBalanceDefault');
  const account = await ctx.db.account.create({
    data: {
      name,
      type: input.type,
      tin: input.tin || null,
      regNo: input.regNo || null,
      walletCurrency: input.currency,
      locale: input.locale ?? 'en',
      termsAcceptedAt: now(ctx),
      lowBalanceMicros: parseUnits(lowDefaults[input.currency], input.currency).micros,
      wallet: { create: { currency: input.currency } },
      memberships: { create: { userId, role: 'owner' } },
    },
    include: { wallet: true },
  });
  const credit = await getSetting(ctx, 'testCredit');
  const amount = parseUnits(credit[input.currency], input.currency).micros;
  if (amount > 0n) await postTransaction(ctx, account.wallet!.id, 'test_credit', amount, input.currency, { idempotencyKey: `test-credit:${account.id}`, memo: 'Welcome test credit (own number only)' });
  await audit(ctx, { type: 'user', userId, accountId: account.id }, 'account.create', 'Account', account.id, null, { name, currency: input.currency });
  const owner = await ctx.db.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (owner?.email) await sendBrandedEmail(ctx, owner.email, 'welcome', account.locale, { name });
  return account;
}

export async function updateBusinessProfile(ctx: Ctx, p: Principal, input: { name?: string; type?: string; tin?: string; regNo?: string; locale?: string }) {
  if (p.role !== 'owner') throw forbidden();
  const before = await ctx.db.account.findUniqueOrThrow({ where: { id: p.accountId! } });
  const after = await ctx.db.account.update({ where: { id: before.id }, data: { name: input.name ?? undefined, type: input.type ?? undefined, tin: input.tin ?? undefined, regNo: input.regNo ?? undefined, locale: input.locale ?? undefined } });
  await audit(ctx, { type: 'user', userId: p.userId, accountId: before.id }, 'account.profile', 'Account', before.id, pick(before), pick(after));
  return after;
}
const pick = (a: { name: string; type: string; tin: string | null; regNo: string | null }) => ({ name: a.name, type: a.type, tin: a.tin, regNo: a.regNo });

// ---------------- Login & sessions ----------------
export type LoginResult = { status: 'ok'; sessionId: string } | { status: 'mfa_required'; sessionId: string } | { status: 'mfa_setup_required'; sessionId: string };

export async function login(ctx: Ctx, input: { identifier: string; password: string }, meta: { ip?: string; userAgent?: string } = {}): Promise<LoginResult> {
  const id = parseIdentifier(input.identifier);
  const found = await ctx.db.user.findFirst({ where: id.kind === 'phone' ? { phoneE164: id.value } : { email: id.value }, include: { staff: true } });
  const user = found && !unconfirmedEmail(id, found) ? found : null;
  const fail = new AppError('invalid_credentials', 'Wrong number/email or password', 401);
  if (!user) {
    await hashPassword(input.password); // keep timing similar
    throw fail;
  }
  if (user.lockedUntil && user.lockedUntil > now(ctx)) throw new AppError('account_locked', `Too many failed attempts. Try again after ${LOCK_MINUTES} minutes or reset your password.`, 423);
  const ok = await verifyPassword(user.passwordHash, input.password);
  if (!ok) {
    const failed = user.failedLogins + 1;
    await ctx.db.user.update({ where: { id: user.id }, data: { failedLogins: failed, lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(now(ctx).getTime() + LOCK_MINUTES * 60_000) : null } });
    if (failed >= MAX_FAILED_LOGINS) await audit(ctx, { type: 'system', userId: user.id }, 'user.locked', 'User', user.id);
    throw fail;
  }
  if (!user.phoneVerifiedAt && !user.emailVerifiedAt) throw new AppError('not_verified', 'Verify your number or email first', 403);
  await ctx.db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  const membership = await ctx.db.membership.findFirst({ where: { userId: user.id }, orderBy: { createdAt: 'asc' } });
  const needsMfa = !!user.totpEnabledAt;
  const staffNoMfa = !!user.staff && !user.totpEnabledAt;
  const s = await createSession(ctx, user.id, membership?.accountId ?? null, meta, !needsMfa && !staffNoMfa);
  if (staffNoMfa) return { status: 'mfa_setup_required', sessionId: s.sessionId };
  return { status: needsMfa ? 'mfa_required' : 'ok', sessionId: s.sessionId };
}

export async function createSession(ctx: Ctx, userId: string, accountId: string | null, meta: { ip?: string; userAgent?: string }, mfaPassed: boolean) {
  const sessionId = randomToken(32);
  await ctx.db.session.create({
    data: { id: sha256(sessionId), userId, accountId, ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300), mfaPassed, createdAt: now(ctx), lastSeenAt: now(ctx), expiresAt: new Date(now(ctx).getTime() + SESSION_TTL_HOURS * 3600_000) },
  });
  return { sessionId };
}

/** Resolves a session cookie into a Principal. Enforces expiry, idle timeout and MFA. */
export async function principalFromSession(ctx: Ctx, rawSessionId: string | undefined | null, opts: { allowPendingMfa?: boolean; ip?: string } = {}): Promise<Principal> {
  if (!rawSessionId) throw unauthorized();
  const s = await ctx.db.session.findUnique({ where: { id: sha256(rawSessionId) }, include: { user: { include: { staff: true } } } });
  const t = now(ctx);
  if (!s || s.revokedAt || s.expiresAt < t) throw unauthorized('Your session has ended. Please log in again.');
  if (t.getTime() - s.lastSeenAt.getTime() > IDLE_TIMEOUT_MINUTES * 60_000) {
    await ctx.db.session.update({ where: { id: s.id }, data: { revokedAt: t } });
    throw unauthorized('You were logged out after a period of inactivity.');
  }
  if (!s.mfaPassed && !opts.allowPendingMfa) throw new AppError('mfa_required', 'Enter your two-factor code', 401);
  if (t.getTime() - s.lastSeenAt.getTime() > 60_000) await ctx.db.session.update({ where: { id: s.id }, data: { lastSeenAt: t } });
  let role: AccountRole | null = null;
  if (s.accountId) {
    const m = await ctx.db.membership.findUnique({ where: { userId_accountId: { userId: s.userId, accountId: s.accountId } } });
    role = m?.role ?? null;
    if (!m && !s.impersonatorId) throw unauthorized();
  }
  return {
    userId: s.userId,
    accountId: s.accountId,
    role: s.impersonatorId ? 'manager' : role,
    staffRole: s.impersonatorId ? null : (s.user.staff?.role ?? null),
    sessionId: s.id,
    impersonatorId: s.impersonatorId,
    ip: opts.ip,
  };
}

export async function switchAccount(ctx: Ctx, p: Principal, accountId: string) {
  const m = await ctx.db.membership.findUnique({ where: { userId_accountId: { userId: p.userId!, accountId } } });
  if (!m) throw forbidden();
  await ctx.db.session.update({ where: { id: p.sessionId! }, data: { accountId } });
}

export async function logout(ctx: Ctx, rawSessionId: string) {
  await ctx.db.session.updateMany({ where: { id: sha256(rawSessionId), revokedAt: null }, data: { revokedAt: now(ctx) } });
}

export async function logoutAll(ctx: Ctx, userId: string) {
  const r = await ctx.db.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now(ctx) } });
  await audit(ctx, { type: 'user', userId }, 'user.logout_all', 'User', userId, null, { revoked: r.count });
  return r.count;
}

export async function listSessions(ctx: Ctx, userId: string) {
  return ctx.db.session.findMany({ where: { userId, revokedAt: null, expiresAt: { gt: now(ctx) } }, select: { id: true, ip: true, userAgent: true, createdAt: true, lastSeenAt: true }, orderBy: { lastSeenAt: 'desc' } });
}

// ---------------- Two-factor (TOTP) ----------------
/** Starts (or resumes) authenticator setup. Refuses when 2FA is already on, so a password-only session cannot replace the secret. */
export async function beginTotpSetup(ctx: Ctx, userId: string) {
  const user = await ctx.db.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.totpEnabledAt) throw new AppError('mfa_already_enabled', 'Two-factor authentication is already on', 409);
  let secret: string;
  if (user.totpSecretEnc) secret = decrypt(user.totpSecretEnc, ctx.config.encryptionKey);
  else {
    secret = generateSecret();
    await ctx.db.user.update({ where: { id: userId }, data: { totpSecretEnc: encrypt(secret, ctx.config.encryptionKey) } });
  }
  const brand = await getSetting(ctx, 'brandName');
  return { secret, uri: generateURI({ issuer: brand, label: user.email ?? user.phoneE164 ?? userId, secret }) };
}

function totpOk(ctx: Ctx, secretEnc: string | null, code: string): boolean {
  if (!secretEnc) return false;
  const secret = decrypt(secretEnc, ctx.config.encryptionKey);
  try {
    return verifySync({ secret, token: code.trim(), epochTolerance: 30 }).valid;
  } catch {
    return false;
  }
}

export async function confirmTotpSetup(ctx: Ctx, rawSessionId: string, code: string) {
  const p = await principalFromSession(ctx, rawSessionId, { allowPendingMfa: true });
  const user = await ctx.db.user.findUniqueOrThrow({ where: { id: p.userId! } });
  if (!totpOk(ctx, user.totpSecretEnc, code)) throw invalid('The code is not correct', { field: 'code' });
  await ctx.db.user.update({ where: { id: user.id }, data: { totpEnabledAt: now(ctx) } });
  await ctx.db.session.update({ where: { id: p.sessionId! }, data: { mfaPassed: true } });
  await audit(ctx, { type: 'user', userId: user.id }, 'user.2fa_enabled', 'User', user.id);
}

export async function verifyMfa(ctx: Ctx, rawSessionId: string, code: string) {
  const p = await principalFromSession(ctx, rawSessionId, { allowPendingMfa: true });
  const user = await ctx.db.user.findUniqueOrThrow({ where: { id: p.userId! } });
  if (!user.totpEnabledAt) throw new AppError('mfa_setup_required', 'Set up two-factor authentication first', 403);
  if (!totpOk(ctx, user.totpSecretEnc, code)) {
    const failed = user.failedLogins + 1;
    await ctx.db.user.update({ where: { id: user.id }, data: { failedLogins: failed, lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(now(ctx).getTime() + LOCK_MINUTES * 60_000) : null } });
    if (failed >= MAX_FAILED_LOGINS) await logoutAll(ctx, user.id);
    throw invalid('The code is not correct', { field: 'code' });
  }
  await ctx.db.user.update({ where: { id: user.id }, data: { failedLogins: 0 } });
  await ctx.db.session.update({ where: { id: p.sessionId! }, data: { mfaPassed: true } });
}

export async function disableTotp(ctx: Ctx, p: Principal, password: string) {
  const user = await ctx.db.user.findUniqueOrThrow({ where: { id: p.userId! }, include: { staff: true } });
  if (user.staff) throw forbidden('Two-factor authentication is mandatory for platform staff');
  if (!(await verifyPassword(user.passwordHash, password))) throw invalid('Wrong password', { field: 'password' });
  await ctx.db.user.update({ where: { id: user.id }, data: { totpEnabledAt: null, totpSecretEnc: null } });
  await audit(ctx, { type: 'user', userId: user.id }, 'user.2fa_disabled', 'User', user.id);
}

// ---------------- Password reset & email verification ----------------
export async function requestPasswordReset(ctx: Ctx, identifier: string) {
  const id = parseIdentifier(identifier);
  const user = await ctx.db.user.findFirst({ where: id.kind === 'phone' ? { phoneE164: id.value } : { email: id.value } });
  if (!user || unconfirmedEmail(id, user)) return { sent: true as const }; // do not reveal whether the account exists
  if (id.kind === 'phone') return sendOtp(ctx, id.value, 'reset', user.locale);
  const token = randomToken(32);
  await ctx.db.passwordReset.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(now(ctx).getTime() + 3600_000) } });
  const link = `${ctx.config.appUrl}/reset?token=${token}`;
  await sendBrandedEmail(ctx, id.value, 'password_reset', user.locale, { link });
  return showCodes(ctx) ? { sent: true as const, devToken: token } : { sent: true as const };
}

export async function resetPassword(ctx: Ctx, input: { identifier?: string; code?: string; token?: string; newPassword: string }) {
  checkPasswordStrength(input.newPassword);
  let userId: string;
  if (input.token) {
    const r = await ctx.db.passwordReset.findUnique({ where: { tokenHash: sha256(input.token) } });
    if (!r || r.usedAt || r.expiresAt < now(ctx)) throw invalid('This reset link has expired', { field: 'token' });
    await ctx.db.passwordReset.update({ where: { id: r.id }, data: { usedAt: now(ctx) } });
    userId = r.userId;
  } else if (input.identifier && input.code) {
    const id = parseIdentifier(input.identifier);
    await checkOtp(ctx, id.value, 'reset', input.code);
    const u = await ctx.db.user.findFirst({ where: id.kind === 'phone' ? { phoneE164: id.value } : { email: id.value } });
    if (!u) throw notFound('User');
    userId = u.id;
  } else throw invalid('Provide a reset code or link');
  await ctx.db.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(input.newPassword), failedLogins: 0, lockedUntil: null } });
  await logoutAll(ctx, userId);
  await audit(ctx, { type: 'user', userId }, 'user.password_reset', 'User', userId);
}

export async function changePassword(ctx: Ctx, p: Principal, current: string, next: string) {
  const user = await ctx.db.user.findUniqueOrThrow({ where: { id: p.userId! } });
  if (!(await verifyPassword(user.passwordHash, current))) throw invalid('Current password is wrong', { field: 'current' });
  checkPasswordStrength(next);
  await ctx.db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next) } });
  await ctx.db.session.updateMany({ where: { userId: user.id, revokedAt: null, NOT: { id: p.sessionId } }, data: { revokedAt: now(ctx) } });
}

export async function requestEmailVerification(ctx: Ctx, p: Principal, email: string) {
  const id = parseIdentifier(email);
  if (id.kind !== 'email') throw invalid('Enter an email address');
  const taken = await ctx.db.user.findFirst({ where: { email: id.value, NOT: { id: p.userId! } } });
  if (taken) throw new AppError('already_registered', 'This email is used by another user', 409);
  await ctx.db.user.update({ where: { id: p.userId! }, data: { email: id.value, emailVerifiedAt: null } });
  return sendOtp(ctx, id.value, 'email_verify');
}

export async function verifyEmail(ctx: Ctx, p: Principal, code: string) {
  const user = await ctx.db.user.findUniqueOrThrow({ where: { id: p.userId! } });
  if (!user.email) throw invalid('Add an email address first');
  await checkOtp(ctx, user.email, 'email_verify', code);
  await ctx.db.user.update({ where: { id: user.id }, data: { emailVerifiedAt: now(ctx) } });
}

// ---------------- Team members ----------------
export async function inviteMember(ctx: Ctx, p: Principal, input: { identifier: string; role: AccountRole; name?: string }) {
  if (p.role !== 'owner') throw forbidden('Only the owner can manage team members');
  const id = parseIdentifier(input.identifier);
  let user = await ctx.db.user.findFirst({ where: id.kind === 'phone' ? { phoneE164: id.value } : { email: id.value } });
  if (!user) {
    user = await ctx.db.user.create({ data: { [id.kind === 'phone' ? 'phoneE164' : 'email']: id.value, name: input.name, passwordHash: await hashPassword(randomToken(24)), ...(id.kind === 'phone' ? { phoneVerifiedAt: now(ctx) } : { emailVerifiedAt: now(ctx) }) } });
  }
  const m = await ctx.db.membership.upsert({ where: { userId_accountId: { userId: user.id, accountId: p.accountId! } }, create: { userId: user.id, accountId: p.accountId!, role: input.role }, update: { role: input.role } });
  await audit(ctx, { type: 'user', userId: p.userId, accountId: p.accountId }, 'member.role', 'Membership', m.id, null, { userId: user.id, role: input.role });
  await requestPasswordReset(ctx, id.value); // the invitee sets their own password
  return m;
}

export async function removeMember(ctx: Ctx, p: Principal, userId: string) {
  if (p.role !== 'owner') throw forbidden();
  if (userId === p.userId) throw invalid('You cannot remove yourself');
  const m = await ctx.db.membership.findUnique({ where: { userId_accountId: { userId, accountId: p.accountId! } } });
  if (!m) throw notFound('Member');
  await ctx.db.membership.delete({ where: { id: m.id } });
  await ctx.db.session.updateMany({ where: { userId, accountId: p.accountId! }, data: { revokedAt: now(ctx) } });
  await audit(ctx, { type: 'user', userId: p.userId, accountId: p.accountId }, 'member.remove', 'Membership', m.id, { userId, role: m.role }, null);
}

export async function listMembers(ctx: Ctx, p: Principal) {
  return ctx.db.membership.findMany({ where: { accountId: p.accountId! }, include: { user: { select: { id: true, name: true, email: true, phoneE164: true, totpEnabledAt: true } } }, orderBy: { createdAt: 'asc' } });
}

// ---------------- Staff ----------------
export async function createStaff(ctx: Ctx, actor: Actor, input: { email: string; name: string; role: 'super_admin' | 'support' | 'finance'; password: string }) {
  checkPasswordStrength(input.password);
  const email = input.email.toLowerCase();
  const user = await ctx.db.user.upsert({ where: { email }, create: { email, name: input.name, passwordHash: await hashPassword(input.password), emailVerifiedAt: now(ctx) }, update: {} });
  await ctx.db.platformStaff.upsert({ where: { userId: user.id }, create: { userId: user.id, role: input.role }, update: { role: input.role } });
  await audit(ctx, actor, 'staff.role', 'PlatformStaff', user.id, null, { role: input.role });
  return user;
}

/** Staff "view as customer" (read-only). Audited. */
export async function impersonate(ctx: Ctx, staff: Principal, accountId: string, meta: { ip?: string; userAgent?: string } = {}) {
  if (!staff.staffRole || !['super_admin', 'support'].includes(staff.staffRole)) throw forbidden();
  const acc = await ctx.db.account.findUnique({ where: { id: accountId } });
  if (!acc) throw notFound('Account');
  const sessionId = randomToken(32);
  await ctx.db.session.create({ data: { id: sha256(sessionId), userId: staff.userId!, accountId, impersonatorId: staff.userId, mfaPassed: true, ip: meta.ip, userAgent: meta.userAgent, createdAt: now(ctx), lastSeenAt: now(ctx), expiresAt: new Date(now(ctx).getTime() + 3600_000) } });
  await audit(ctx, { type: 'staff', userId: staff.userId, ip: meta.ip }, 'staff.impersonate', 'Account', accountId, null, { readOnly: true }, accountId);
  return { sessionId };
}

export { SYSTEM };
