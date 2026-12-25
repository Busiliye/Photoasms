import { assertBalanced, buildDebitAdjustment, buildEntries, type Entry, type TxKind } from '@photoasms/core';
import type { Currency, Prisma, PrismaClient, Tx } from '@photoasms/db';
import type { Ctx } from './context';
import { AppError } from './errors';

export interface PostOptions {
  idempotencyKey?: string;
  reference?: string;
  memo?: string;
  createdBy?: string | null;
  /** Debit adjustment instead of credit (kind 'adjustment' only). */
  debit?: boolean;
  /** Run inside an existing transaction. */
  tx?: Tx;
}

export type DbLike = PrismaClient | Tx;

/** Locks the wallet row so concurrent holds cannot overdraw it. */
async function lockWallet(tx: Tx, walletId: string) {
  await tx.$queryRaw`SELECT id FROM "Wallet" WHERE id = ${walletId} FOR UPDATE`;
}

export async function walletBalances(db: DbLike, walletId: string): Promise<{ available: bigint; held: bigint }> {
  const rows = await db.ledgerEntry.groupBy({ by: ['ledgerAccount'], where: { walletId, ledgerAccount: { in: ['customer_available', 'customer_held'] } }, _sum: { amountMicros: true } });
  const get = (a: string) => rows.find((r) => r.ledgerAccount === a)?._sum.amountMicros ?? 0n;
  return { available: get('customer_available'), held: get('customer_held') };
}

/**
 * Posts one balanced, single-currency ledger transaction. Idempotent on idempotencyKey: a retry or a
 * duplicate callback returns the original transaction and moves no money.
 */
export async function postTransaction(ctx: Ctx, walletId: string, kind: TxKind, amountMicros: bigint, currency: Currency, opts: PostOptions = {}) {
  const run = async (tx: Tx) => {
    if (opts.idempotencyKey) {
      const existing = await tx.ledgerTransaction.findUnique({ where: { idempotencyKey: opts.idempotencyKey } });
      if (existing) return { tx: existing, duplicate: true };
    }
    await lockWallet(tx, walletId);
    const wallet = await tx.wallet.findUniqueOrThrow({ where: { id: walletId } });
    if (wallet.currency !== currency) throw new AppError('currency_mismatch', `This wallet is in ${wallet.currency}; TZS and USD are never mixed`, 422);
    const entries: Entry[] = kind === 'adjustment' && opts.debit ? buildDebitAdjustment(amountMicros, currency) : buildEntries(kind, amountMicros, currency);
    assertBalanced(entries);
    // Spending money (hold, refund of a top-up, debit adjustment) needs enough available balance.
    const spends = entries.find((e) => e.account === 'customer_available' && e.amountMicros < 0n);
    if (spends) {
      const bal = await walletBalances(tx, walletId);
      if (bal.available + spends.amountMicros < 0n) throw new AppError('insufficient_balance', 'Not enough balance. Please top up.', 402, { availableMicros: bal.available.toString(), neededMicros: (-spends.amountMicros).toString() });
    }
    if (kind === 'capture' || kind === 'release') {
      const bal = await walletBalances(tx, walletId);
      if (bal.held < amountMicros) throw new AppError('ledger_invariant', 'Cannot settle more than is held', 500);
    }
    const created = await tx.ledgerTransaction.create({
      data: {
        kind,
        reference: opts.reference,
        idempotencyKey: opts.idempotencyKey,
        memo: opts.memo,
        createdBy: opts.createdBy ?? null,
        entries: { create: entries.map((e) => ({ ledgerAccount: e.account, amountMicros: e.amountMicros, currency: e.currency, walletId: e.account.startsWith('customer_') ? walletId : null })) },
      },
    });
    return { tx: created, duplicate: false };
  };
  if (opts.tx) return run(opts.tx);
  try {
    return await ctx.db.$transaction((tx) => run(tx), { isolationLevel: 'ReadCommitted' });
  } catch (e) {
    // Two concurrent duplicates: the unique key decides; the loser returns the winner.
    if (opts.idempotencyKey && (e as Prisma.PrismaClientKnownRequestError).code === 'P2002') {
      const existing = await ctx.db.ledgerTransaction.findUniqueOrThrow({ where: { idempotencyKey: opts.idempotencyKey } });
      return { tx: existing, duplicate: true };
    }
    throw e;
  }
}

export async function walletOf(db: DbLike, accountId: string) {
  return db.wallet.findUniqueOrThrow({ where: { accountId } });
}

export async function history(ctx: Ctx, walletId: string, opts: { cursor?: string; limit?: number; from?: Date; to?: Date } = {}) {
  const limit = Math.min(opts.limit ?? 50, 500);
  const rows = await ctx.db.ledgerEntry.findMany({
    where: { walletId, ledgerAccount: 'customer_available', createdAt: { gte: opts.from, lte: opts.to } },
    include: { transaction: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  return {
    items: rows.slice(0, limit).map((r) => ({ id: r.id, at: r.createdAt, kind: r.transaction.kind, amountMicros: r.amountMicros, currency: r.currency, reference: r.transaction.reference, memo: r.transaction.memo })),
    nextCursor: rows.length > limit ? rows[limit - 1]!.id : null,
  };
}

/** Platform-level check: every transaction sums to zero (used by reconciliation and tests). */
export async function ledgerIsBalanced(db: DbLike): Promise<boolean> {
  const bad = await db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM (SELECT "transactionId" FROM "LedgerEntry" GROUP BY "transactionId", currency HAVING SUM("amountMicros") <> 0) t`;
  return (bad[0]?.n ?? 0n) === 0n;
}
