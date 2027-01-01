/** A birthday is a day and a month. The year is never kept, because nobody's age is needed to send a greeting. */
export interface Birthday {
  month: number;
  day: number;
}

const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function isValidBirthday(b: Birthday): boolean {
  return Number.isInteger(b.month) && Number.isInteger(b.day) && b.month >= 1 && b.month <= 12 && b.day >= 1 && b.day <= DAYS[b.month - 1]!;
}

/**
 * Reads day-first dates as written in Tanzania (25/12, 25-12-1990, 25.12.90) and ISO dates (1990-12-25, as Excel
 * date cells arrive). Anything else, including month-first dates such as 12/25, is refused rather than guessed.
 */
export function parseBirthday(text: string): Birthday | null {
  const s = text.trim();
  const iso = s.match(/^\d{4}-(\d{1,2})-(\d{1,2})(?:T.*)?$/);
  const dmy = s.match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(?:\d{4}|\d{2}))?$/);
  const b = iso ? { month: Number(iso[1]), day: Number(iso[2]) } : dmy ? { month: Number(dmy[2]), day: Number(dmy[1]) } : null;
  return b && isValidBirthday(b) ? b : null;
}

/** "25/12", or an empty string when there is no birthday. */
export function formatBirthday(c: { birthMonth: number | null; birthDay: number | null }): string {
  return c.birthMonth && c.birthDay ? `${String(c.birthDay).padStart(2, '0')}/${String(c.birthMonth).padStart(2, '0')}` : '';
}

/** Birthdays to greet on a given day: on 28 February of a normal year, people born on 29 February are included. */
export function birthdaysOn(d: { year: number; month: number; day: number }): Birthday[] {
  const leap = (d.year % 4 === 0 && d.year % 100 !== 0) || d.year % 400 === 0;
  const out = [{ month: d.month, day: d.day }];
  if (d.month === 2 && d.day === 28 && !leap) out.push({ month: 2, day: 29 });
  return out;
}
