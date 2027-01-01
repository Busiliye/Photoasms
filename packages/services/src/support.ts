import { formatBirthday } from '@photoasms/core';
import { now, type Ctx } from './context';
import { requireRole, requireStaff, tenant, type Principal } from './access';
import { invalid, notFound } from './errors';
import { notifyEmail, notifyStaff } from './notify';
import { audit } from './audit';
import { getSetting } from './settings';
import { toCsv } from './sheets';

export async function createTicket(ctx: Ctx, p: Principal | null, input: { name: string; contact: string; subject: string; body: string }) {
  if (!input.name.trim() || !input.contact.trim() || !input.subject.trim() || input.body.trim().length < 5) throw invalid('Please fill in all fields');
  const t = await ctx.db.supportTicket.create({ data: { accountId: p?.accountId ?? null, name: input.name.trim().slice(0, 120), contact: input.contact.trim().slice(0, 120), subject: input.subject.trim().slice(0, 200), body: input.body.trim().slice(0, 5000) } });
  await notifyStaff(ctx, ['support'], `New support ticket: ${t.subject}`, `From ${t.name} (${t.contact}):\n\n${t.body}`);
  if (input.contact.includes('@')) await notifyEmail(ctx, input.contact, 'We received your message', `Thank you, ${t.name}. Our team will reply soon. Ticket: ${t.id}`);
  return t;
}

export async function listTickets(ctx: Ctx, staff: Principal, status = 'open') {
  requireStaff(staff, ['support']);
  return ctx.db.supportTicket.findMany({ where: { status }, orderBy: { createdAt: 'desc' }, include: { account: { select: { name: true } } } });
}

export async function closeTicket(ctx: Ctx, staff: Principal, id: string) {
  requireStaff(staff, ['support']);
  return ctx.db.supportTicket.update({ where: { id }, data: { status: 'closed' } });
}

// ---------------- PDPA data requests ----------------
export async function requestDataExport(ctx: Ctx, p: Principal) {
  const accountId = requireRole(p, ['owner']);
  const r = await ctx.db.dataRequest.create({ data: { accountId, type: 'export', requestedBy: p.userId } });
  const contacts = await ctx.db.contact.findMany({ where: { accountId }, include: { consents: true } });
  const messages = await ctx.db.message.findMany({ where: { accountId }, select: { createdAt: true, toE164: true, status: true, body: true }, take: 500_000 });
  const csv = [
    '# contacts',
    toCsv([['phone', 'first_name', 'last_name', 'birthday', 'opted_out', 'consents'], ...contacts.map((c) => [c.phoneE164, c.firstName, c.lastName, formatBirthday(c), c.optedOutAt?.toISOString() ?? '', c.consents.map((x) => `${x.source}:${x.purpose}:${x.capturedAt.toISOString()}`).join(' | ')])]),
    '# messages',
    toCsv([['created_at', 'to', 'status', 'body'], ...messages.map((m) => [m.createdAt.toISOString(), m.toE164, m.status, m.body])]),
  ].join('\n');
  const key = `exports/${accountId}/${r.id}.csv`;
  await ctx.storage.put(key, Buffer.from(csv), 'text/csv');
  await ctx.db.dataRequest.update({ where: { id: r.id }, data: { status: 'completed', resultKey: key, completedAt: now(ctx) } });
  await audit(ctx, { type: 'user', userId: p.userId, accountId }, 'data.export', 'DataRequest', r.id);
  return { id: r.id, url: await ctx.storage.getSignedUrl(key, 900) };
}

/** Deletion request for one data subject (a phone number) or the whole account; staff complete account deletion. */
export async function deleteSubjectData(ctx: Ctx, p: Principal, phoneE164: string) {
  const accountId = requireRole(p, ['owner']);
  const r = await ctx.db.dataRequest.create({ data: { accountId, type: `delete:${phoneE164}`, requestedBy: p.userId } });
  await ctx.db.contact.deleteMany({ where: { accountId, phoneE164 } });
  await ctx.db.message.updateMany({ where: { accountId, toE164: phoneE164 }, data: { body: '[deleted on request]' } });
  await ctx.db.otpVerification.deleteMany({ where: { accountId, phoneE164 } });
  await ctx.db.sandboxMessage.deleteMany({ where: { accountId, toE164: phoneE164 } });
  // Keep a suppression row so the number is never messaged again (the minimum needed to honour the request).
  await ctx.db.suppression.upsert({ where: { accountId_phoneE164: { accountId, phoneE164 } }, create: { accountId, phoneE164, reason: 'data_deletion' }, update: {} });
  await ctx.db.dataRequest.update({ where: { id: r.id }, data: { status: 'completed', completedAt: now(ctx) } });
  await audit(ctx, { type: 'user', userId: p.userId, accountId }, 'data.delete_subject', 'DataRequest', r.id);
  return r;
}

export async function requestAccountDeletion(ctx: Ctx, p: Principal) {
  const accountId = requireRole(p, ['owner']);
  const r = await ctx.db.dataRequest.create({ data: { accountId, type: 'delete_account', requestedBy: p.userId } });
  await notifyStaff(ctx, ['support', 'finance'], 'Account deletion request', `Account ${accountId} asked for deletion. Settle the wallet balance, then delete in the admin console.`);
  return r;
}

export async function listDataRequests(ctx: Ctx, p: Principal) {
  return ctx.db.dataRequest.findMany({ where: { accountId: tenant(p) }, orderBy: { createdAt: 'desc' } });
}

const OTP_KEEP_DAYS = 30;
const SANDBOX_KEEP_DAYS = 7;

/** Worker job: apply the data-retention setting to message bodies and raw callbacks, and clear old codes and sandbox messages. */
export async function applyRetention(ctx: Ctx) {
  const days = await getSetting(ctx, 'dataRetentionDays');
  const cutoff = new Date(now(ctx).getTime() - days * 86400_000);
  const m = await ctx.db.message.updateMany({ where: { createdAt: { lt: cutoff }, NOT: { body: '[expired by retention policy]' } }, data: { body: '[expired by retention policy]' } });
  const raw = await ctx.db.rawCallback.deleteMany({ where: { receivedAt: { lt: cutoff } } });
  const inbound = await ctx.db.inboundMessage.deleteMany({ where: { receivedAt: { lt: cutoff } } });
  const t = now(ctx).getTime();
  const otps = await ctx.db.otpVerification.deleteMany({ where: { createdAt: { lt: new Date(t - Math.min(days, OTP_KEEP_DAYS) * 86400_000) } } });
  const sandbox = await ctx.db.sandboxMessage.deleteMany({ where: { createdAt: { lt: new Date(t - SANDBOX_KEEP_DAYS * 86400_000) } } });
  return { otps: otps.count, sandbox: sandbox.count, messages: m.count, rawCallbacks: raw.count, inbound: inbound.count };
}

export async function getTicket(ctx: Ctx, staff: Principal, id: string) {
  requireStaff(staff, ['support']);
  const t = await ctx.db.supportTicket.findUnique({ where: { id } });
  if (!t) throw notFound('Ticket');
  return t;
}
