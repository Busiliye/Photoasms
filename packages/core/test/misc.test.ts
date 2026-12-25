import { describe, it, expect } from 'vitest';
import { renderTemplate, listMergeFields } from '../src/template';
import { matchOptOutKeyword, optOutLine } from '../src/optout';
import { validateSenderId } from '../src/senderId';
import { isInQuietHours, nextAllowedSendTime } from '../src/time';
import { assertBalanced, buildEntries, balances } from '../src/ledger';

describe('template', () => {
  it('renders fields and Kiswahili alias {jina}', () => {
    expect(renderTemplate('Habari {jina}, salio {balance}', { first_name: 'Asha', balance: '5,000' })).toBe('Habari Asha, salio 5,000');
    expect(renderTemplate('Hi {unknown}!', {})).toBe('Hi !');
    expect(listMergeFields('{a} {b} {a}')).toEqual(['a', 'b']);
  });
});

describe('opt-out', () => {
  it.each(['STOP', 'stop', ' Simama ', 'SIMAMA.', 'acha tafadhali', 'Unsubscribe!'])('matches %s', (b) => expect(matchOptOutKeyword(b)).not.toBeNull());
  it.each(['stopper', 'hello', 'please stop'])('ignores %s', (b) => expect(matchOptOutKeyword(b)).toBeNull());
  it('uses reply wording only with an inbound number', () => {
    expect(optOutLine('sw', { inboundNumber: '15000', linkUrl: 'https://x/o/a' })).toContain('SIMAMA');
    expect(optOutLine('en', { inboundNumber: null, linkUrl: 'https://x/o/a' })).toBe('Opt out: https://x/o/a');
  });
});

describe('sender ID', () => {
  it('validates names', () => {
    expect(validateSenderId('PHOTOASMS')).toEqual({ ok: true, name: 'PHOTOASMS' });
    expect(validateSenderId('AB')).toMatchObject({ reason: 'length' });
    expect(validateSenderId('TOOLONGNAME12')).toMatchObject({ reason: 'length' });
    expect(validateSenderId('Shule-ya')).toMatchObject({ reason: 'characters' });
    expect(validateSenderId('info')).toMatchObject({ reason: 'generic' });
    expect(validateSenderId('12345')).toMatchObject({ reason: 'numeric_only' });
  });
});

describe('quiet hours (EAT)', () => {
  const q = { start: '20:00', end: '08:00' };
  it('detects night time in EAT', () => {
    expect(isInQuietHours(new Date('2026-01-01T18:30:00Z'), q)).toBe(true); // 21:30 EAT
    expect(isInQuietHours(new Date('2026-01-01T06:00:00Z'), q)).toBe(false); // 09:00 EAT
    expect(isInQuietHours(new Date('2026-01-01T04:59:00Z'), q)).toBe(true); // 07:59 EAT
  });
  it('computes next allowed time = 08:00 EAT', () => {
    expect(nextAllowedSendTime(new Date('2026-01-01T18:30:00Z'), q).toISOString()).toBe('2026-01-02T05:00:00.000Z');
  });
});

describe('ledger', () => {
  it('builds balanced transactions', () => {
    for (const k of ['topup', 'hold', 'capture', 'release', 'refund_topup', 'adjustment', 'test_credit'] as const) {
      expect(() => assertBalanced(buildEntries(k, 100n, 'TZS'))).not.toThrow();
    }
  });
  it('rejects unbalanced or mixed-currency transactions', () => {
    expect(() => assertBalanced([{ account: 'customer_available', amountMicros: 1n, currency: 'TZS' }, { account: 'payment_clearing', amountMicros: -2n, currency: 'TZS' }])).toThrow(/Unbalanced/);
    expect(() => assertBalanced([{ account: 'customer_available', amountMicros: 1n, currency: 'TZS' }, { account: 'payment_clearing', amountMicros: -1n, currency: 'USD' }])).toThrow(/one currency/);
  });
  it('derives available and held balances', () => {
    const e = [...buildEntries('topup', 1000n, 'TZS'), ...buildEntries('hold', 300n, 'TZS'), ...buildEntries('capture', 200n, 'TZS'), ...buildEntries('release', 100n, 'TZS')];
    expect(balances(e)).toEqual({ available: 800n, held: 0n });
  });
});
