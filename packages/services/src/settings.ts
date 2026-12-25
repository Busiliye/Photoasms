import type { Ctx } from './context';
import { audit, type Actor } from './audit';
import { invalid } from './errors';

/** Platform settings with safe defaults (admin-editable, every change audited). */
export const SETTING_DEFAULTS = {
  brandName: 'PHOTOASMS',
  defaultSenderId: 'PHOTOASMS',
  vatRateBp: 1800, // 18.00% — confirm with your accountant
  refundPolicy: { refundRejected: true, refundProviderFault: true, refundSubscriberFault: false },
  confirmThreshold: { TZS: '100000', USD: '50' },
  quietHours: { enabled: true, start: '20:00', end: '08:00' },
  maxSegments: 6,
  dlrExpiryHours: 72,
  sendMaxAttempts: 5,
  inboundNumber: null as string | null,
  optOutKeywords: ['STOP', 'SIMAMA', 'ACHA', 'UNSUBSCRIBE'],
  genericSenderWords: ['INFO', 'SMS', 'ALERT', 'ALERTS', 'NOTICE', 'TEST', 'BULK', 'PROMO', 'BANK', 'MPESA', 'M-PESA'],
  reviewFirstCampaigns: 2,
  newAccountDailyLimit: 2000,
  newAccountDays: 14,
  testCredit: { TZS: '500', USD: '0.20' },
  dataRetentionDays: 365,
  lowBalanceDefault: { TZS: '5000', USD: '2' },
  company: {
    legalName: 'PHOTOASMS (company name to confirm)',
    address: 'Dar es Salaam, Tanzania',
    tin: 'TIN to confirm',
    vrn: 'VRN to confirm',
    email: 'billing@photoasms.example',
    phone: '+255 000 000 000',
  },
  providerBalanceAlert: { TZS: '50000', USD: '20' },
  sendRatePerSecond: 50,
  duplicateWindowHours: 24,
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;
type Widen<T> = T extends string ? string : T extends number ? number : T extends boolean ? boolean : T extends readonly (infer U)[] ? Widen<U>[] : T extends object ? { -readonly [K in keyof T]: Widen<T[K]> } : T;
export type SettingValue<K extends SettingKey> = Widen<(typeof SETTING_DEFAULTS)[K]>;

export async function getSetting<K extends SettingKey>(ctx: Ctx, key: K): Promise<SettingValue<K>> {
  const row = await ctx.db.setting.findUnique({ where: { key } });
  return (row?.value ?? SETTING_DEFAULTS[key]) as SettingValue<K>;
}

export async function getAllSettings(ctx: Ctx): Promise<Record<SettingKey, unknown>> {
  const rows = await ctx.db.setting.findMany();
  const out: Record<string, unknown> = { ...SETTING_DEFAULTS };
  for (const r of rows) out[r.key] = r.value;
  return out as Record<SettingKey, unknown>;
}

export async function setSetting<K extends SettingKey>(ctx: Ctx, actor: Actor, key: K, value: SettingValue<K>): Promise<void> {
  if (!(key in SETTING_DEFAULTS)) throw invalid(`Unknown setting ${String(key)}`);
  const before = await getSetting(ctx, key);
  await ctx.db.setting.upsert({ where: { key }, create: { key, value: value as never }, update: { value: value as never } });
  await audit(ctx, actor, 'settings.update', 'Setting', key, before, value);
}
