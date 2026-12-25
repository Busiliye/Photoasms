/**
 * SMS segment calculator (GSM 03.38 7-bit default alphabet vs UCS-2).
 * - GSM-7: 160 chars in one segment, 153 per segment when concatenated.
 *   Extension characters (e.g. € [ ] { } ^ ~ \ |) cost 2 septets.
 * - UCS-2: 70 UTF-16 code units in one segment, 67 when concatenated.
 *   Emojis outside the BMP take 2 code units.
 */
const GSM_BASIC =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\u001bÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?' +
  '¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM_EXTENSION = '\f^{}\\[~]|€';

const basicSet = new Set(Array.from(GSM_BASIC));
const extSet = new Set(Array.from(GSM_EXTENSION));

export type Encoding = 'GSM7' | 'UCS2';

export interface SegmentInfo {
  encoding: Encoding;
  /** Characters as the user sees them (code points). */
  characters: number;
  /** Units counted against the limit: septets for GSM-7, UTF-16 code units for UCS-2. */
  units: number;
  segments: number;
  perSegment: number;
  remainingInSegment: number;
  /** Distinct characters that force UCS-2 (empty for GSM-7). */
  nonGsmChars: string[];
}

export function isGsmChar(ch: string): boolean {
  return basicSet.has(ch) || extSet.has(ch);
}

export function calculateSegments(text: string): SegmentInfo {
  const chars = Array.from(text);
  const nonGsm = [...new Set(chars.filter((c) => !isGsmChar(c)))];
  if (nonGsm.length === 0) {
    const units = chars.reduce((n, c) => n + (extSet.has(c) ? 2 : 1), 0);
    if (units <= 160) {
      return { encoding: 'GSM7', characters: chars.length, units, segments: units === 0 ? 0 : 1, perSegment: 160, remainingInSegment: 160 - units, nonGsmChars: [] };
    }
    // Concatenated: an escape pair must not be split across segments.
    let segments = 1;
    let used = 0;
    for (const c of chars) {
      const cost = extSet.has(c) ? 2 : 1;
      if (used + cost > 153) {
        segments++;
        used = 0;
      }
      used += cost;
    }
    return { encoding: 'GSM7', characters: chars.length, units, segments, perSegment: 153, remainingInSegment: 153 - used, nonGsmChars: [] };
  }
  const units = text.length; // UTF-16 code units
  if (units <= 70) {
    return { encoding: 'UCS2', characters: chars.length, units, segments: 1, perSegment: 70, remainingInSegment: 70 - units, nonGsmChars: nonGsm };
  }
  // Concatenated: surrogate pairs must not be split.
  let segments = 1;
  let used = 0;
  for (const c of chars) {
    const cost = c.length;
    if (used + cost > 67) {
      segments++;
      used = 0;
    }
    used += cost;
  }
  return { encoding: 'UCS2', characters: chars.length, units, segments, perSegment: 67, remainingInSegment: 67 - used, nonGsmChars: nonGsm };
}

/** Common "smart" characters that silently force UCS-2, with GSM-safe replacements. */
export const GSM_REPLACEMENTS: Record<string, string> = {
  '\u2018': "'", '\u2019': "'", '\u201C': '"', '\u201D': '"', '\u2013': '-', '\u2014': '-',
  '\u2026': '...', '\u00A0': ' ', '\u2022': '-',
};

export function toGsmSafe(text: string): string {
  return Array.from(text).map((c) => GSM_REPLACEMENTS[c] ?? c).join('');
}
