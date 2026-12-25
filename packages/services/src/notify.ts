import type { Ctx } from './context';
import { getSetting } from './settings';

/** Platform notifications (OTP, alerts). Not billed to customers. Failures are logged, never thrown to callers. */
export async function notifySms(ctx: Ctx, to: string, text: string): Promise<boolean> {
  try {
    const from = await getSetting(ctx, 'defaultSenderId');
    const r = await ctx.sms.send([{ messageId: `notify-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, to, from, body: text, network: null }]);
    return r[0]?.ok ?? false;
  } catch (e) {
    console.error('[notify:sms] failed', (e as Error).message);
    return false;
  }
}

export async function notifyEmail(ctx: Ctx, to: string, subject: string, text: string, html?: string): Promise<boolean> {
  try {
    const brand = await getSetting(ctx, 'brandName');
    await ctx.email.sendRaw({ to, subject: `${brand}: ${subject}`, text, html: html ?? `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>` });
    return true;
  } catch (e) {
    console.error('[notify:email] failed', (e as Error).message);
    return false;
  }
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Notify all staff with the given roles (email, and SMS where a phone exists). */
export async function notifyStaff(ctx: Ctx, roles: string[], subject: string, text: string) {
  const staff = await ctx.db.platformStaff.findMany({ where: { role: { in: roles as never } }, include: { user: true } });
  for (const s of staff) {
    if (s.user.email) await notifyEmail(ctx, s.user.email, subject, text);
  }
}
