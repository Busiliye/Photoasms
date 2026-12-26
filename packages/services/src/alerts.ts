import { formatMoney, money, parseUnits } from '@photoasms/core';
import { now, type Ctx } from './context';
import { walletBalances } from './ledger';
import { notifySms, notifyStaff } from './notify';
import { getSetting } from './settings';
import { sendBrandedEmail } from './emails';

const ALERT_COOLDOWN_HOURS = 12;

/** Low-balance alert by SMS and email (respects notification preferences, at most every 12 hours). */
export async function checkLowBalance(ctx: Ctx, accountId: string) {
  const account = await ctx.db.account.findUnique({ where: { id: accountId }, include: { wallet: true, memberships: { where: { role: 'owner' }, include: { user: true } } } });
  if (!account?.wallet || account.lowBalanceMicros <= 0n) return false;
  const bal = await walletBalances(ctx.db, account.wallet.id);
  if (bal.available >= account.lowBalanceMicros) return false;
  if (account.lastLowBalanceAlertAt && now(ctx).getTime() - account.lastLowBalanceAlertAt.getTime() < ALERT_COOLDOWN_HOURS * 3600_000) return false;
  const prefs = (account.notifyPrefs ?? {}) as { lowBalanceSms?: boolean; lowBalanceEmail?: boolean };
  const owner = account.memberships[0]?.user;
  const amount = formatMoney(money(bal.available, account.walletCurrency));
  const sw = account.locale === 'sw';
  const text = sw ? `Salio lako la ${account.name} limebaki ${amount}. Ongeza salio ili ujumbe wako usisimame.` : `Your ${account.name} balance is ${amount}. Top up so your messages keep sending.`;
  if (owner?.phoneE164 && owner.phoneVerifiedAt && prefs.lowBalanceSms !== false) await notifySms(ctx, owner.phoneE164, text);
  if (owner?.email && prefs.lowBalanceEmail !== false) await sendBrandedEmail(ctx, owner.email, 'low_balance', account.locale, { account: account.name, amount });
  await ctx.db.account.update({ where: { id: accountId }, data: { lastLowBalanceAlertAt: now(ctx) } });
  return true;
}

/** Worker job: checks every active upstream provider's balance and alerts staff below the threshold. */
export async function checkProviderBalances(ctx: Ctx) {
  const threshold = await getSetting(ctx, 'providerBalanceAlert');
  const bal = await ctx.sms.getBalance().catch(() => null);
  const provider = await ctx.db.provider.upsert({ where: { code: ctx.sms.code }, create: { code: ctx.sms.code, name: ctx.sms.code, adapter: ctx.sms.code }, update: {} });
  if (!bal) {
    await ctx.db.provider.update({ where: { id: provider.id }, data: { healthy: false, lastCheckedAt: now(ctx) } });
    await notifyStaff(ctx, ['super_admin'], 'SMS provider unreachable', `Could not read the ${ctx.sms.code} balance.`);
    return { healthy: false };
  }
  await ctx.db.provider.update({ where: { id: provider.id }, data: { healthy: true, lastBalanceMicros: bal.amountMicros, lastBalanceCurrency: bal.currency, lastCheckedAt: now(ctx) } });
  const cur = bal.currency === 'USD' ? 'USD' : 'TZS';
  const limit = provider.balanceAlertMicros > 0n ? provider.balanceAlertMicros : parseUnits(threshold[cur], cur).micros;
  const low = bal.amountMicros < limit;
  if (low) await notifyStaff(ctx, ['super_admin', 'finance'], 'SMS provider balance is low', `${ctx.sms.code} balance is ${bal.currency} ${(Number(bal.amountMicros) / 1e6).toFixed(2)}. Top it up to avoid failed sends.`);
  return { healthy: true, low, balanceMicros: bal.amountMicros, currency: bal.currency };
}
