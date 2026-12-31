import { normalizeTzPhone, parseUnits } from '@photoasms/core';
import type { Currency, Prisma } from '@photoasms/db';
import type { RawCallback } from '@photoasms/providers';
import { now, type Ctx } from './context';
import { AppError, forbidden, invalid, notFound } from './errors';
import { requireRole, requireWrite, type Principal } from './access';
import { postTransaction, walletOf } from './ledger';
import { audit, type Actor, SYSTEM } from './audit';
import { randomToken } from './crypto';
import { notifySms, notifyStaff } from './notify';
import { emitEvent } from './webhooks';
import { sendBrandedEmail } from './emails';

const PENDING_CHECK_MINUTES = 5;
const PENDING_TIMEOUT_MINUTES = 60;

const newReference = () => `PA${Date.now().toString(36).toUpperCase()}${randomToken(4).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4)}`;

/** Mobile-money top-up: USSD push to the payer's phone; the wallet is credited only from the provider callback. */
export async function startMobileTopUp(ctx: Ctx, p: Principal, input: { amount: string; msisdn: string; walletProvider?: 'mpesa' | 'airtel' | 'mixx' | 'halopesa' }) {
  const accountId = requireRole(p, ['owner']);
  requireWrite(p);
  const account = await ctx.db.account.findUniqueOrThrow({ where: { id: accountId } });
  const amountMicros = parseUnits(input.amount, account.walletCurrency).micros;
  const min = account.walletCurrency === 'TZS' ? 1000n * 1_000_000n : 1_000_000n;
  if (amountMicros < min) throw invalid(`Minimum top-up is ${account.walletCurrency === 'TZS' ? 'TZS 1,000' : 'USD 1'}`, { field: 'amount' });
  const phone = normalizeTzPhone(input.msisdn);
  if (!phone.ok) throw invalid('Enter the mobile-money number (+255...)', { field: 'msisdn' });
  const payment = await ctx.db.payment.create({ data: { accountId, method: 'mobile_money', provider: ctx.payments.code, amountMicros, currency: account.walletCurrency, payerMsisdn: phone.e164, reference: newReference() } });
  const r = await ctx.payments.initiatePush({ amountMicros, currency: account.walletCurrency, msisdn: phone.e164, reference: payment.reference, walletProvider: input.walletProvider });
  if (!r.ok) {
    await ctx.db.payment.update({ where: { id: payment.id }, data: { status: 'failed', failureReason: r.error } });
    throw new AppError('payment_failed', `The payment could not start: ${r.error}`, 502);
  }
  return ctx.db.payment.update({ where: { id: payment.id }, data: { providerRef: r.providerRef, provider: r.providerCode ?? ctx.payments.code } });
}

/** Stores the raw callback first, then applies it once. Duplicates and replays move no money. */
/** The provider that handles a payment or callback with this code (the backup's own adapter when it took the payment). */
function providerFor(ctx: Ctx, code?: string) {
  return (code && ctx.payments.route?.(code)) || ctx.payments;
}

