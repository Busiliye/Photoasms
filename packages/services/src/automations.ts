import { birthdaysOn, formatMoney, hasUnfilledBlanks, isInQuietHours, money, nextOccurrence, toEat } from '@photoasms/core';
import type { Automation, AutomationFrequency, AutomationKind, AutomationRun, MessageType } from '@photoasms/db';
import { now, type Ctx } from './context';
import { actorOf, requireRole, requireWrite, tenant, type Principal } from './access';
import { AppError, invalid, notFound } from './errors';
import { audit } from './audit';
import { createCampaign, previewSend } from './messaging';
import { sendBrandedEmail } from './emails';
import { getSetting } from './settings';

/**
 * Automatic messages: birthday greetings and repeating reminders.
 * Each due moment creates one run, and each run at most one campaign, so the normal campaign rules apply
 * (price, balance hold, opt-outs, quiet hours, review of new accounts) and a restart can never send twice.
 */
const ROLES = ['owner', 'manager'] as const;
const MAX_PER_ACCOUNT = 50;
/** A run found later than this (the server was down) is skipped: a late birthday wish is worse than none. */
const MAX_LATE_MS = 6 * 3600_000;
const STALE_RUN_MS = 10 * 60_000;

export interface AutomationInput {
  id?: string;
  name: string;
  kind: AutomationKind;
  frequency?: AutomationFrequency;
  weekday?: number | null;
  dayOfMonth?: number | null;
  sendTime: string;
  body: string;
  senderName?: string | null;
  messageType: MessageType;
  addOptOut?: boolean;
  locale?: 'en' | 'sw';
  groupIds?: string[];
}

const birthdayWhere = (accountId: string, groupIds: string[]) => ({ accountId, optedOutAt: null, birthMonth: { not: null }, ...(groupIds.length ? { groups: { some: { groupId: { in: groupIds } } } } : {}) });

async function assertGroups(ctx: Ctx, accountId: string, groupIds: string[]) {
  if (groupIds.length && (await ctx.db.contactGroup.count({ where: { accountId, id: { in: groupIds } } })) !== groupIds.length) throw notFound('Group');
}

export async function saveAutomation(ctx: Ctx, p: Principal, input: AutomationInput) {
  const accountId = requireRole(p, ROLES);
  requireWrite(p);
  const existing = input.id ? await ctx.db.automation.findFirst({ where: { id: input.id, accountId } }) : null;
  if (input.id && !existing) throw notFound('Automatic message');
  if (!existing && (await ctx.db.automation.count({ where: { accountId } })) >= MAX_PER_ACCOUNT) throw invalid(`You can have up to ${MAX_PER_ACCOUNT} automatic messages`);
  const name = input.name.trim().slice(0, 80);
  if (!name || !input.body.trim()) throw invalid('Name and text are required');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.sendTime)) throw invalid('Choose a sending time', { field: 'sendTime' });
  const frequency = input.kind === 'birthday' ? 'daily' : (input.frequency ?? 'monthly');
  const weekday = frequency === 'weekly' ? (input.weekday ?? 0) : null;
  const dayOfMonth = frequency === 'monthly' ? (input.dayOfMonth ?? 0) : null;
  if (weekday !== null && !(Number.isInteger(weekday) && weekday >= 1 && weekday <= 7)) throw invalid('Choose a day of the week', { field: 'weekday' });
  if (dayOfMonth !== null && !(Number.isInteger(dayOfMonth) && dayOfMonth >= 1 && dayOfMonth <= 31)) throw invalid('Choose a day of the month from 1 to 31', { field: 'dayOfMonth' });
  const groupIds = [...new Set(input.groupIds ?? [])];
  if (input.kind === 'recurring' && !groupIds.length) throw invalid('Choose at least one group', { field: 'groupIds' });
  await assertGroups(ctx, accountId, groupIds);
  if (hasUnfilledBlanks(input.body)) throw invalid('Replace every [BLANK] in the text before saving', { field: 'body' });
  const quiet = await getSetting(ctx, 'quietHours');
  const rule = { frequency, weekday, dayOfMonth, sendTime: input.sendTime };
  const nextRunAt = nextOccurrence(rule, now(ctx));
  if (input.messageType === 'promotional' && quiet.enabled && isInQuietHours(nextRunAt, quiet)) throw invalid(`Promotional messages cannot be sent between ${quiet.start} and ${quiet.end}. Choose another time.`, { field: 'sendTime' });
  const addOptOut = input.messageType === 'promotional' && (input.addOptOut ?? true);
  const locale = input.locale === 'sw' ? 'sw' : 'en';
  const preview = await previewSend(ctx, p, { body: input.body, messageType: input.messageType, senderName: input.senderName, addOptOut, locale, recipients: input.kind === 'recurring' ? { groupIds } : {} });
  const blocking = preview.errors.filter((e) => ['too_many_segments', 'blocked_content', 'unpriced_networks', 'account_suspended'].includes(e));
  if (preview.segments > preview.maxSegmentsAllowed && !blocking.includes('too_many_segments')) blocking.push('too_many_segments');
  if (blocking.length) throw new AppError('cannot_send', `Cannot send: ${blocking.join(', ')}`, 422);
  const data = { name, kind: input.kind, ...rule, body: input.body.trim(), senderName: input.senderName || null, messageType: input.messageType, addOptOut, locale, groupIds, nextRunAt };
  const automation = existing ? await ctx.db.automation.update({ where: { id: existing.id }, data }) : await ctx.db.automation.create({ data: { ...data, accountId, createdBy: p.userId } });
  await audit(ctx, actorOf(p), existing ? 'automation.update' : 'automation.create', 'Automation', automation.id, existing, automation);
  const recipients = input.kind === 'recurring' ? preview.totalRecipients : await ctx.db.contact.count({ where: birthdayWhere(accountId, groupIds) });
  return { automation, recipients, cost: input.kind === 'recurring' ? formatMoney(money(preview.totalMicros, preview.currency)) : null };
}

