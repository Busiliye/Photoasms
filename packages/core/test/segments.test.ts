import { describe, it, expect } from 'vitest';
import { calculateSegments, toGsmSafe } from '../src/segments';

describe('calculateSegments', () => {
  it('empty text has 0 segments', () => expect(calculateSegments('').segments).toBe(0));
  it('160 GSM chars = 1 segment', () => {
    const r = calculateSegments('a'.repeat(160));
    expect(r).toMatchObject({ encoding: 'GSM7', segments: 1, units: 160 });
  });
  it('161 GSM chars = 2 segments', () => expect(calculateSegments('a'.repeat(161)).segments).toBe(2));
  it('306 GSM chars = 2 segments, 307 = 3', () => {
    expect(calculateSegments('a'.repeat(306)).segments).toBe(2);
    expect(calculateSegments('a'.repeat(307)).segments).toBe(3);
  });
  it('extension chars count double', () => {
    const r = calculateSegments('€'.repeat(80));
    expect(r).toMatchObject({ encoding: 'GSM7', units: 160, segments: 1 });
    expect(calculateSegments('€'.repeat(81)).segments).toBe(2);
  });
  it('does not split an escape pair across segments', () => {
    // 152 'a' + '€' (2) = 154 > 153 → the euro moves to segment 2
    const r = calculateSegments('a'.repeat(152) + '€' + 'a'.repeat(10));
    expect(r.segments).toBe(2);
  });
  it('Kiswahili text stays GSM-7', () => {
    const r = calculateSegments('Habari {jina}, karibu PHOTOASMS! Asante kwa kuchagua huduma yetu.');
    expect(r.encoding).toBe('GSM7');
  });
  it('emoji forces UCS-2 and counts 2 code units', () => {
    const r = calculateSegments('Hello 😀');
    expect(r.encoding).toBe('UCS2');
    expect(r.units).toBe(8);
    expect(r.nonGsmChars).toEqual(['😀']);
  });
  it('70 UCS-2 units = 1, 71 = 2, 134 = 2, 135 = 3', () => {
    expect(calculateSegments('ж'.repeat(70)).segments).toBe(1);
    expect(calculateSegments('ж'.repeat(71)).segments).toBe(2);
    expect(calculateSegments('ж'.repeat(134)).segments).toBe(2);
    expect(calculateSegments('ж'.repeat(135)).segments).toBe(3);
  });
  it('flags smart quotes as UCS-2 triggers and toGsmSafe fixes them', () => {
    const t = 'It\u2019s ready \u2013 karibu';
    expect(calculateSegments(t).nonGsmChars).toEqual(['\u2019', '\u2013']);
    expect(calculateSegments(toGsmSafe(t)).encoding).toBe('GSM7');
  });
});
