/** EAT (Africa/Dar_es_Salaam) is UTC+3 with no daylight saving. */
export const EAT_OFFSET_MINUTES = 180;

export function toEat(date: Date): Date {
  return new Date(date.getTime() + EAT_OFFSET_MINUTES * 60_000);
}

/** Minutes since midnight in EAT. */
export function eatMinutesOfDay(date: Date): number {
  const d = toEat(date);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export interface QuietHours {
  /** "HH:MM" in EAT, e.g. "20:00" */
  start: string;
  end: string;
}

function hm(s: string): number {
  const [h, m] = s.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function isInQuietHours(date: Date, q: QuietHours): boolean {
  const now = eatMinutesOfDay(date);
  const s = hm(q.start);
  const e = hm(q.end);
  return s <= e ? now >= s && now < e : now >= s || now < e;
}

/** Next moment (UTC Date) when quiet hours end. Returns `date` itself if not in quiet hours. */
export function nextAllowedSendTime(date: Date, q: QuietHours): Date {
  if (!isInQuietHours(date, q)) return date;
  const now = eatMinutesOfDay(date);
  const e = hm(q.end);
  let delta = e - now;
  if (delta <= 0) delta += 24 * 60;
  const out = new Date(date.getTime() + delta * 60_000);
  out.setUTCSeconds(0, 0);
  return out;
}

export interface RepeatRule {
  frequency: 'daily' | 'weekly' | 'monthly';
  /** 1 = Monday … 7 = Sunday (weekly) */
  weekday?: number | null;
  /** 1–31 (monthly); short months use their last day */
  dayOfMonth?: number | null;
  /** "HH:MM" in EAT */
  sendTime: string;
}

/** First moment after `after` that matches the rule (EAT wall clock, returned as a UTC Date). */
export function nextOccurrence(rule: RepeatRule, after: Date): Date {
  const start = toEat(after);
  const y = start.getUTCFullYear();
  const m = start.getUTCMonth();
  const at = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm, dd) + (hm(rule.sendTime) - EAT_OFFSET_MINUTES) * 60_000);
  if (rule.frequency === 'monthly') {
    for (let i = 0; i < 3; i++) {
      const last = new Date(Date.UTC(y, m + i + 1, 0)).getUTCDate();
      const d = at(y, m + i, Math.min(rule.dayOfMonth ?? 1, last));
      if (d > after) return d;
    }
  }
  for (let i = 0; i < 9; i++) {
    const d = at(y, m, start.getUTCDate() + i);
    const weekday = toEat(d).getUTCDay() || 7;
    if (d > after && (rule.frequency !== 'weekly' || weekday === (rule.weekday ?? 1))) return d;
  }
  throw new Error('No next occurrence');
}
