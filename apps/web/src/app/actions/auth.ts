'use server';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { AppError, auth } from '@photoasms/services';
import { clearSessionCookie, errorMessage, getCtx, rateLimit, rawSession, requestMeta, requireUser, setSessionCookie, str, withParam } from '@/lib/server';

async function locale() {
  return (await cookies()).get('locale')?.value === 'sw' ? 'sw' : 'en';
}

function back(path: string, err: unknown): never {
  redirect(withParam(path, 'err', errorMessage(err)));
}

export async function signupAction(fd: FormData) {
  const meta = await requestMeta();
  let target: string;
  try {
    if (!(await rateLimit(`signup:${meta.ip}`, Number(process.env.SIGNUP_LIMIT_PER_HOUR ?? 10), 3600))) throw new AppError('rate_limited', 'Too many sign-ups from this network. Try again in an hour.', 429);
    const r = await auth.signUp(getCtx(), { identifier: str(fd, 'identifier'), password: str(fd, 'password'), name: str(fd, 'name') || undefined, locale: await locale() });
    const q = new URLSearchParams({ id: r.target });
    if (r.devCode) q.set('dev', r.devCode);
    target = `/signup/verify?${q}`;
  } catch (e) {
    back('/signup', e);
  }
  redirect(target);
}

export async function verifySignupAction(fd: FormData) {
  const id = str(fd, 'identifier');
  let ok = false;
  try {
    const s = await auth.verifySignUp(getCtx(), { identifier: id, code: str(fd, 'code') }, await requestMeta());
    await setSessionCookie(s.sessionId);
    ok = true;
  } catch (e) {
    back(`/signup/verify?id=${encodeURIComponent(id)}`, e);
  }
  if (ok) redirect('/onboarding');
}

export async function resendCodeAction(fd: FormData) {
  const id = str(fd, 'identifier');
  const meta = await requestMeta();
  let dev: string | undefined;
  try {
    if (!(await rateLimit(`otp:${meta.ip}`, 10, 3600))) throw new AppError('rate_limited', 'Too many requests. Try again later.', 429);
    dev = (await auth.sendOtp(getCtx(), id, 'signup', await locale())).devCode;
  } catch (e) {
    back(`/signup/verify?id=${encodeURIComponent(id)}`, e);
  }
  redirect(`/signup/verify?${new URLSearchParams({ id, ok: 'A new code was sent', ...(dev ? { dev } : {}) })}`);
}

export async function onboardingAction(fd: FormData) {
  const p = await requireUser();
  const ctx = getCtx();
  try {
    const account = await auth.createAccount(ctx, p.userId!, { name: str(fd, 'name'), type: str(fd, 'type') || 'business', tin: str(fd, 'tin') || undefined, regNo: str(fd, 'regNo') || undefined, currency: str(fd, 'currency') === 'USD' ? 'USD' : 'TZS', acceptTerms: fd.get('acceptTerms') === 'on', locale: await locale() });
    await auth.switchAccount(ctx, p, account.id);
  } catch (e) {
    back('/onboarding', e);
  }
  redirect('/app');
}

export async function loginAction(fd: FormData) {
  const meta = await requestMeta();
  const identifier = str(fd, 'identifier');
  const next = str(fd, 'next');
  let target = '/app';
  try {
    if (!(await rateLimit(`login:${meta.ip}`, Number(process.env.LOGIN_LIMIT_PER_15MIN ?? 20), 900)) || !(await rateLimit(`login-id:${identifier.toLowerCase()}`, 10, 900))) throw new AppError('rate_limited', 'Too many login attempts. Wait 15 minutes and try again.', 429);
    const r = await auth.login(getCtx(), { identifier, password: str(fd, 'password') }, meta);
    await setSessionCookie(r.sessionId);
    if (r.status === 'mfa_required') target = '/login/mfa';
    else if (r.status === 'mfa_setup_required') target = '/login/mfa-setup';
    else target = next.startsWith('/') && !next.startsWith('//') ? next : '/app';
  } catch (e) {
    back('/login', e);
  }
  redirect(target);
}

export async function mfaAction(fd: FormData) {
  const raw = await rawSession();
  try {
    await auth.verifyMfa(getCtx(), raw ?? '', str(fd, 'code'));
  } catch (e) {
    back('/login/mfa', e);
  }
  redirect('/app');
}

export async function mfaSetupAction(fd: FormData) {
  const raw = await rawSession();
  try {
    await auth.confirmTotpSetup(getCtx(), raw ?? '', str(fd, 'code'));
  } catch (e) {
    back('/login/mfa-setup', e);
  }
  redirect(str(fd, 'next') || '/admin');
}

export async function logoutAction() {
  const raw = await rawSession();
  if (raw) await auth.logout(getCtx(), raw).catch(() => undefined);
  await clearSessionCookie();
  redirect('/login');
}

export async function forgotAction(fd: FormData) {
  const meta = await requestMeta();
  const id = str(fd, 'identifier');
  let q: URLSearchParams;
  try {
    if (!(await rateLimit(`reset:${meta.ip}`, 10, 3600))) throw new AppError('rate_limited', 'Too many requests. Try again later.', 429);
    const r = (await auth.requestPasswordReset(getCtx(), id)) as { devCode?: string; devToken?: string };
    q = new URLSearchParams({ id, ok: 'If the account exists, we sent a reset code or link.' });
    if (r.devCode) q.set('dev', r.devCode);
    if (r.devToken) q.set('devToken', r.devToken);
  } catch (e) {
    back('/forgot', e);
  }
  redirect(`/reset?${q}`);
}

export async function resetAction(fd: FormData) {
  const token = str(fd, 'token');
  const id = str(fd, 'identifier');
  try {
    await auth.resetPassword(getCtx(), { token: token || undefined, identifier: id || undefined, code: str(fd, 'code') || undefined, newPassword: str(fd, 'password') });
  } catch (e) {
    back(`/reset?${new URLSearchParams(token ? { token } : { id })}`, e);
  }
  redirect('/login?ok=' + encodeURIComponent('Password changed. Log in with your new password.'));
}
