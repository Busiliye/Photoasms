import { type Currency, type Money, money, add } from './money';
import type { NetworkCode } from './phone';

export interface Rate {
  network: NetworkCode;
  currency: Currency;
  /** Tier applies when the order has at least this many segments in total. */
  minSegments: number;
  retailMicros: bigint;
}

export interface RateOverride {
  network: NetworkCode;
  currency: Currency;
  retailMicros: bigint;
}

export interface QuoteLine {
  network: NetworkCode | 'UNKNOWN';
  recipients: number;
  segmentsPerMessage: number;
  segments: number;
  unitPrice: Money;
  total: Money;
}

export interface Quote {
  currency: Currency;
  lines: QuoteLine[];
  totalSegments: number;
  totalRecipients: number;
  total: Money;
  /** Networks we could not price (no rate configured or unknown network). */
  unpriced: string[];
}

/** Picks the best tier for this network+currency given total order size. */
export function selectRate(rates: readonly Rate[], network: NetworkCode, currency: Currency, totalSegments: number): Rate | null {
  const candidates = rates
    .filter((r) => r.network === network && r.currency === currency && totalSegments >= r.minSegments)
    .sort((a, b) => b.minSegments - a.minSegments);
  return candidates[0] ?? null;
}

export function unitPrice(
  network: NetworkCode,
  currency: Currency,
  totalSegments: number,
  rates: readonly Rate[],
  overrides: readonly RateOverride[] = [],
): Money | null {
  const o = overrides.find((x) => x.network === network && x.currency === currency);
  if (o) return money(o.retailMicros, currency);
  const r = selectRate(rates, network, currency, totalSegments);
  return r ? money(r.retailMicros, currency) : null;
}

/**
 * Quote an order. `recipientsByNetwork` counts recipients per network; every message has the same
 * number of segments (personalised messages are quoted per message by the caller using quoteMessages).
 */
export function quote(
  recipientsByNetwork: Partial<Record<NetworkCode | 'UNKNOWN', number>>,
  segmentsPerMessage: number,
  currency: Currency,
  rates: readonly Rate[],
  overrides: readonly RateOverride[] = [],
): Quote {
  const totalRecipients = Object.values(recipientsByNetwork).reduce((a, b) => a + (b ?? 0), 0);
  const totalSegments = totalRecipients * segmentsPerMessage;
  const lines: QuoteLine[] = [];
  const unpriced: string[] = [];
  let total = money(0n, currency);
  for (const [net, count] of Object.entries(recipientsByNetwork)) {
    if (!count) continue;
    const price = net === 'UNKNOWN' ? null : unitPrice(net as NetworkCode, currency, totalSegments, rates, overrides);
    if (!price) {
      unpriced.push(net);
      continue;
    }
    const segs = count * segmentsPerMessage;
    const lineTotal = money(price.micros * BigInt(segs), currency);
    total = add(total, lineTotal);
    lines.push({ network: net as NetworkCode, recipients: count, segmentsPerMessage, segments: segs, unitPrice: price, total: lineTotal });
  }
  return { currency, lines, totalSegments, totalRecipients, total, unpriced };
}

export interface MessageToPrice {
  network: NetworkCode | null;
  segments: number;
}

/** Per-message pricing for personalised campaigns (segments may differ per message). */
export function quoteMessages(messages: readonly MessageToPrice[], currency: Currency, rates: readonly Rate[], overrides: readonly RateOverride[] = []) {
  const totalSegments = messages.reduce((a, m) => a + m.segments, 0);
  const priced = messages.map((m) => {
    const p = m.network ? unitPrice(m.network, currency, totalSegments, rates, overrides) : null;
    return { ...m, unitPrice: p, total: p ? money(p.micros * BigInt(m.segments), currency) : null };
  });
  const total = priced.reduce((acc, m) => (m.total ? add(acc, m.total) : acc), money(0n, currency));
  return { priced, total, totalSegments, unpricedCount: priced.filter((p) => !p.total).length };
}
