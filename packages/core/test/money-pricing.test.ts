import { describe, it, expect } from 'vitest';
import { parseUnits, add, money, formatMoney, toDecimalString } from '../src/money';
import { quote, quoteMessages, type Rate } from '../src/pricing';

const rates: Rate[] = [
  { network: 'VODACOM', currency: 'TZS', minSegments: 0, retailMicros: 25_000_000n },
  { network: 'VODACOM', currency: 'TZS', minSegments: 10_000, retailMicros: 20_000_000n },
  { network: 'AIRTEL', currency: 'TZS', minSegments: 0, retailMicros: 24_500_000n },
  { network: 'VODACOM', currency: 'USD', minSegments: 0, retailMicros: 9_500n },
];

describe('money', () => {
  it('parses decimals exactly', () => {
    expect(parseUnits('18.5', 'TZS').micros).toBe(18_500_000n);
    expect(parseUnits('0.0085', 'USD').micros).toBe(8_500n);
    expect(parseUnits('-2', 'USD').micros).toBe(-2_000_000n);
  });
  it('refuses to add TZS to USD', () => {
    expect(() => add(money(1n, 'TZS'), money(1n, 'USD'))).toThrow(/never added/);
  });
  it('formats with currency-specific decimals', () => {
    expect(formatMoney(parseUnits('4500.4', 'TZS'))).toBe('TZS 4,500');
    expect(formatMoney(parseUnits('12.345', 'USD'))).toBe('USD 12.35');
    expect(formatMoney(parseUnits('0.0085', 'USD'), 'rate')).toBe('USD 0.0085');
    expect(toDecimalString(money(-500_000n, 'USD'), 0)).toBe('-1');
  });
});

describe('pricing', () => {
  it('prices per network and segment', () => {
    const q = quote({ VODACOM: 100, AIRTEL: 50 }, 2, 'TZS', rates);
    expect(q.totalSegments).toBe(300);
    expect(q.total.micros).toBe(100n * 2n * 25_000_000n + 50n * 2n * 24_500_000n);
    expect(q.lines).toHaveLength(2);
  });
  it('applies volume tiers on total segments', () => {
    const q = quote({ VODACOM: 10_000 }, 1, 'TZS', rates);
    expect(q.lines[0]!.unitPrice.micros).toBe(20_000_000n);
  });
  it('applies customer overrides first', () => {
    const q = quote({ VODACOM: 1 }, 1, 'TZS', rates, [{ network: 'VODACOM', currency: 'TZS', retailMicros: 15_000_000n }]);
    expect(q.total.micros).toBe(15_000_000n);
  });
  it('reports unpriced networks instead of guessing', () => {
    const q = quote({ HALOTEL: 3, UNKNOWN: 1 }, 1, 'TZS', rates);
    expect(q.unpriced.sort()).toEqual(['HALOTEL', 'UNKNOWN']);
    expect(q.total.micros).toBe(0n);
  });
  it('USD prices stay in USD', () => {
    const q = quote({ VODACOM: 1000 }, 1, 'USD', rates);
    expect(q.total).toEqual({ micros: 9_500_000n, currency: 'USD' });
  });
  it('quoteMessages handles different segment counts', () => {
    const r = quoteMessages([{ network: 'VODACOM', segments: 1 }, { network: 'VODACOM', segments: 2 }, { network: null, segments: 1 }], 'TZS', rates);
    expect(r.total.micros).toBe(75_000_000n);
    expect(r.unpricedCount).toBe(1);
  });
});
