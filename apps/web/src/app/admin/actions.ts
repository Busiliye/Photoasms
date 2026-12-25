'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppError, actorOf, admin, auth, contacts, content, messaging, payments, pricing, senderIds, setSetting, support, type SettingKey } from '@photoasms/services';
import type { NetworkCode } from '@photoasms/core';
import { act, getCtx, rawSession, requestMeta, requireStaffPage, SESSION_COOKIE, setSessionCookie, str } from '@/lib/server';

const STAFF_COOKIE = 'pa_staff_session';

// ---------- Customers ----------
export async function accountStatusAction(fd: FormData) {
  const p = await requireStaffPage(['support']);
  const id = str(fd, 'id');
  await act(`/admin/customers/${id}`, async () => {
    const st = str(fd, 'status');
    await admin.setAccountStatus(getCtx(), p, id, st === 'suspended' || st === 'review' ? st : 'active', str(fd, 'reason'));
    return 'Account status updated';
  });
}

export async function adjustAction(fd: FormData) {
  const p = await requireStaffPage(['finance']);
  const id = str(fd, 'accountId');
  await act(`/admin/customers/${id}`, async () => {
    await payments.manualAdjustment(getCtx(), p, { accountId: id, amount: str(fd, 'amount'), direction: str(fd, 'direction') === 'debit' ? 'debit' : 'credit', reason: str(fd, 'reason') });
    return 'Adjustment posted';
  });
}

export async function overrideAction(fd: FormData) {
  const p = await requireStaffPage(['finance']);
  const id = str(fd, 'accountId');
  await act(`/admin/customers/${id}`, async () => {
    await pricing.setOverride(getCtx(), actorOf(p), { accountId: id, network: str(fd, 'network') as NetworkCode, currency: str(fd, 'currency') === 'USD' ? 'USD' : 'TZS', retail: str(fd, 'retail') || null });
    return 'Price override saved';
  });
}

