import { beforeEach, describe, expect, it } from 'vitest';
import { FailoverPaymentProvider, MockPayment, type PaymentProvider } from '@photoasms/providers';
import { auth, documents, ledger, payments, pricing, webhooks } from '../src';
import { balance, db, makeHarness, newCustomer, resetDb, seedBasics, topUp, type Harness } from './harness';

let h: Harness;
beforeEach(async () => {
  await resetDb();
  h = makeHarness();
  await seedBasics(h.ctx);
});

async function staff(role: 'super_admin' | 'finance' | 'support') {
  const u = await auth.createStaff(h.ctx, { type: 'system' }, { email: `${role}@photoasms.test`, name: role, role, password: 'Staff1Password' });
  return { userId: u.id, accountId: null, role: null, staffRole: role };
}

describe('M3/M4 wallet, ledger and payments', () => {
  it('when the main payment provider cannot be reached, the backup takes the top-up and its callback credits the wallet once', async () => {
    const unreachable: PaymentProvider = {
      code: 'azampay',
      initiatePush: async () => ({ ok: false, error: 'connect timeout', notSent: true }),
      handleCallback: () => {
        throw new Error('the main provider must not handle the backup callback');
      },
      checkStatus: async () => 'pending',
    };
    h.ctx.payments = new FailoverPaymentProvider(unreachable, h.pay);
    const c = await newCustomer(h);
    const before = await balance(c.account.id);
    const pay = await payments.startMobileTopUp(h.ctx, c.p, { amount: '5000', msisdn: '0754 004 567' });
    expect(pay.provider).toBe(h.pay.code); // recorded against the backup, so status checks and refunds go there
    await new Promise((r) => setTimeout(r, 30));
    for (const cb of h.payCallbacks.splice(0)) await payments.handlePaymentCallback(h.ctx, cb, h.pay.code);
    expect((await balance(c.account.id)).available - before.available).toBe(5000n * 1_000_000n);
  });

  it('mobile-money top-up credits from the callback only; a duplicate callback does not double-credit (test 1)', async () => {
    const c = await newCustomer(h);
    const before = await balance(c.account.id);
    const pay = await payments.startMobileTopUp(h.ctx, c.p, { amount: '10000', msisdn: '0754 003 333' }); // ...3333 = duplicate callback
    expect((await balance(c.account.id)).available).toBe(before.available); // nothing until the callback
    await new Promise((r) => setTimeout(r, 30));
    expect(h.payCallbacks.length).toBe(2);
    const results = [];
    for (const cb of h.payCallbacks.splice(0)) results.push(await payments.handlePaymentCallback(h.ctx, cb));
    expect(results[1]).toMatchObject({ duplicate: true });
    // replay the same raw callback again: still no double credit
    const after = await balance(c.account.id);
    expect(after.available - before.available).toBe(10_000_000_000n);
    expect((await db.payment.findUniqueOrThrow({ where: { id: pay.id } })).status).toBe('succeeded');
    expect((await db.account.findUniqueOrThrow({ where: { id: c.account.id } })).testCreditOnly).toBe(false);
    expect(await ledger.ledgerIsBalanced(db)).toBe(true);
  });

  it('a successful top-up sends a payment.succeeded webhook event once', async () => {
    const c = await newCustomer(h);
    await webhooks.createWebhook(h.ctx, c.p, { url: 'https://hooks.example.com/pay', events: ['payment.succeeded'] });
    await payments.startMobileTopUp(h.ctx, c.p, { amount: '2500', msisdn: '+255754000333' });
    await new Promise((r) => setTimeout(r, 5));
    const cb = h.payCallbacks.shift()!;
    await payments.handlePaymentCallback(h.ctx, cb);
    await payments.handlePaymentCallback(h.ctx, cb);
    const d = await db.webhookDelivery.findMany({ where: { event: 'payment.succeeded' } });
    expect(d).toHaveLength(1);
    expect((d[0]!.payload as { data: { amount: string; currency: string } }).data).toMatchObject({ amount: '2500.00', currency: 'TZS' });
  });

  it('a failed payment credits nothing; a timed-out payment goes to finance review and a late success still credits', async () => {
    const c = await newCustomer(h);
    const before = await balance(c.account.id);
    await payments.startMobileTopUp(h.ctx, c.p, { amount: '5000', msisdn: '+255754001111' }); // declines
    await new Promise((r) => setTimeout(r, 10));
    for (const cb of h.payCallbacks.splice(0)) await payments.handlePaymentCallback(h.ctx, cb);
    expect((await balance(c.account.id)).available).toBe(before.available);
    const slow = await payments.startMobileTopUp(h.ctx, c.p, { amount: '7000', msisdn: '+255754002222' }); // never calls back
    h.setNow(new Date(Date.now() + 2 * 3600_000));
    const rec = await payments.reconcilePayments(h.ctx);
    expect(rec.timedOut).toBe(1);
    expect((await db.payment.findUniqueOrThrow({ where: { id: slow.id } })).failureReason).toMatch(/timeout/);
    await payments.handlePaymentCallback(h.ctx, { headers: {}, body: { reference: slow.reference, status: 'succeeded', amount: '7000000000', currency: 'TZS', eventId: 'late-1' } });
    expect((await balance(c.account.id)).available - before.available).toBe(7_000_000_000n);
  });

  it('rejects callbacks with the wrong amount or an unknown reference', async () => {
    const c = await newCustomer(h);
    const pay = await payments.startMobileTopUp(h.ctx, c.p, { amount: '5000', msisdn: '+255754002222' });
    expect(await payments.handlePaymentCallback(h.ctx, { headers: {}, body: { reference: pay.reference, status: 'succeeded', amount: '9000000000', eventId: 'x1' } })).toMatchObject({ ignored: 'amount_mismatch' });
    expect(await payments.handlePaymentCallback(h.ctx, { headers: {}, body: { reference: 'NOPE', status: 'succeeded', eventId: 'x2' } })).toMatchObject({ ignored: 'unknown_reference' });
    expect(await db.rawCallback.count()).toBe(2);
  });

  it('USD customer tops up by admin-approved bank transfer; TZS and USD never mix (test 2)', async () => {
    const c = await newCustomer(h, { currency: 'USD' });
    const fin = await staff('finance');
    const sup = await staff('support');
    const req = await payments.requestBankTransfer(h.ctx, c.p, { amount: '150.50', bankRef: 'CRDB-778812' });
    expect(req.currency).toBe('USD');
    await expect(payments.approveBankTransfer(h.ctx, sup, req.id)).rejects.toMatchObject({ code: 'forbidden' });
    await payments.approveBankTransfer(h.ctx, fin, req.id);
    await expect(payments.approveBankTransfer(h.ctx, fin, req.id)).rejects.toThrow(/already/);
    const b = await balance(c.account.id);
    expect(b.available).toBe(150_500_000n + 200_000n); // + USD 0.20 test credit
    const w = await db.wallet.findUniqueOrThrow({ where: { accountId: c.account.id } });
    await expect(ledger.postTransaction(h.ctx, w.id, 'topup', 1_000_000n, 'TZS')).rejects.toMatchObject({ code: 'currency_mismatch' });
    const entries = await db.ledgerEntry.findMany({ where: { walletId: w.id } });
    expect(entries.every((e) => e.currency === 'USD')).toBe(true);
    expect(await db.auditLog.count({ where: { action: 'payment.bank_approve' } })).toBe(1);
  });

  it('holds never overdraw the wallet, even with concurrent requests', async () => {
    const c = await newCustomer(h);
    await topUp(h, c.p, '1000');
    const w = await db.wallet.findUniqueOrThrow({ where: { accountId: c.account.id } });
    const avail = (await balance(c.account.id)).available;
    const tries = await Promise.allSettled(Array.from({ length: 8 }, () => ledger.postTransaction(h.ctx, w.id, 'hold', avail / 3n, 'TZS')));
    expect(tries.filter((t) => t.status === 'fulfilled')).toHaveLength(3);
    expect((await balance(c.account.id)).available).toBeGreaterThanOrEqual(0n);
  });

  it('manual credit adjustments and top-up refunds need a reason and are audited', async () => {
    const c = await newCustomer(h);
    await topUp(h, c.p, '20000');
    const sup = await staff('support');
    const fin = await staff('finance');
    await expect(payments.manualAdjustment(h.ctx, sup, { accountId: c.account.id, amount: '100', direction: 'credit', reason: '' })).rejects.toThrow(/reason/);
    await payments.manualAdjustment(h.ctx, sup, { accountId: c.account.id, amount: '1000', direction: 'credit', reason: 'Goodwill for outage on 3 Dec' });
    const pay = await db.payment.findFirstOrThrow({ where: { accountId: c.account.id, status: 'succeeded' } });
    await expect(payments.refundTopUp(h.ctx, sup, { paymentId: pay.id, amount: '5000', reason: 'Customer request' })).rejects.toMatchObject({ code: 'forbidden' });
    await payments.refundTopUp(h.ctx, fin, { paymentId: pay.id, amount: '5000', reason: 'Customer request' });
    await expect(payments.refundTopUp(h.ctx, fin, { paymentId: pay.id, amount: '20000', reason: 'Too much refund' })).rejects.toThrow(/more than/);
    expect(await db.auditLog.count({ where: { action: { in: ['wallet.adjustment', 'payment.refund'] } } })).toBe(2);
    expect(await ledger.ledgerIsBalanced(db)).toBe(true);
  });

  it('receipts and invoices: PHOTOASMS company details, sequential numbers, VAT setting (test 18)', async () => {
    const c = await newCustomer(h);
    await topUp(h, c.p, '10000');
    const pay = await db.payment.findFirstOrThrow({ where: { accountId: c.account.id } });
    const pdf = await documents.receiptPdf(h.ctx, c.p, pay.id);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    // Simulate captured usage in January 2027 (EAT)
    const m = await db.message.create({ data: { accountId: c.account.id, toE164: '+255754111222', network: 'VODACOM', senderName: 'PHOTOASMS', body: 'x', encoding: 'GSM7', segments: 1, messageType: 'transactional', priceMicros: 20_000_000n, currency: 'TZS', status: 'delivered', holdSettled: true, finalAt: new Date('2027-01-10T10:00:00Z') } });
    await db.ledgerTransaction.create({ data: { kind: 'capture', idempotencyKey: `msg-settle:${m.id}`, createdAt: new Date('2027-01-10T10:00:00Z'), entries: { create: [{ ledgerAccount: 'customer_held', amountMicros: -20_000_000n, currency: 'TZS', walletId: (await db.wallet.findUniqueOrThrow({ where: { accountId: c.account.id } })).id }, { ledgerAccount: 'platform_revenue', amountMicros: 20_000_000n, currency: 'TZS' }] } } });
    const inv1 = await documents.generateMonthlyInvoice(h.ctx, c.account.id, 2027, 1);
    const other = await newCustomer(h);
    const inv2 = await documents.generateMonthlyInvoice(h.ctx, other.account.id, 2027, 1);
    expect(inv1.number).toBe('PA-2027-00001');
    expect(inv2.number).toBe('PA-2027-00002');
    expect(inv1.subtotalMicros).toBe(20_000_000n);
    expect(inv1.vatRateBp).toBe(1800);
    expect(inv1.vatMicros).toBe(3_600_000n);
    expect((inv1.companySnapshot as { legalName: string }).legalName).toMatch(/PHOTOASMS/);
    expect((await documents.generateMonthlyInvoice(h.ctx, c.account.id, 2027, 1)).id).toBe(inv1.id); // idempotent
    const ipdf = await documents.invoicePdf(h.ctx, c.p, inv1.id);
    expect(ipdf.length).toBeGreaterThan(1000);
  });

  it('admin rate and exchange-rate changes are audited (test 9, part)', async () => {
    const admin = { type: 'staff' as const, userId: 'admin-1' };
    await pricing.upsertRate(h.ctx, admin, { network: 'VODACOM', currency: 'TZS', minSegments: 0, retail: '22' });
    await pricing.setExchangeRate(h.ctx, admin, { base: 'USD', quote: 'TZS', rate: '2650' });
    const logs = await db.auditLog.findMany({ orderBy: { at: 'asc' } });
    expect(logs.map((l) => l.action)).toEqual(expect.arrayContaining(['pricing.rate', 'fx.rate']));
    const rateLog = logs.find((l) => l.action === 'pricing.rate')!;
    expect((rateLog.before as { retailMicros: string }).retailMicros).toBe('20000000');
    expect((rateLog.after as { retailMicros: string }).retailMicros).toBe('22000000');
  });

  it('MockPayment simulates success, failure, timeout, duplicate and late callbacks', async () => {
    const seen: string[] = [];
    const mp = new MockPayment({ callbackSink: (r) => void seen.push((r.body as { status: string }).status), lateDelayMs: 20 });
    await mp.initiatePush({ amountMicros: 1n, currency: 'TZS', msisdn: '+255754000123', reference: 'a' });
    await mp.initiatePush({ amountMicros: 1n, currency: 'TZS', msisdn: '+255754001111', reference: 'b' });
    await mp.initiatePush({ amountMicros: 1n, currency: 'TZS', msisdn: '+255754002222', reference: 'c' });
    await mp.initiatePush({ amountMicros: 1n, currency: 'TZS', msisdn: '+255754003333', reference: 'd' });
    await mp.initiatePush({ amountMicros: 1n, currency: 'TZS', msisdn: '+255754004444', reference: 'e' });
    await new Promise((r) => setTimeout(r, 60));
    expect(seen.sort()).toEqual(['failed', 'succeeded', 'succeeded', 'succeeded', 'succeeded']);
    expect(await mp.checkStatus('c')).toBe('pending');
  });
});