export async function listAutomations(ctx: Ctx, p: Principal) {
  return ctx.db.automation.findMany({ where: { accountId: tenant(p) }, orderBy: { createdAt: 'desc' }, include: { runs: { orderBy: { dueAt: 'desc' }, take: 5 } } });
}

/** Contacts who can get a birthday message (birthday saved, not opted out). */
export async function birthdayCount(ctx: Ctx, p: Principal) {
  return ctx.db.contact.count({ where: birthdayWhere(tenant(p), []) });
}

async function own(ctx: Ctx, p: Principal, id: string) {
  const accountId = requireRole(p, ROLES);
  requireWrite(p);
  const a = await ctx.db.automation.findFirst({ where: { id, accountId } });
  if (!a) throw notFound('Automatic message');
  return a;
}

export async function setAutomationActive(ctx: Ctx, p: Principal, id: string, active: boolean) {
  const a = await own(ctx, p, id);
  // Resuming starts from the next date; moments missed while paused are not sent.
  await ctx.db.automation.update({ where: { id }, data: { active, nextRunAt: active ? nextOccurrence(a, now(ctx)) : null } });
  await audit(ctx, actorOf(p), active ? 'automation.resume' : 'automation.pause', 'Automation', id, { active: a.active }, { active });
}

export async function deleteAutomation(ctx: Ctx, p: Principal, id: string) {
  const a = await own(ctx, p, id);
  await ctx.db.automation.delete({ where: { id } });
  await audit(ctx, actorOf(p), 'automation.delete', 'Automation', id, a, null);
}

