/** Opt-out keyword matching for inbound replies (STOP / SIMAMA / ACHA / UNSUBSCRIBE by default). */
export const DEFAULT_OPTOUT_KEYWORDS = ['STOP', 'SIMAMA', 'ACHA', 'UNSUBSCRIBE'] as const;

export function matchOptOutKeyword(body: string, keywords: readonly string[] = DEFAULT_OPTOUT_KEYWORDS): string | null {
  const normalized = body.normalize('NFKC').trim().replace(/[\s.!]+$/g, '').replace(/\s+/g, ' ').toUpperCase();
  const first = normalized.split(' ')[0] ?? '';
  for (const k of keywords) {
    const kk = k.toUpperCase();
    if (normalized === kk || first === kk) return kk;
  }
  return null;
}

export const OPTOUT_LINES = {
  en: { reply: (n: string) => `Reply STOP to ${n} to opt out`, link: (u: string) => `Opt out: ${u}` },
  sw: { reply: (n: string) => `Jibu SIMAMA kwa ${n} kujiondoa`, link: (u: string) => `Jiondoe: ${u}` },
} as const;

/** Builds the opt-out line. Uses "reply" only when an inbound number exists; otherwise a link. */
export function optOutLine(locale: 'en' | 'sw', opts: { inboundNumber?: string | null; linkUrl: string }): string {
  const l = OPTOUT_LINES[locale];
  return opts.inboundNumber ? l.reply(opts.inboundNumber) : l.link(opts.linkUrl);
}