export async function handlePaymentCallback(ctx: Ctx, raw: RawCallback, providerCode?: string) {
  const provider = providerFor(ctx, providerCode);
  let update;
  try {
    update = await provider.handleCallback(raw);
  } catch (e) {
    await ctx.db.rawCallback.create({ data: { source: `payment:${provider.code}`, headers: raw.headers as Prisma.InputJsonValue, body: (raw.body ?? {}) as Prisma.InputJsonValue, error: (e as Error).message } });
    throw invalid('Malformed payment callback');
  }
  const dedupeKey = `payment:${provider.code}:${update.eventId}`;
  // Look first so an ordinary duplicate is not logged as a database error; the unique key still decides races.
  if (await ctx.db.rawCallback.findUnique({ where: { dedupeKey }, select: { id: true } })) return { duplicate: true };
  let rawRow;
  try {
    rawRow = await ctx.db.rawCallback.create({ data: { source: `payment:${provider.code}`, headers: raw.headers as Prisma.InputJsonValue, body: (raw.body ?? {}) as Prisma.InputJsonValue, dedupeKey } });
  } catch (e) {
    if ((e as Prisma.PrismaClientKnownRequestError).code === 'P2002') return { duplicate: true };
    throw e;
  }
  const payment = await ctx.db.payment.findUnique({ where: { reference: update.reference } });
  if (!payment) {
    await ctx.db.rawCallback.update({ where: { id: rawRow.id }, data: { error: 'unknown reference' } });
    return { ignored: 'unknown_reference' };
  }
  if (update.amountMicros !== undefined && update.amountMicros !== payment.amountMicros) {
    await ctx.db.rawCallback.update({ where: { id: rawRow.id }, data: { error: 'amount mismatch' } });
    await notifyStaff(ctx, ['finance'], 'Payment amount mismatch', `Payment ${payment.reference}: expected ${payment.amountMicros} micros, callback said ${update.amountMicros}. Not credited.`);
    return { ignored: 'amount_mismatch' };
  }
  if (update.currency && update.currency !== payment.currency) {
    await ctx.db.rawCallback.update({ where: { id: rawRow.id }, data: { error: 'currency mismatch' } });
    return { ignored: 'currency_mismatch' };
  }
  const result = update.status === 'succeeded' ? await markPaymentSucceeded(ctx, payment.id, update.providerRef) : update.status === 'failed' || update.status === 'cancelled' ? await markPaymentFailed(ctx, payment.id, update.reason ?? update.status) : null;
  await ctx.db.rawCallback.update({ where: { id: rawRow.id }, data: { processedAt: now(ctx) } });
  return { applied: !!result, paymentId: payment.id };
}

async function markPaymentSucceeded(ctx: Ctx, paymentId: string, providerRef?: string, approvedBy?: string) {
  const payment = await ctx.db.payment.findUniqueOrThrow({ where: { id: paymentId } });
  if (payment.status === 'succeeded' || payment.status === 'refunded') return null;
  const wallet = await walletOf(ctx.db, payment.accountId);
  await ctx.db.$transaction(async (tx) => {
    await postTransaction(ctx, wallet.id, 'topup', payment.amountMicros, payment.currency, { idempotencyKey: `payment:${payment.id}`, reference: payment.reference, memo: payment.method === 'bank_transfer' ? 'Bank transfer' : 'Mobile money top-up', createdBy: approvedBy, tx });
    await tx.payment.update({ where: { id: payment.id }, data: { status: 'succeeded', providerRef: providerRef ?? payment.providerRef, approvedBy, approvedAt: approvedBy ? now(ctx) : undefined, failureReason: null } });
    await tx.account.update({ where: { id: payment.accountId }, data: { testCreditOnly: false, lastLowBalanceAlertAt: null } });
  });
  await receiptNotice(ctx, payment.accountId, payment.amountMicros, payment.currency, payment.reference);
  const units = `${payment.amountMicros / 1_000_000n}.${String(payment.amountMicros % 1_000_000n).padStart(6, '0').slice(0, 2)}`;
  await emitEvent(ctx, payment.accountId, 'payment.succeeded', { paymentId: payment.id, reference: payment.reference, method: payment.method, amount: units, amountMicros: payment.amountMicros.toString(), currency: payment.currency });
  return true;
}

async function markPaymentFailed(ctx: Ctx, paymentId: string, reason: string) {
  const payment = await ctx.db.payment.findUniqueOrThrow({ where: { id: paymentId } });
  if (payment.status !== 'pending') return null;
  await ctx.db.payment.update({ where: { id: paymentId }, data: { status: 'failed', failureReason: reason } });
  return true;
}

async function receiptNotice(ctx: Ctx, accountId: string, amountMicros: bigint, currency: Currency, reference: string) {
  const owner = await ctx.db.membership.findFirst({ where: { accountId, role: 'owner' }, include: { user: true, account: true } });
  if (!owner) return;
  const amount = `${currency} ${(Number(amountMicros) / 1e6).toLocaleString('en-US', { maximumFractionDigits: currency === 'TZS' ? 0 : 2 })}`;
  if (owner.user.email) await sendBrandedEmail(ctx, owner.user.email, 'topup_receipt', owner.account.locale, { amount, reference });
}