// ---------------- Worker ----------------
/** Worker job (every minute): runs every automation whose time has come. */
export async function runDueAutomations(ctx: Ctx) {
  const t = now(ctx);
  const due = await ctx.db.automation.findMany({ where: { active: true, nextRunAt: { lte: t } }, orderBy: { nextRunAt: 'asc' }, take: 200 });
  const todo: { a: Automation; run: AutomationRun }[] = [];
  for (const a of due) {
    const dueAt = a.nextRunAt!;
    // Move to the next date and record the run together: two workers, or a crash, cannot run the same moment twice.
    const run = await ctx.db.$transaction(async (tx) => {
      const claimed = await tx.automation.updateMany({ where: { id: a.id, active: true, nextRunAt: dueAt }, data: { nextRunAt: nextOccurrence(a, t) } });
      return claimed.count ? tx.automationRun.create({ data: { automationId: a.id, dueAt, startedAt: t } }) : null;
    });
    if (run) todo.push({ a, run });
  }
  // Runs interrupted by a crash or a database fault are picked up again.
  const stale = await ctx.db.automationRun.findMany({ where: { status: 'started', startedAt: { lt: new Date(t.getTime() - STALE_RUN_MS) } }, include: { automation: true }, take: 200 });
  for (const { automation, ...run } of stale) {
    const claimed = await ctx.db.automationRun.updateMany({ where: { id: run.id, status: 'started', startedAt: run.startedAt }, data: { startedAt: t } });
    if (claimed.count) todo.push({ a: automation, run });
  }
  let sent = 0;
  for (const { a, run } of todo) {
    try {
      if ((await execute(ctx, a, run)) === 'sent') sent++;
    } catch (e) {
      console.error('[automation] run will be retried', run.id, (e as Error).message);
    }
  }
  return { runs: todo.length, sent };
}

async function execute(ctx: Ctx, a: Automation, run: AutomationRun): Promise<string> {
  const finish = async (status: string, x: { campaignId?: string; recipients?: number; detail?: string } = {}) => {
    await ctx.db.automationRun.update({ where: { id: run.id }, data: { status, ...x, finishedAt: now(ctx) } });
    return status;
  };
  const already = await ctx.db.campaign.findUnique({ where: { automationRunId: run.id } });
  if (already) return finish('sent', { campaignId: already.id, recipients: already.totalRecipients });
  if (now(ctx).getTime() - run.dueAt.getTime() > MAX_LATE_MS) return finish('skipped', { detail: 'Too late to send: the system was not running at the planned time' });
  const day = toEat(run.dueAt);
  const p: Principal = { userId: a.createdBy, accountId: a.accountId, role: 'owner', staffRole: null };
  try {
    await assertGroups(ctx, a.accountId, a.groupIds);
    let recipients: { contactIds?: string[]; groupIds?: string[] } = { groupIds: a.groupIds };
    if (a.kind === 'birthday') {
      const days = birthdaysOn({ year: day.getUTCFullYear(), month: day.getUTCMonth() + 1, day: day.getUTCDate() });
      const people = await ctx.db.contact.findMany({ where: { ...birthdayWhere(a.accountId, a.groupIds), OR: days.map((d) => ({ birthMonth: d.month, birthDay: d.day })) }, select: { id: true } });
      if (!people.length) return await finish('no_recipients');
      recipients = { contactIds: people.map((c) => c.id) };
    }
    // The customer approved the cost when saving, so the large-send confirmation is not asked again.
    const { campaign } = await createCampaign(ctx, p, { name: `${a.name} ${day.toISOString().slice(0, 10)}`, body: a.body, senderName: a.senderName, messageType: a.messageType, addOptOut: a.addOptOut, locale: a.locale === 'sw' ? 'sw' : 'en', recipients, confirm: true }, { automationRunId: run.id });
    return await finish('sent', { campaignId: campaign.id, recipients: campaign.totalRecipients });
  } catch (e) {
    if (!(e instanceof AppError) || e.status >= 500) throw e; // a fault on our side: retried, never double-sent
    const errors = (e.details as { errors?: string[] } | undefined)?.errors;
    if (errors?.length === 1 && errors[0] === 'no_recipients') return finish('no_recipients');
    await finish('failed', { detail: e.message.slice(0, 300) });
    await notifyFailure(ctx, a, errors?.includes('insufficient_balance') === true);
    return 'failed';
  }
}

async function notifyFailure(ctx: Ctx, a: Automation, lowBalance: boolean) {
  const owner = await ctx.db.membership.findFirst({ where: { accountId: a.accountId, role: 'owner' }, include: { user: true, account: true } });
  if (owner?.user.email) await sendBrandedEmail(ctx, owner.user.email, 'automation_failed', owner.account.locale, { name: a.name, lowBalance });
}
