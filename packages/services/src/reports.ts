import type { Currency, Prisma } from '@photoasms/db';
import type { Ctx } from './context';
import { requireStaff, tenant, ownOnly, type Principal } from './access';
import { latestExchangeRate } from './pricing';
import { toCsv, toXlsx } from './sheets';

export interface Range {
  from: Date;
  to: Date;
}

/** Customer: spend per day (EAT) in the wallet currency, from captured ledger entries. */
export async function spendOverTime(ctx: Ctx, p: Principal, r: Range) {
  const wallet = await ctx.db.wallet.findUniqueOrThrow({ where: { accountId: tenant(p) } });
  const rows = await ctx.db.$queryRaw<{ day: string; micros: bigint }[]>`
    SELECT to_char(date_trunc('day', e."createdAt" + interval '3 hours'), 'YYYY-MM-DD') AS day, SUM(e."amountMicros")::bigint AS micros
    FROM "LedgerEntry" e JOIN "LedgerTransaction" t ON t.id = e."transactionId"
    WHERE e."walletId" = ${wallet.id} AND e."ledgerAccount" = 'customer_held' AND t.kind = 'capture' AND e."createdAt" >= ${r.from} AND e."createdAt" < ${r.to}
    GROUP BY 1 ORDER BY 1`;
  return { currency: wallet.currency, days: rows.map((x) => ({ day: x.day, micros: -x.micros })) };
}

export async function messageSummary(ctx: Ctx, p: Principal, r: Range) {
  const where: Prisma.MessageWhereInput = { accountId: tenant(p), createdBy: ownOnly(p), createdAt: { gte: r.from, lt: r.to } };
  const rows = await ctx.db.message.groupBy({ by: ['network', 'status'], where, _count: { _all: true }, _sum: { segments: true } });
  return rows.map((x) => ({ network: x.network ?? 'UNKNOWN', status: x.status, messages: x._count._all, segments: x._sum.segments ?? 0 }));
}

export async function exportMessages(ctx: Ctx, p: Principal, r: Range & { campaignId?: string; format: 'csv' | 'xlsx' }) {
  const rows = await ctx.db.message.findMany({ where: { accountId: tenant(p), createdBy: ownOnly(p), campaignId: r.campaignId, createdAt: { gte: r.from, lt: r.to } }, orderBy: { createdAt: 'asc' }, take: 200_000 });
  const table: (string | number | null)[][] = [['created_at', 'to', 'network', 'sender', 'status', 'error', 'segments', 'price', 'currency', 'message']];
  for (const m of rows) table.push([m.createdAt.toISOString(), m.toE164, m.network, m.senderName, m.status, m.errorCode, m.segments, (Number(m.priceMicros) / 1e6).toString(), m.currency, m.body]);
  return r.format === 'xlsx' ? toXlsx('Messages', table) : Buffer.from(toCsv(table));
}

export async function exportTransactions(ctx: Ctx, p: Principal, r: Range & { format: 'csv' | 'xlsx' }) {
  const wallet = await ctx.db.wallet.findUniqueOrThrow({ where: { accountId: tenant(p) } });
  const rows = await ctx.db.ledgerEntry.findMany({ where: { walletId: wallet.id, ledgerAccount: 'customer_available', createdAt: { gte: r.from, lt: r.to } }, include: { transaction: true }, orderBy: { createdAt: 'asc' } });
  const table: (string | number | null)[][] = [['date', 'type', 'amount', 'currency', 'reference', 'memo']];
  for (const e of rows) table.push([e.createdAt.toISOString(), e.transaction.kind, (Number(e.amountMicros) / 1e6).toString(), e.currency, e.transaction.reference, e.transaction.memo]);
  return r.format === 'xlsx' ? toXlsx('Transactions', table) : Buffer.from(toCsv(table));
}

/** Staff: revenue (captured sales), upstream cost and margin per currency, plus a combined TZS view using the exchange rate. */
export async function platformFinance(ctx: Ctx, staff: Principal, r: Range) {
  requireStaff(staff, ['finance', 'support']);
  const rows = await ctx.db.$queryRaw<{ currency: Currency; revenue: bigint; cost: bigint; messages: bigint }[]>`
    SELECT m.currency, COALESCE(SUM(m."priceMicros"),0)::bigint AS revenue, COALESCE(SUM(m."costMicros"),0)::bigint AS cost, COUNT(*)::bigint AS messages
    FROM "Message" m JOIN "LedgerTransaction" t ON t."idempotencyKey" = 'msg-settle:' || m.id
    WHERE t.kind = 'capture' AND t."createdAt" >= ${r.from} AND t."createdAt" < ${r.to}
    GROUP BY m.currency`;
  const topups = await ctx.db.payment.groupBy({ by: ['currency'], where: { status: { in: ['succeeded', 'refunded'] }, updatedAt: { gte: r.from, lt: r.to } }, _sum: { amountMicros: true, refundedMicros: true } });
  const fx = await latestExchangeRate(ctx, 'USD', 'TZS');
  const byCurrency = (['TZS', 'USD'] as const).map((c) => {
    const x = rows.find((y) => y.currency === c);
    const t = topups.find((y) => y.currency === c);
    return { currency: c, revenueMicros: x?.revenue ?? 0n, costMicros: x?.cost ?? 0n, marginMicros: (x?.revenue ?? 0n) - (x?.cost ?? 0n), messages: Number(x?.messages ?? 0n), topupsMicros: (t?._sum.amountMicros ?? 0n) - (t?._sum.refundedMicros ?? 0n) };
  });
  const toTzs = (usd: bigint) => (fx ? (usd * fx.rateMicros) / 1_000_000n : null);
  const usd = byCurrency[1]!;
  const tzs = byCurrency[0]!;
  const combined = fx
    ? { currency: 'TZS' as const, rate: fx.rateMicros, rateDate: fx.effectiveDate, revenueMicros: tzs.revenueMicros + toTzs(usd.revenueMicros)!, costMicros: tzs.costMicros + toTzs(usd.costMicros)!, marginMicros: tzs.marginMicros + toTzs(usd.marginMicros)! }
    : null;
  return { byCurrency, combined, note: combined ? 'Combined figures use the latest admin exchange rate and are for reporting only.' : 'Set a USD→TZS exchange rate to see combined figures.' };
}

export async function adminDashboard(ctx: Ctx, staff: Principal, queueDepth?: () => Promise<Record<string, number>>) {
  requireStaff(staff);
  const start = new Date(Date.now() - ((Date.now() + 3 * 3600_000) % 86400_000));
  const [messagesToday, byStatus, providers, pendingBank, pendingSenders, pendingReview, tickets] = await Promise.all([
    ctx.db.message.count({ where: { createdAt: { gte: start } } }),
    ctx.db.message.groupBy({ by: ['status'], where: { createdAt: { gte: start } }, _count: { _all: true } }),
    ctx.db.provider.findMany(),
    ctx.db.payment.count({ where: { method: 'bank_transfer', status: 'pending' } }),
    ctx.db.senderIdNetworkStatus.count({ where: { status: { in: ['pending', 'submitted'] } } }),
    ctx.db.reviewItem.count({ where: { decision: null } }),
    ctx.db.supportTicket.count({ where: { status: 'open' } }),
  ]);
  const finance = staff.staffRole === 'support' ? null : await platformFinance(ctx, staff, { from: start, to: new Date(Date.now() + 1000) });
  return { messagesToday, byStatus: byStatus.map((b) => ({ status: b.status, count: b._count._all })), providers, pendingBank, pendingSenders, pendingReview, openTickets: tickets, finance, queues: queueDepth ? await queueDepth() : null };
}
