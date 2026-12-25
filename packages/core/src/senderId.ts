export const DEFAULT_GENERIC_SENDER_WORDS = ['INFO', 'SMS', 'ALERT', 'ALERTS', 'NOTICE', 'TEST', 'BULK', 'PROMO', 'BANK', 'MPESA', 'M-PESA'];

export type SenderIdCheck = { ok: true; name: string } | { ok: false; reason: 'length' | 'characters' | 'generic' | 'numeric_only' };

export function validateSenderId(raw: string, genericWords: readonly string[] = DEFAULT_GENERIC_SENDER_WORDS): SenderIdCheck {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (name.length < 3 || name.length > 11) return { ok: false, reason: 'length' };
  if (!/^[A-Za-z0-9 ]+$/.test(name)) return { ok: false, reason: 'characters' };
  if (/^[0-9 ]+$/.test(name)) return { ok: false, reason: 'numeric_only' };
  if (genericWords.map((w) => w.toUpperCase()).includes(name.toUpperCase())) return { ok: false, reason: 'generic' };
  return { ok: true, name };
}