// ---------------- Bank transfers ----------------
export async function requestBankTransfer(ctx: Ctx, p: Principal, input: { amount: string; bankRef: string; proofDocId?: string }) {
  const accountId = requireRole(p, ['owner']);
  requireWrite(p);
  const account = await ctx.db.account.findUniqueOrThrow({ where: { id: accountId } });
  const amountMicros = parseUnits(input.amount, account.walletCurrency).micros;
  if (amountMicros <= 0n) throw invalid('Enter the amount you transferred', { field: 'amount' });
  if (!input.bankRef.trim()) throw invalid('Enter the bank reference', { field: 'bankRef' });
  if (input.proofDocId) {
    const doc = await ctx.db.document.findFirst({ where: { id: input.proofDocId, accountId } });
    if (!doc) throw notFound('Document');
  }
  const payment = await ctx.db.payment.create({ data: { accountId, method: 'bank_transfer', provider: 'bank', amountMicros, currency: account.walletCurrency, bankRef: input.bankRef.trim(), proofDocId: input.proofDocId, reference: newReference() } });
  await notifyStaff(ctx, ['finance'], 'Bank transfer to approve', `${account.name} reported a bank transfer of ${account.walletCurrency} ${input.amount} (bank ref ${input.bankRef}).`);
  return payment;
}

export async function approveBankTransfer(ctx: Ctx, staff: Principal, paymentId: string) {
  if (!staff.staffRole || !['super_admin', 'finance'].includes(staff.staffRole)) throw forbidden('Finance only');
  const payment = await ctx.db.payment.findUnique({ where: { id: paymentId } });
  if (!payment || payment.method !== 'bank_transfer') throw notFound('Bank transfer');
  if (payment.status !== 'pending') throw invalid('This transfer is already decided');
  await markPaymentSucceeded(ctx, paymentId, undefined, staff.userId!);
  await audit(ctx, { type: 'staff', userId: staff.userId, ip: staff.ip }, 'payment.bank_approve', 'Payment', paymentId, { status: 'pending' }, { status: 'succeeded' }, payment.accountId);
}

export async function rejectBankTransfer(ctx: Ctx, staff: Principal, paymentId: string, reason: string) {
  if (!staff.staffRole || !['super_admin', 'finance'].includes(staff.staffRole)) throw forbidden('Finance only');
  if (!reason.trim()) throw invalid('A reason is required');
  const payment = await ctx.db.payment.findUnique({ where: { id: paymentId } });
  if (!payment || payment.method !== 'bank_transfer' || payment.status !== 'pending') throw notFound('Pending bank transfer');
  await ctx.db.payment.update({ where: { id: paymentId }, data: { status: 'failed', failureReason: reason, approvedBy: staff.userId } });
  await audit(ctx, { type: 'staff', userId: staff.userId, ip: staff.ip }, 'payment.bank_reject', 'Payment', paymentId, { status: 'pending' }, { status: 'failed', reason }, payment.accountId);
}

// ---------------- Reconciliation (worker job) ----------------
/** Re-checks stale pending mobile payments. Payments still pending after the timeout go to finance review. */
export async function reconcilePayments(ctx: Ctx) {
  const t = now(ctx).getTime();
  const pending = await ctx.db.payment.findMany({ where: { status: 'pending', method: 'mobile_money', createdAt: { lt: new Date(t - PENDING_CHECK_MINUTES * 60_000) } }, take: 200 });
  const out = { checked: 0, succeeded: 0, failed: 0, timedOut: 0 };
  for (const p of pending) {
    out.checked++;
    const state = await providerFor(ctx, p.provider).checkStatus(p.reference).catch(() => 'pending' as const);
    if (state === 'succeeded') {
      await markPaymentSucceeded(ctx, p.id);
      out.succeeded++;
    } else if (state === 'failed' || state === 'cancelled') {
      await markPaymentFailed(ctx, p.id, state);
      out.failed++;
    } else if (p.createdAt.getTime() < t - PENDING_TIMEOUT_MINUTES * 60_000) {
      await markPaymentFailed(ctx, p.id, 'timeout: no callback (finance review)');
      out.timedOut++;
    }
  }
  if (out.timedOut) await notifyStaff(ctx, ['finance'], 'Payments timed out', `${out.timedOut} mobile-money payments got no callback within ${PENDING_TIMEOUT_MINUTES} minutes. Review them in Payments.`);
  return out;
}

