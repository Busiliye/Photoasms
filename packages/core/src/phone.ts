/** Tanzania phone normalisation and network detection. */
export type NetworkCode = 'VODACOM' | 'AIRTEL' | 'YAS' | 'HALOTEL' | 'TTCL';
export const NETWORKS: readonly NetworkCode[] = ['VODACOM', 'AIRTEL', 'YAS', 'HALOTEL', 'TTCL'] as const;

export interface PrefixRule {
  /** E.164 digits without '+', e.g. "25574" */
  prefix: string;
  network: NetworkCode;
  verified: boolean;
}

/**
 * Default Tanzania mobile prefixes. These are seed values only and are marked unverified:
 * prefixes and number portability change, so an admin must verify them before production.
 */
export const DEFAULT_TZ_PREFIXES: readonly PrefixRule[] = [
  { prefix: '25574', network: 'VODACOM', verified: false },
  { prefix: '25575', network: 'VODACOM', verified: false },
  { prefix: '25576', network: 'VODACOM', verified: false },
  { prefix: '25568', network: 'AIRTEL', verified: false },
  { prefix: '25569', network: 'AIRTEL', verified: false },
  { prefix: '25578', network: 'AIRTEL', verified: false },
  { prefix: '25565', network: 'YAS', verified: false },
  { prefix: '25567', network: 'YAS', verified: false },
  { prefix: '25571', network: 'YAS', verified: false },
  { prefix: '25577', network: 'YAS', verified: false },
  { prefix: '25561', network: 'HALOTEL', verified: false },
  { prefix: '25562', network: 'HALOTEL', verified: false },
  { prefix: '25573', network: 'TTCL', verified: false },
];

export type NormalizeResult =
  | { ok: true; e164: string; digits: string }
  | { ok: false; input: string; reason: 'empty' | 'invalid_characters' | 'wrong_length' | 'not_tanzania' | 'not_mobile' };

/**
 * Accepts 07..., 06..., 7..., 6..., 255..., +255..., 00255..., with spaces, dashes, dots or brackets.
 * Returns E.164 (+2557XXXXXXXX). Tanzanian mobile numbers are 255 + 9 digits starting with 6 or 7.
 */
export function normalizeTzPhone(raw: string): NormalizeResult {
  const input = String(raw ?? '');
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, input, reason: 'empty' };
  const cleaned = trimmed.replace(/[\s\-().]/g, '');
  if (!/^\+?\d+$/.test(cleaned)) return { ok: false, input, reason: 'invalid_characters' };
  let d = cleaned.replace(/^\+/, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('255')) {
    d = d.slice(3);
    if (d.startsWith('0')) d = d.slice(1); // +255 07... typo
  } else if (d.startsWith('0')) {
    d = d.slice(1);
  } else if (d.length > 9) {
    return { ok: false, input, reason: 'not_tanzania' };
  }
  if (d.length !== 9) return { ok: false, input, reason: 'wrong_length' };
  if (!/^[67]/.test(d)) return { ok: false, input, reason: 'not_mobile' };
  return { ok: true, e164: `+255${d}`, digits: `255${d}` };
}

/** Longest-prefix match against the (admin-editable) prefix table. */
export function detectNetwork(e164: string, rules: readonly PrefixRule[] = DEFAULT_TZ_PREFIXES): NetworkCode | null {
  const digits = e164.replace(/^\+/, '');
  let best: PrefixRule | null = null;
  for (const r of rules) {
    if (digits.startsWith(r.prefix) && (!best || r.prefix.length > best.prefix.length)) best = r;
  }
  return best?.network ?? null;
}

export interface ParsedList {
  valid: { e164: string; network: NetworkCode | null; line: number }[];
  invalid: { input: string; reason: string; line: number }[];
  duplicates: { e164: string; line: number }[];
}

/** Parse a pasted list (newline, comma or semicolon separated), de-duplicating. */
export function parseNumberList(text: string, rules: readonly PrefixRule[] = DEFAULT_TZ_PREFIXES): ParsedList {
  const parts = text.split(/[\n,;]+/);
  const seen = new Set<string>();
  const out: ParsedList = { valid: [], invalid: [], duplicates: [] };
  parts.forEach((p, i) => {
    if (!p.trim()) return;
    const r = normalizeTzPhone(p);
    if (!r.ok) {
      out.invalid.push({ input: p.trim(), reason: r.reason, line: i + 1 });
    } else if (seen.has(r.e164)) {
      out.duplicates.push({ e164: r.e164, line: i + 1 });
    } else {
      seen.add(r.e164);
      out.valid.push({ e164: r.e164, network: detectNetwork(r.e164, rules), line: i + 1 });
    }
  });
  return out;
}
