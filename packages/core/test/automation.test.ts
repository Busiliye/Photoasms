import { describe, expect, it } from 'vitest';
import { birthdaysOn, calculateSegments, formatBirthday, hasUnfilledBlanks, listMergeFields, nextOccurrence, parseBirthday, TEMPLATE_LIBRARY, TEMPLATE_SECTORS } from '../src';

const at = (s: string) => new Date(`${s}+03:00`); // EAT wall clock

describe('nextOccurrence (EAT)', () => {
  it('daily: later today, otherwise tomorrow, and never the same moment again', () => {
    const r = { frequency: 'daily' as const, sendTime: '09:00' };
    expect(nextOccurrence(r, at('2027-01-01T08:59:00'))).toEqual(at('2027-01-01T09:00:00'));
    expect(nextOccurrence(r, at('2027-01-01T09:00:00'))).toEqual(at('2027-01-02T09:00:00'));
    expect(nextOccurrence({ ...r, sendTime: '01:30' }, at('2026-12-31T23:00:00'))).toEqual(at('2027-01-01T01:30:00'));
  });
  it('weekly: picks the weekday in Tanzania time', () => {
    const monday = { frequency: 'weekly' as const, weekday: 1, sendTime: '01:00' }; // 01:00 EAT Monday is still Sunday in UTC
    expect(nextOccurrence(monday, at('2027-01-01T12:00:00'))).toEqual(at('2027-01-04T01:00:00'));
    expect(nextOccurrence(monday, at('2027-01-04T01:00:00'))).toEqual(at('2027-01-11T01:00:00'));
    expect(nextOccurrence({ ...monday, weekday: 7 }, at('2027-01-01T12:00:00'))).toEqual(at('2027-01-03T01:00:00'));
  });
  it('monthly: the 31st becomes the last day of short months, then returns to the 31st', () => {
    const r = { frequency: 'monthly' as const, dayOfMonth: 31, sendTime: '10:00' };
    expect(nextOccurrence(r, at('2027-01-31T10:00:00'))).toEqual(at('2027-02-28T10:00:00'));
    expect(nextOccurrence(r, at('2027-02-28T10:00:00'))).toEqual(at('2027-03-31T10:00:00'));
    expect(nextOccurrence({ ...r, dayOfMonth: 5 }, at('2027-12-20T10:00:00'))).toEqual(at('2028-01-05T10:00:00'));
  });
});

describe('birthdays', () => {
  it('reads day-first and ISO dates and refuses to guess', () => {
    for (const s of ['25/12', '25-12-1990', '25.12.90', '1990-12-25', '1990-12-25T00:00:00.000Z', ' 25 / 12 ']) expect(parseBirthday(s)).toEqual({ month: 12, day: 25 });
    for (const s of ['12/25', '31/02', '0/5', 'Dec 25', '', '25/12/199']) expect(parseBirthday(s)).toBeNull();
    expect(parseBirthday('29/02/2000')).toEqual({ month: 2, day: 29 });
    expect(formatBirthday({ birthMonth: 3, birthDay: 7 })).toBe('07/03');
  });
  it('greets 29 February on the 28th only in normal years', () => {
    expect(birthdaysOn({ year: 2027, month: 2, day: 28 })).toContainEqual({ month: 2, day: 29 });
    expect(birthdaysOn({ year: 2028, month: 2, day: 28 })).toEqual([{ month: 2, day: 28 }]);
  });
});

describe('ready-made templates', () => {
  it('have unique ids, both languages, plain SMS letters, one segment, and matching blanks', () => {
    expect(new Set(TEMPLATE_LIBRARY.map((t) => t.id)).size).toBe(TEMPLATE_LIBRARY.length);
    for (const t of TEMPLATE_LIBRARY) {
      for (const body of [t.body.en, t.body.sw]) {
        expect(calculateSegments(body), t.id).toMatchObject({ encoding: 'GSM7', segments: 1 });
        expect(hasUnfilledBlanks(body), t.id).toBe(true);
      }
      const blanks = (s: string) => s.match(/\[[^\]]+\]/g)?.length;
      expect(blanks(t.body.en), t.id).toBe(blanks(t.body.sw));
      expect(listMergeFields(t.body.en)).toEqual(['first_name']);
      expect(listMergeFields(t.body.sw)).toEqual(['jina']);
    }
    for (const s of Object.keys(TEMPLATE_SECTORS)) expect(TEMPLATE_LIBRARY.some((t) => t.sector === s)).toBe(true);
  });
  it('does not mistake ordinary brackets for blanks', () => {
    for (const s of ['Order [12] ready', 'See [a]', 'OK']) expect(hasUnfilledBlanks(s)).toBe(false);
  });
});
