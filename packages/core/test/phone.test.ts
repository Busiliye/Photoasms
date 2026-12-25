import { describe, it, expect } from 'vitest';
import { normalizeTzPhone, detectNetwork, parseNumberList } from '../src/phone';

describe('normalizeTzPhone', () => {
  const ok = ['0754123456', '754123456', '255754123456', '+255754123456', '00255754123456', '+255 754 123 456', '0754-123-456', '(0754) 123.456', '+2550754123456'];
  it.each(ok)('accepts %s', (n) => {
    const r = normalizeTzPhone(n);
    expect(r.ok && r.e164).toBe('+255754123456');
  });
  it('accepts 06 numbers', () => {
    const r = normalizeTzPhone('0688000111');
    expect(r.ok && r.e164).toBe('+255688000111');
  });
  it.each([
    ['', 'empty'],
    ['07541234', 'wrong_length'],
    ['07541234567', 'wrong_length'],
    ['0754abc456', 'invalid_characters'],
    ['254712345678', 'not_tanzania'],
    ['0222123456', 'not_mobile'],
  ])('rejects %s as %s', (n, reason) => {
    const r = normalizeTzPhone(n);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe(reason);
  });
});

describe('detectNetwork', () => {
  it.each([
    ['+255754000000', 'VODACOM'],
    ['+255688000000', 'AIRTEL'],
    ['+255715000000', 'YAS'],
    ['+255622000000', 'HALOTEL'],
    ['+255732000000', 'TTCL'],
  ])('%s → %s', (n, net) => expect(detectNetwork(n)).toBe(net));
  it('uses longest prefix', () => {
    expect(detectNetwork('+255754999999', [
      { prefix: '25575', network: 'VODACOM', verified: true },
      { prefix: '2557549', network: 'AIRTEL', verified: true },
    ])).toBe('AIRTEL');
  });
  it('returns null for unknown prefix', () => expect(detectNetwork('+255799000000')).toBeNull());
});

describe('parseNumberList', () => {
  it('splits, validates and de-duplicates', () => {
    const r = parseNumberList('0754123456, +255754123456\n0688111222;bad;0715000111');
    expect(r.valid.map((v) => v.e164)).toEqual(['+255754123456', '+255688111222', '+255715000111']);
    expect(r.duplicates).toHaveLength(1);
    expect(r.invalid).toHaveLength(1);
    expect(r.valid[1]!.network).toBe('AIRTEL');
  });
});
