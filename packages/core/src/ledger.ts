import type { Currency } from './money';

/**
 * Double-entry ledger rules (pure). Ledger accounts:
 *  - customer_available: money the customer can spend
 *  - customer_held: reserved for queued messages
 *  - platform_revenue: captured SMS sales
 *  - payment_clearing: money received from payment providers / bank
 *  - adjustments: manual credits and debits by staff
 *  - promotions: free test credits
 * Customer balances are the negative of their account side in this convention, so we
 * store signed amounts where a CREDIT to the customer is positive on customer_* accounts.
 */
export type LedgerAccount = 'customer_available' | 'customer_held' | 'platform_revenue' | 'payment_clearing' | 'adjustments' | 'promotions' | 'refunds';

export interface Entry {
  account: LedgerAccount;
  amountMicros: bigint;
  currency: Currency;
}

export type TxKind = 'topup' | 'hold' | 'capture' | 'release' | 'refund_topup' | 'adjustment' | 'test_credit';

export function assertBalanced(entries: readonly Entry[]): void {
  if (entries.length < 2) throw new Error('A ledger transaction needs at least two entries');
  const byCurrency = new Map<Currency, bigint>();
  for (const e of entries) byCurrency.set(e.currency, (byCurrency.get(e.currency) ?? 0n) + e.amountMicros);
  if (byCurrency.size !== 1) throw new Error('A ledger transaction must use exactly one currency');
  for (const [c, total] of byCurrency) {
    if (total !== 0n) throw new Error(`Unbalanced ledger transaction in ${c}: off by ${total} micros`);
  }
}

export function buildEntries(kind: TxKind, amountMicros: bigint, currency: Currency): Entry[] {
  if (amountMicros <= 0n) throw new Error('Ledger amounts must be positive');
  const e = (account: LedgerAccount, sign: 1n | -1n): Entry => ({ account, amountMicros: amountMicros * sign, currency });
  switch (kind) {
    case 'topup':
      return [e('customer_available', 1n), e('payment_clearing', -1n)];
    case 'test_credit':
      return [e('customer_available', 1n), e('promotions', -1n)];
    case 'hold':
      return [e('customer_available', -1n), e('customer_held', 1n)];
    case 'capture':
      return [e('customer_held', -1n), e('platform_revenue', 1n)];
    case 'release':
      return [e('customer_held', -1n), e('customer_available', 1n)];
    case 'refund_topup':
      return [e('customer_available', -1n), e('refunds', 1n)];
    case 'adjustment':
      return [e('customer_available', 1n), e('adjustments', -1n)];
  }
}

/** Negative adjustment (debit) helper. */
export function buildDebitAdjustment(amountMicros: bigint, currency: Currency): Entry[] {
  return [
    { account: 'customer_available', amountMicros: -amountMicros, currency },
    { account: 'adjustments', amountMicros, currency },
  ];
}

export function balances(entries: readonly Entry[]): { available: bigint; held: bigint } {
  let available = 0n;
  let held = 0n;
  for (const e of entries) {
    if (e.account === 'customer_available') available += e.amountMicros;
    if (e.account === 'customer_held') held += e.amountMicros;
  }
  return { available, held };
}