export async function impersonateAction(fd: FormData) {
  const p = await requireStaffPage(['support']);
  const raw = await rawSession();
  const s = await auth.impersonate(getCtx(), p, str(fd, 'accountId'), await requestMeta());
  const c = await cookies();
  c.set(STAFF_COOKIE, raw ?? '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 3600 });
  await setSessionCookie(s.sessionId);
  redirect('/app');
}

export async function exitImpersonationAction() {
  const c = await cookies();
  const staff = c.get(STAFF_COOKIE)?.value;
  const current = c.get(SESSION_COOKIE)?.value;
  if (current) await auth.logout(getCtx(), current).catch(() => undefined);
  c.delete(STAFF_COOKIE);
  if (staff) await setSessionCookie(staff);
  else c.delete(SESSION_COOKIE);
  redirect(staff ? '/admin/customers' : '/login');
}

// ---------- Payments ----------
export async function bankDecisionAction(fd: FormData) {
  const p = await requireStaffPage(['finance']);
  await act('/admin/payments', async () => {
    const ctx = getCtx();
    if (str(fd, 'op') === 'approve') {
      await payments.approveBankTransfer(ctx, p, str(fd, 'id'));
      return 'Transfer approved and wallet credited';
    }
    await payments.rejectBankTransfer(ctx, p, str(fd, 'id'), str(fd, 'reason'));
    return 'Transfer rejected';
  });
}

export async function refundAction(fd: FormData) {
  const p = await requireStaffPage(['finance']);
  await act('/admin/payments', async () => {
    await payments.refundTopUp(getCtx(), p, { paymentId: str(fd, 'id'), amount: str(fd, 'amount'), reason: str(fd, 'reason') });
    return 'Refund recorded. Pay it out to the customer through the payment provider or bank.';
  });
}

export async function reconcileAction() {
  await requireStaffPage(['finance']);
  await act('/admin/payments', async () => {
    const r = await payments.reconcilePayments(getCtx());
    return `Reconciliation ran: ${JSON.stringify(r)}`;
  });
}

// ---------- Sender IDs & review ----------
export async function senderDecisionAction(fd: FormData) {
  const p = await requireStaffPage(['support']);
  await act('/admin/senders', async () => {
    const status = str(fd, 'status') as 'approved' | 'rejected' | 'submitted';
    await senderIds.decideSenderId(getCtx(), p, { senderIdId: str(fd, 'senderIdId'), network: str(fd, 'network') as NetworkCode, status, reason: str(fd, 'reason') || undefined });
    return `Marked ${status}`;
  });
}

export async function reviewDecisionAction(fd: FormData) {
  const p = await requireStaffPage(['support']);
  await act('/admin/review', async () => {
    const d = str(fd, 'decision') === 'reject' ? 'reject' : 'approve';
    await messaging.decideReview(getCtx(), p, str(fd, 'campaignId'), d, str(fd, 'reason') || undefined);
    return d === 'approve' ? 'Campaign approved' : 'Campaign rejected and refunded';
  });
}

// ---------- Pricing ----------
export async function pricingAction(fd: FormData) {
  const p = await requireStaffPage(['finance']);
  const op = str(fd, 'op');
  await act('/admin/pricing', async () => {
    const ctx = getCtx();
    const a = actorOf(p);
    const cur = str(fd, 'currency') === 'USD' ? 'USD' : 'TZS';
    switch (op) {
      case 'rate':
        await pricing.upsertRate(ctx, a, { network: str(fd, 'network') as NetworkCode, currency: cur, minSegments: Number(str(fd, 'minSegments') || 0), retail: str(fd, 'retail') });
        return 'Rate saved';
      case 'deleteRate':
        await pricing.deleteRate(ctx, a, str(fd, 'id'));
        return 'Rate deleted';
      case 'route':
        await pricing.upsertRoute(ctx, a, { network: str(fd, 'network') as NetworkCode, providerCode: str(fd, 'providerCode'), priority: Number(str(fd, 'priority') || 1), cost: str(fd, 'cost'), currency: cur, active: fd.get('active') === 'on' });
        return 'Route saved';
      case 'prefix':
        await pricing.upsertPrefix(ctx, a, { prefix: str(fd, 'prefix'), network: str(fd, 'network') as NetworkCode, verified: fd.get('verified') === 'on', note: str(fd, 'note') || undefined });
        return 'Prefix saved';
      case 'deletePrefix':
        await pricing.deletePrefix(ctx, a, str(fd, 'prefix'));
        return 'Prefix deleted';
      case 'fx':
        await pricing.setExchangeRate(ctx, a, { base: 'USD', quote: 'TZS', rate: str(fd, 'rate') });
        return 'Exchange rate saved';
    }
    return 'Saved';
  });
}

// ---------- Content & suppression ----------
export async function contentAction(fd: FormData) {
  const p = await requireStaffPage(['support']);
  const op = str(fd, 'op');
  await act('/admin/content', async () => {
    const ctx = getCtx();
    if (op === 'add') await content.addBlockedPattern(ctx, actorOf(p), { pattern: str(fd, 'pattern'), kind: str(fd, 'kind') === 'regex' ? 'regex' : 'word', action: str(fd, 'action') === 'block' ? 'block' : 'review', note: str(fd, 'note') || undefined });
    else if (op === 'delete') await content.deleteBlockedPattern(ctx, actorOf(p), str(fd, 'id'));
    else if (op === 'suppress') {
      const r = await contacts.addPlatformSuppression(ctx, p, String(fd.get('numbers') ?? '').split(/[\s,;]+/), str(fd, 'reason') || 'platform');
      return `Platform opt-out updated: ${JSON.stringify(r)}`;
    }
    return 'Saved';
  });
}

// ---------- Settings, staff, tickets ----------
export async function settingAction(fd: FormData) {
  const p = await requireStaffPage([]);
  const key = str(fd, 'key') as SettingKey;
  await act('/admin/settings', async () => {
    let value: unknown;
    try {
      value = JSON.parse(String(fd.get('value') ?? ''));
    } catch {
      throw new AppError('invalid', 'The value must be valid JSON (strings in double quotes)', 400);
    }
    await setSetting(getCtx(), actorOf(p), key, value as never);
    return `${key} saved`;
  });
}

export async function staffAction(fd: FormData) {
  const p = await requireStaffPage([]);
  const op = str(fd, 'op');
  await act('/admin/staff', async () => {
    const ctx = getCtx();
    const role = str(fd, 'role') as 'super_admin' | 'support' | 'finance';
    if (op === 'create') {
      await auth.createStaff(ctx, actorOf(p), { email: str(fd, 'email'), name: str(fd, 'name'), role, password: str(fd, 'password') });
      return 'Staff member created. They must set up two-factor at first login.';
    }
    await admin.setStaffRole(ctx, p, str(fd, 'userId'), op === 'remove' ? null : role);
    return 'Staff role updated';
  });
}

export async function ticketAction(fd: FormData) {
  const p = await requireStaffPage(['support']);
  await act('/admin/tickets', async () => {
    await support.closeTicket(getCtx(), p, str(fd, 'id'));
    return 'Ticket closed';
  });
}