/** A late success callback for a payment marked as timed out is still credited (the customer paid). */
export async function applyLateSuccess(ctx: Ctx, paymentId: string) {
  const p = await ctx.db.payment.findUniqueOrThrow({ where: { id: paymentId } });
  if (p.status === 'failed' && p.failureReason?.startsWith('timeout')) {
    await ctx.db.payment.update({ where: { id: p.id }, data: { status: 'pending' } });
    return markPaymentSucceeded(ctx, p.id);
  }
  return null;
}

// ---------------- Staff money operations ----------------
export async function manualAdjustment(ctx: Ctx, staff: Principal, input: { accountId: string; amount: string; direction: 'credit' | 'debit'; reason: string }) {
  if (!staff.staffRole || !['super_admin', 'support', 'finance'].includes(staff.staffRole)) throw forbidden();
  if (input.reason.trim().length < 5) throw invalid('A reason is required', { field: 'reason' });
  const account = await ctx.db.account.findUniqueOrThrow({ where: { id: input.accountId }, include: { wallet: true } });
  const amountMicros = parseUnits(input.amount, account.walletCurrency).micros;
  if (amountMicros <= 0n) throw invalid('Amount must be positive');
  const r = await postTransaction(ctx, account.wallet!.id, 'adjustment', amountMicros, account.walletCurrency, { debit: input.direction === 'debit', memo: input.reason, createdBy: staff.userId, idempotencyKey: `adj:${randomToken(12)}` });
  await audit(ctx, { type: 'staff', userId: staff.userId, ip: staff.ip }, 'wallet.adjustment', 'LedgerTransaction', r.tx.id, null, { direction: input.direction, amountMicros, currency: account.walletCurrency, reason: input.reason }, account.id);
  return r.tx;
}

export async function refundTopUp(ctx: Ctx, staff: Principal, input: { paymentId: string; amount: string; reason: string }) {
  if (!staff.staffRole || !['super_admin', 'finance'].includes(staff.staffRole)) throw forbidden('Finance only');
  if (input.reason.trim().length < 5) throw invalid('A reason is required', { field: 'reason' });
  const payment = await ctx.db.payment.findUniqueOrThrow({ where: { id: input.paymentId } });
  if (payment.status !== 'succeeded') throw invalid('Only successful payments can be refunded');
  const amountMicros = parseUnits(input.amount, payment.currency).micros;
  if (amountMicros <= 0n || payment.refundedMicros + amountMicros > payment.amountMicros) throw invalid('Refund is more than the payment');
  const wallet = await walletOf(ctx.db, payment.accountId);
  const r = await postTransaction(ctx, wallet.id, 'refund_topup', amountMicros, payment.currency, { idempotencyKey: `refund:${payment.id}:${payment.refundedMicros + amountMicros}`, reference: payment.reference, memo: input.reason, createdBy: staff.userId });
  const refunded = payment.refundedMicros + amountMicros;
  await ctx.db.payment.update({ where: { id: payment.id }, data: { refundedMicros: refunded, status: refunded === payment.amountMicros ? 'refunded' : 'succeeded' } });
  let providerResult: { ok: boolean; error?: string } = { ok: true };
  const refunder = providerFor(ctx, payment.provider);
  if (payment.method === 'mobile_money' && refunder.refund) providerResult = await refunder.refund(payment.reference, amountMicros);
  await audit(ctx, { type: 'staff', userId: staff.userId, ip: staff.ip }, 'payment.refund', 'Payment', payment.id, { refundedMicros: payment.refundedMicros }, { refundedMicros: refunded, reason: input.reason, provider: providerResult }, payment.accountId);
  return { tx: r.tx, providerResult };
}

export async function listPayments(ctx: Ctx, filter: { accountId?: string; status?: string; method?: string; cursor?: string; limit?: number }) {
  const limit = Math.min(filter.limit ?? 50, 200);
  const rows = await ctx.db.payment.findMany({ where: { accountId: filter.accountId, status: filter.status as never, method: filter.method as never }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1, ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}), include: { account: { select: { name: true } } } });
  return { items: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1]!.id : null };
}

export { notifySms, SYSTEM };
export type { Actor };
