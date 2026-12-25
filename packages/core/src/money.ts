/**
 * Money is stored as integer micro-units (BigInt): 1 unit = 1,000,000 micros.
 * Per-SMS prices are often fractions of a cent or shilling, so cents are not enough.
 */
export type Currency = 'TZS' | 'USD';
export const CURRENCIES: readonly Currency[] = ['TZS', 'USD'] as const;
export const MICROS_PER_UNIT = 1_000_000n;

export interface Money {
  readonly micros: bigint;
  readonly currency: Currency;
}

export function money(micros: bigint | number, currency: Currency): Money {
  if (typeof micros === 'number' && !Number.isInteger(micros)) {
    throw new Error('money() needs integer micros');
  }
  return { micros: BigInt(micros), currency };
}

/** Parse a decimal string like "18.5" or "0.0085" into micros, exactly (no floats). */
export function parseUnits(value: string, currency: Currency): Money {
  const s = value.trim();
  if (!/^-?\d+(\.\d{1,6})?$/.test(s)) throw new Error(`Invalid amount: ${value}`);
  const neg = s.startsWith('-');
  const [whole, frac = ''] = s.replace('-', '').split('.');
  const micros = BigInt(whole!) * MICROS_PER_UNIT + BigInt(frac.padEnd(6, '0'));
  return money(neg ? -micros : micros, currency);
}

function assertSame(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new Error(`Currency mismatch: ${a.currency} vs ${b.currency}. TZS and USD are never added together.`);
  }
}

export function add(a: Money, b: Money): Money {
  assertSame(a, b);
  return money(a.micros + b.micros, a.currency);
}

export function sub(a: Money, b: Money): Money {
  assertSame(a, b);
  return money(a.micros - b.micros, a.currency);
}

export function multiply(a: Money, factor: number | bigint): Money {
  const f = BigInt(factor);
  return money(a.micros * f, a.currency);
}

export function sum(items: Money[], currency: Currency): Money {
  return items.reduce((acc, m) => add(acc, m), money(0n, currency));
}

export function isNegative(m: Money): boolean {
  return m.micros < 0n;
}

/** Decimal places used for display. TZS balances 0, USD balances 2; per-SMS rates use more. */
export function displayDecimals(currency: Currency, kind: 'balance' | 'rate' = 'balance'): number {
  if (kind === 'rate') return currency === 'TZS' ? 2 : 4;
  return currency === 'TZS' ? 0 : 2;
}

/** Round half-up to `decimals` places and return a plain decimal string. */
export function toDecimalString(m: Money, decimals: number): string {
  const neg = m.micros < 0n;
  let abs = neg ? -m.micros : m.micros;
  const scale = 10n ** BigInt(6 - decimals);
  abs = (abs + scale / 2n) / scale;
  const unit = 10n ** BigInt(decimals);
  const whole = abs / unit;
  const frac = abs % unit;
  const out = decimals > 0 ? `${whole}.${frac.toString().padStart(decimals, '0')}` : `${whole}`;
  return neg && abs !== 0n ? `-${out}` : out;
}

export function formatMoney(m: Money, kind: 'balance' | 'rate' = 'balance', locale = 'en'): string {
  const decimals = displayDecimals(m.currency, kind);
  const [whole, frac] = toDecimalString(m, decimals).split('.');
  const neg = whole!.startsWith('-');
  const grouped = BigInt(whole!.replace('-', '')).toLocaleString(locale === 'sw' ? 'en' : locale);
  return `${m.currency} ${neg ? '-' : ''}${grouped}${frac ? `.${frac}` : ''}`;
}
