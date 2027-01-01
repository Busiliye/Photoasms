import { calculateSegments, hasUnfilledBlanks, isInQuietHours, nextAllowedSendTime, normalizeTzPhone, optOutLine, parseNumberList, renderTemplate, type NetworkCode, NETWORKS, parseUnits, formatMoney, money } from '@photoasms/core';
import { Prisma, type Campaign, type Currency, type Message, type MessageType } from '@photoasms/db';
import type { DeliveryUpdate, RawCallback, SubmitResult } from '@photoasms/providers';
import { now, type Ctx } from './context';
import { actorOf, ownOnly, requireRole, requireScope, requireWrite, tenant, type Principal } from './access';
import { AppError, invalid, notFound } from './errors';
import { getSetting } from './settings';
import { loadPrefixes, priceBook, routeCost, type PriceBook } from './pricing';
import { postTransaction, walletBalances, walletOf } from './ledger';
import { suppressedSet } from './contacts';
import { approvedSenders, assertCanUseSender, resolveSender } from './senderIds';
import { checkContent, reviewAndVelocity } from './content';
import { emitEvent } from './webhooks';
import { audit, SYSTEM } from './audit';
import { decrypt, encrypt, shortCode, sha256 } from './crypto';
import { notifySms } from './notify';
import { checkLowBalance } from './alerts';
import { sendBrandedEmail } from './emails';

export const SEND_BATCH = 100;
const EXPAND_BATCH = 2000;
const OPTOUT_PLACEHOLDER = 'xxxxxxxx';

// ---------------- Recipients ----------------
export interface RecipientSpec {
  numbers?: string; // pasted list
  groupIds?: string[];
  contactIds?: string[];
}

export interface Recipient {
  e164: string;
  network: NetworkCode | null;
  data: Record<string, string>;
}

async function resolveRecipients(ctx: Ctx, accountId: string, spec: RecipientSpec) {
  const rules = await loadPrefixes(ctx);
  const byNumber = new Map<string, Recipient>();
  let duplicates = 0;
  const invalidList: { input: string; reason: string }[] = [];
  if (spec.numbers?.trim()) {
    const parsed = parseNumberList(spec.numbers, rules);
    invalidList.push(...parsed.invalid.map((i) => ({ input: i.input, reason: i.reason })));
    duplicates += parsed.duplicates.length;
    for (const v of parsed.valid) byNumber.set(v.e164, { e164: v.e164, network: v.network, data: {} });
  }
  const contactWhere: Prisma.ContactWhereInput[] = [];
  if (spec.groupIds?.length) contactWhere.push({ groups: { some: { groupId: { in: spec.groupIds } } } });
  if (spec.contactIds?.length) contactWhere.push({ id: { in: spec.contactIds } });
  if (contactWhere.length) {
    if (spec.groupIds?.length) {
      const owned = await ctx.db.contactGroup.count({ where: { accountId, id: { in: spec.groupIds } } });
      if (owned !== new Set(spec.groupIds).size) throw notFound('Group');
    }
    let cursor: string | undefined;
    for (;;) {
      const page = await ctx.db.contact.findMany({ where: { accountId, OR: contactWhere }, orderBy: { id: 'asc' }, take: 5000, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
      for (const c of page) {
        const data: Record<string, string> = { first_name: c.firstName ?? '', last_name: c.lastName ?? '', phone: c.phoneE164, ...((c.fields ?? {}) as Record<string, string>) };
        if (byNumber.has(c.phoneE164)) {
          duplicates++;
          byNumber.get(c.phoneE164)!.data = { ...byNumber.get(c.phoneE164)!.data, ...data };
        } else byNumber.set(c.phoneE164, { e164: c.phoneE164, network: c.network as NetworkCode | null, data });
      }
      if (page.length < 5000) break;
      cursor = page[page.length - 1]!.id;
    }
  }
  return { recipients: [...byNumber.values()], invalid: invalidList, duplicates };
}

// ---------------- Body rendering (shared by preview and expansion so the cost preview equals the debit) ----------------
interface RenderOpts {
  body: string;
  messageType: MessageType;
  addOptOut: boolean;
  locale: 'en' | 'sw';
  inboundNumber: string | null;
  appUrl: string;
}

function optOutUrl(appUrl: string, code: string) {
  return `${appUrl.replace(/\/$/, '')}/o/${code}`;
}

export function renderFor(r: Recipient, o: RenderOpts, optOutCode = OPTOUT_PLACEHOLDER): string {
  let text = renderTemplate(o.body, r.data).trim();
  if (o.messageType === 'promotional' && o.addOptOut) text += `\n${optOutLine(o.locale, { inboundNumber: o.inboundNumber, linkUrl: optOutUrl(o.appUrl, optOutCode) })}`;
  return text;
}

// ---------------- Preview ----------------
export interface SendInput {
  name?: string;
  body: string;
  messageType: MessageType;
  senderName?: string | null;
  addOptOut?: boolean;
  recipients: RecipientSpec;
  scheduledAt?: string | Date | null;
  locale?: 'en' | 'sw';
}

export async function previewSend(ctx: Ctx, p: Principal, input: SendInput) {
  const accountId = tenant(p);
  const account = await ctx.db.account.findUniqueOrThrow({ where: { id: accountId }, include: { wallet: true, memberships: { where: { role: 'owner' }, include: { user: true } } } });
  if (!input.body?.trim()) throw invalid('Write a message', { field: 'body' });
  if (!['transactional', 'promotional'].includes(input.messageType)) throw invalid('Choose transactional or promotional', { field: 'messageType' });
  const [maxSegments, defaultSender, inboundNumber, quiet, threshold, dupHours] = await Promise.all([getSetting(ctx, 'maxSegments'), getSetting(ctx, 'defaultSenderId'), getSetting(ctx, 'inboundNumber'), getSetting(ctx, 'quietHours'), getSetting(ctx, 'confirmThreshold'), getSetting(ctx, 'duplicateWindowHours')]);
  await assertCanUseSender(ctx, accountId, input.senderName);
  const { recipients, invalid: invalidList, duplicates } = await resolveRecipients(ctx, accountId, input.recipients);
  const suppressed = await suppressedSet(ctx, accountId, recipients.map((r) => r.e164));
  const sendable = recipients.filter((r) => !suppressed.has(r.e164));
  const opts: RenderOpts = { body: input.body, messageType: input.messageType, addOptOut: input.messageType === 'promotional' && (input.addOptOut ?? true), locale: input.locale ?? (account.locale === 'sw' ? 'sw' : 'en'), inboundNumber, appUrl: ctx.config.appUrl };
  const book = await priceBook(ctx, accountId, account.walletCurrency);
  const approved = await approvedSenders(ctx, accountId);
  const priced = priceAll(sendable, opts, book);
  const fallbackNetworks = new Set<string>();
  for (const r of sendable) if (resolveSender(input.senderName, r.network, approved, defaultSender).fallback) fallbackNetworks.add(r.network ?? 'UNKNOWN');
  const byNetwork: Record<string, { recipients: number; segments: number; costMicros: bigint }> = {};
  for (const m of priced.items) {
    const k = m.r.network ?? 'UNKNOWN';
    byNetwork[k] ??= { recipients: 0, segments: 0, costMicros: 0n };
    byNetwork[k].recipients++;
    byNetwork[k].segments += m.segments;
    byNetwork[k].costMicros += m.priceMicros ?? 0n;
  }
  const sample = calculateSegments(renderFor(sendable[0] ?? { e164: '', network: null, data: {} }, opts));
  const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
  if (scheduledAt && Number.isNaN(scheduledAt.getTime())) throw invalid('Invalid schedule time', { field: 'scheduledAt' });
  const sendAt = scheduledAt && scheduledAt > now(ctx) ? scheduledAt : now(ctx);
  const quietWait = input.messageType === 'promotional' && quiet.enabled && isInQuietHours(sendAt, quiet) ? nextAllowedSendTime(sendAt, quiet) : null;
  const bal = account.wallet ? await walletBalances(ctx.db, account.wallet.id) : { available: 0n, held: 0n };
  const thresholdMicros = parseUnits(threshold[account.walletCurrency], account.walletCurrency).micros;
  const ownNumber = account.memberships[0]?.user.phoneVerifiedAt ? account.memberships[0].user.phoneE164 : null;
  const sampleNumbers = sendable.slice(0, 1000).map((r) => r.e164);
  const recentDup = sampleNumbers.length ? await ctx.db.message.count({ where: { accountId, toE164: { in: sampleNumbers }, body: { startsWith: renderTemplate(input.body, {}).slice(0, 40) }, createdAt: { gte: new Date(now(ctx).getTime() - dupHours * 3600_000) }, status: { not: 'cancelled' } } }) : 0;
  const content = await checkContent(ctx, input.body);
  const warnings: string[] = [];
  const errors: string[] = [];
  if (!sendable.length) errors.push('no_recipients');
  if (priced.maxSegments > maxSegments) errors.push('too_many_segments');
  if (priced.unpriced > 0) errors.push('unpriced_networks');
  if (content.action === 'block') errors.push('blocked_content');
  if (account.status === 'suspended') errors.push('account_suspended');
  if (account.testCreditOnly && sendable.some((r) => r.e164 !== ownNumber)) errors.push('test_credit_own_number_only');
  if (priced.totalMicros > bal.available) errors.push('insufficient_balance');
  if (fallbackNetworks.size) warnings.push('default_sender_fallback');
  if (quietWait) warnings.push('quiet_hours_wait');
  if (recentDup > 0) warnings.push('duplicate_recent');
  if (hasUnfilledBlanks(input.body)) warnings.push('unfilled_blanks');
  if (content.action === 'review') warnings.push('content_review');
  if (suppressed.size) warnings.push('suppressed_removed');
  return {
    currency: account.walletCurrency,
    encoding: sample.encoding,
    segments: sample.segments,
    characters: sample.characters,
    nonGsmChars: sample.nonGsmChars,
    maxSegmentsUsed: priced.maxSegments,
    maxSegmentsAllowed: maxSegments,
    totalRecipients: sendable.length,
    totalSegments: priced.totalSegments,
    totalMicros: priced.totalMicros,
    byNetwork,
    invalid: invalidList,
    duplicates,
    suppressed: suppressed.size,
    fallbackNetworks: [...fallbackNetworks],
    defaultSender,
    quietHoursUntil: quietWait,
    needsConfirmation: priced.totalMicros >= thresholdMicros,
    availableMicros: bal.available,
    duplicateRecentCount: recentDup,
    contentMatches: content.matched,
    warnings,
    errors,
  };
}

function priceAll(recipients: Recipient[], opts: RenderOpts, book: PriceBook) {
  const items = recipients.map((r) => {
    const text = renderFor(r, opts);
    return { r, text, segments: calculateSegments(text).segments, priceMicros: null as bigint | null };
  });
  const totalSegments = items.reduce((a, m) => a + m.segments, 0);
  let totalMicros = 0n;
  let unpriced = 0;
  let maxSegments = 0;
  for (const m of items) {
    const unit = book.price(m.r.network, totalSegments);
    if (unit === null) unpriced++;
    else {
      m.priceMicros = unit * BigInt(m.segments);
      totalMicros += m.priceMicros;
    }
    maxSegments = Math.max(maxSegments, m.segments);
  }
  return { items, totalSegments, totalMicros, unpriced, maxSegments };
}

// ---------------- Create campaign (confirm) ----------------
export async function createCampaign(ctx: Ctx, p: Principal, input: SendInput & { confirm?: boolean }, opts: { automationRunId?: string } = {}) {
  const accountId = requireRole(p, ['owner', 'manager', 'agent']);
  requireScope(p, 'messages:send');
  requireWrite(p);
  const preview = await previewSend(ctx, p, input);
  if (preview.errors.length) throw new AppError('cannot_send', `Cannot send: ${preview.errors.join(', ')}`, preview.errors.includes('insufficient_balance') ? 402 : 422, preview);
  if (preview.needsConfirmation && !input.confirm) throw new AppError('confirmation_required', 'This send is above your confirmation threshold. Confirm to continue.', 409, preview);
  const account = await ctx.db.account.findUniqueOrThrow({ where: { id: accountId }, include: { wallet: true } });
  const t = now(ctx);
  const rv = await reviewAndVelocity(ctx, accountId, preview.totalRecipients, t);
  if (rv.overLimit) throw new AppError('velocity_limit', `New accounts can send up to ${rv.overLimit.limit} messages per day`, 429, rv.overLimit);
  const content = await checkContent(ctx, input.body);
  const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
  const needsReview = rv.needsReview || content.action === 'review';
  const status = needsReview ? 'pending_review' : scheduledAt && scheduledAt > t ? 'scheduled' : preview.quietHoursUntil ? 'waiting_quiet_hours' : 'queued';
  const campaign = await ctx.db.$transaction(async (tx) => {
    const c = await tx.campaign.create({
      data: {
        accountId,
        createdBy: p.userId,
        name: input.name?.trim() || `Campaign ${t.toISOString().slice(0, 16).replace('T', ' ')}`,
        body: input.body,
        senderName: input.senderName ?? null,
        messageType: input.messageType,
        addOptOut: input.messageType === 'promotional' && (input.addOptOut ?? true),
        locale: input.locale ?? (account.locale === 'sw' ? 'sw' : 'en'),
        encoding: preview.encoding,
        segments: preview.segments,
        scheduledAt: status === 'waiting_quiet_hours' ? preview.quietHoursUntil : scheduledAt,
        status,
        recipientSpec: input.recipients as Prisma.InputJsonValue,
        totalRecipients: preview.totalRecipients,
        estCostMicros: preview.totalMicros,
        currency: account.walletCurrency,
        automationRunId: opts.automationRunId,
      },
    });
    const hold = await postTransaction(ctx, account.wallet!.id, 'hold', preview.totalMicros, account.walletCurrency, { idempotencyKey: `campaign-hold:${c.id}`, reference: c.id, memo: `Hold for ${c.name}`, createdBy: p.userId, tx });
    if (needsReview) await tx.reviewItem.create({ data: { campaignId: c.id, reason: [rv.reason, content.matched.length ? `matched: ${content.matched.join(', ')}` : null].filter(Boolean).join('; ') } });
    return tx.campaign.update({ where: { id: c.id }, data: { holdTxId: hold.tx.id } });
  });
  await audit(ctx, actorOf(p), 'campaign.create', 'Campaign', campaign.id, null, { recipients: preview.totalRecipients, costMicros: preview.totalMicros, status });
  if (status === 'queued') await ctx.queue.enqueue('campaign.expand', { campaignId: campaign.id }, { jobId: `expand-${campaign.id}` });
  await checkLowBalance(ctx, accountId);
  return { campaign, preview };
}

// ---------------- Expansion (worker) ----------------
/** Creates the Message rows in batches and queues send jobs. Safe to run twice. */
export async function expandCampaign(ctx: Ctx, campaignId: string) {
  const c = await ctx.db.campaign.findUnique({ where: { id: campaignId }, include: { account: { include: { wallet: true } } } });
  if (!c || c.expandedAt || c.status !== 'queued') return { skipped: true };
  const claimed = await ctx.db.campaign.updateMany({ where: { id: c.id, status: 'queued', expandedAt: null }, data: { status: 'sending', startedAt: now(ctx), expandedAt: now(ctx) } });
  if (!claimed.count) return { skipped: true };
  const [defaultSender, inboundNumber] = await Promise.all([getSetting(ctx, 'defaultSenderId'), getSetting(ctx, 'inboundNumber')]);
  const { recipients } = await resolveRecipients(ctx, c.accountId, c.recipientSpec as RecipientSpec);
  const suppressed = await suppressedSet(ctx, c.accountId, recipients.map((r) => r.e164));
  const sendable = recipients.filter((r) => !suppressed.has(r.e164));
  const opts: RenderOpts = { body: c.body, messageType: c.messageType, addOptOut: c.addOptOut, locale: c.locale === 'sw' ? 'sw' : 'en', inboundNumber, appUrl: ctx.config.appUrl };
  const book = await priceBook(ctx, c.accountId, c.currency);
  const approved = await approvedSenders(ctx, c.accountId);
  const priced = priceAll(sendable, opts, book);
  // Opt-out codes: one stable code per (account, number).
  const codes = new Map<string, string>();
  if (opts.addOptOut && !opts.inboundNumber) {
    for (let i = 0; i < sendable.length; i += EXPAND_BATCH) {
      const chunk = sendable.slice(i, i + EXPAND_BATCH).map((r) => r.e164);
      const existing = await ctx.db.optOutLink.findMany({ where: { accountId: c.accountId, phoneE164: { in: chunk } } });
      for (const e of existing) codes.set(e.phoneE164, e.code);
      const missing = chunk.filter((n) => !codes.has(n)).map((n) => ({ code: shortCode(8), accountId: c.accountId, phoneE164: n }));
      if (missing.length) await ctx.db.optOutLink.createMany({ data: missing, skipDuplicates: true });
      const again = await ctx.db.optOutLink.findMany({ where: { accountId: c.accountId, phoneE164: { in: missing.map((m) => m.phoneE164) } } });
      for (const e of again) codes.set(e.phoneE164, e.code);
    }
  }
  let created = 0;
  let totalMicros = 0n;
  const costCache = new Map<string, Awaited<ReturnType<typeof routeCost>>>();
  for (let i = 0; i < priced.items.length; i += EXPAND_BATCH) {
    const chunk = priced.items.slice(i, i + EXPAND_BATCH).filter((m) => m.priceMicros !== null);
    const rows: Prisma.MessageCreateManyInput[] = [];
    for (const m of chunk) {
      const key = m.r.network ?? 'NONE';
      if (!costCache.has(key)) costCache.set(key, await routeCost(ctx, m.r.network, c.currency));
      const rc = costCache.get(key);
      const body = codes.has(m.r.e164) ? renderFor(m.r, opts, codes.get(m.r.e164)) : m.text;
      rows.push({ accountId: c.accountId, campaignId: c.id, createdBy: c.createdBy, toE164: m.r.e164, network: m.r.network, senderName: resolveSender(c.senderName, m.r.network, approved, defaultSender).name, body, encoding: calculateSegments(body).encoding, segments: m.segments, messageType: c.messageType, priceMicros: m.priceMicros!, costMicros: (rc?.costMicros ?? 0n) * BigInt(m.segments), currency: c.currency, providerCode: rc?.providerCode ?? ctx.sms.code, idempotencyKey: `${c.id}:${m.r.e164}` });
      totalMicros += m.priceMicros!;
    }
    const r = await ctx.db.message.createMany({ data: rows, skipDuplicates: true });
    created += r.count;
  }
  // Settle the difference between the hold and the actual messages.
  const held = c.estCostMicros;
  if (totalMicros < held) await postTransaction(ctx, c.account.wallet!.id, 'release', held - totalMicros, c.currency, { idempotencyKey: `campaign-excess:${c.id}`, reference: c.id, memo: 'Released: recipients removed before sending' });
  if (totalMicros > held) {
    try {
      await postTransaction(ctx, c.account.wallet!.id, 'hold', totalMicros - held, c.currency, { idempotencyKey: `campaign-extra:${c.id}`, reference: c.id, memo: 'Extra hold: contact details changed' });
    } catch (e) {
      if ((e as AppError).code !== 'insufficient_balance') throw e;
      await ctx.db.campaign.update({ where: { id: c.id }, data: { status: 'failed' } });
      await ctx.db.message.updateMany({ where: { campaignId: c.id }, data: { status: 'cancelled', errorCode: 'INSUFFICIENT_BALANCE', holdSettled: true } });
      await postTransaction(ctx, c.account.wallet!.id, 'release', held, c.currency, { idempotencyKey: `campaign-fail-release:${c.id}`, reference: c.id, memo: 'Released: campaign failed' });
      return { failed: 'insufficient_balance' };
    }
  }
  await ctx.db.campaign.update({ where: { id: c.id }, data: { totalRecipients: created, estCostMicros: totalMicros } });
  await enqueueCampaignSends(ctx, c.id);
  return { created, totalMicros };
}

async function enqueueCampaignSends(ctx: Ctx, campaignId: string) {
  const rate = await getSetting(ctx, 'sendRatePerSecond');
  let cursor: string | undefined;
  let n = 0;
  for (;;) {
    const ids = await ctx.db.message.findMany({ where: { campaignId, status: 'queued' }, select: { id: true }, orderBy: { id: 'asc' }, take: SEND_BATCH, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
    if (!ids.length) break;
    // Spread batches so the provider sees at most `rate` messages per second.
    const delayMs = Math.floor((n * SEND_BATCH * 1000) / Math.max(rate, 1));
    await ctx.queue.enqueue('message.send', { messageIds: ids.map((i) => i.id) }, { delayMs, jobId: `send-${campaignId}-${ids[0]!.id}` });
    n++;
    if (ids.length < SEND_BATCH) break;
    cursor = ids[ids.length - 1]!.id;
  }
  return n;
}

// ---------------- Settlement (D3 refund policy) ----------------
async function settle(ctx: Ctx, m: Pick<Message, 'id' | 'accountId' | 'priceMicros' | 'currency' | 'holdSettled'>, how: 'capture' | 'release', tx?: Prisma.TransactionClient) {
  if (m.holdSettled || m.priceMicros <= 0n) return;
  const run = async (t: Prisma.TransactionClient) => {
    const claimed = await t.message.updateMany({ where: { id: m.id, holdSettled: false }, data: { holdSettled: true } });
    if (!claimed.count) return;
    const wallet = await walletOf(t, m.accountId);
    await postTransaction(ctx, wallet.id, how, m.priceMicros, m.currency, { idempotencyKey: `msg-settle:${m.id}`, reference: m.id, tx: t });
  };
  if (tx) return run(tx);
  return ctx.db.$transaction(run);
}

export async function refundDecision(ctx: Ctx, kind: 'rejected' | 'provider_fault' | 'subscriber_fault' | 'delivered' | 'expired'): Promise<'capture' | 'release'> {
  const policy = await getSetting(ctx, 'refundPolicy');
  if (kind === 'rejected') return policy.refundRejected ? 'release' : 'capture';
  if (kind === 'provider_fault') return policy.refundProviderFault ? 'release' : 'capture';
  if (kind === 'subscriber_fault') return policy.refundSubscriberFault ? 'release' : 'capture';
  return 'capture'; // delivered, or accepted and expired without a report
}

// ---------------- Send (worker) ----------------
export async function sendMessages(ctx: Ctx, messageIds: string[]) {
  const t = now(ctx);
  const msgs = await ctx.db.message.findMany({ where: { id: { in: messageIds }, status: 'queued' }, include: { campaign: { select: { status: true } } } });
  const sendable = msgs.filter((m) => !m.campaign || m.campaign.status === 'sending');
  // A one-time code that waited past its expiry is useless: cancel and refund it instead of sending it.
  const tooLate = sendable.filter((m) => m.validUntil && m.validUntil <= t);
  for (const m of tooLate) {
    await ctx.db.$transaction(async (tx) => {
      const r = await tx.message.updateMany({ where: { id: m.id, status: 'queued' }, data: { status: 'cancelled', errorCode: 'EXPIRED_BEFORE_SENDING', finalAt: t, secretEnc: null } });
      if (!r.count) return;
      await tx.messageEvent.create({ data: { messageId: m.id, status: 'cancelled', detail: 'expired before sending' } });
      await settle(ctx, m, 'release', tx);
    });
    await emitStatus(ctx, { ...m, status: 'cancelled', errorCode: 'EXPIRED_BEFORE_SENDING' });
  }
  const ready = sendable.filter((m) => !tooLate.includes(m));
  if (!ready.length) return { sent: 0 };
  const maxAttempts = await getSetting(ctx, 'sendMaxAttempts');
  const results = await ctx.sms.send(ready.map((m) => ({ messageId: m.id, to: m.toE164, from: m.senderName, body: m.secretEnc ? decrypt(m.secretEnc, ctx.config.encryptionKey) : m.body, network: m.network as NetworkCode | null })));
  const byId = new Map(results.map((r) => [r.messageId, r]));
  const retry: string[] = [];
  // Accepted messages: one UPDATE for the whole batch plus one insert of their events.
  const accepted = ready.filter((m) => byId.get(m.id)?.ok);
  if (accepted.length) {
    const values = Prisma.join(accepted.map((m) => {
      const r = byId.get(m.id) as Extract<SubmitResult, { ok: true }>;
      return Prisma.sql`(${m.id}, ${r.providerMessageId ?? null}, ${r.costMicros ?? null}::bigint, ${r.providerCode ?? ctx.sms.code})`;
    }));
    await ctx.db.$transaction([
      ctx.db.$executeRaw`UPDATE "Message" AS m SET "status" = 'sent'::"MessageStatus", "providerCode" = v.code, "providerMsgId" = v.pid, "submittedAt" = ${t}, "secretEnc" = NULL, "attempts" = m."attempts" + 1, "costMicros" = COALESCE(v.cost, m."costMicros") FROM (VALUES ${values}) AS v(id, pid, cost, code) WHERE m.id = v.id AND m."status" = 'queued'::"MessageStatus"`,
      ctx.db.messageEvent.createMany({ data: accepted.map((m) => ({ messageId: m.id, status: 'sent' as const, at: t })) }),
    ]);
  }
  const sent = accepted.length;
  for (const m of ready) {
    const r = byId.get(m.id);
    if (r?.ok) continue;
    const attempts = m.attempts + 1;
    const temporary = !r || r.temporary;
    if (temporary && attempts < maxAttempts) {
      await ctx.db.message.update({ where: { id: m.id }, data: { attempts, errorCode: r?.errorCode ?? 'NO_RESULT' } });
      retry.push(m.id);
      continue;
    }
    // Permanent: rejected at submission, or temporary errors exhausted (treated as a provider fault).
    const status = temporary ? 'failed' : 'rejected';
    const decision = await refundDecision(ctx, temporary ? 'provider_fault' : r!.providerError === false ? 'subscriber_fault' : 'rejected');
    await ctx.db.$transaction(async (tx) => {
      await tx.message.update({ where: { id: m.id }, data: { status, attempts, errorCode: r?.errorCode ?? 'RETRIES_EXHAUSTED', finalAt: t, secretEnc: null, events: { create: { status, detail: r?.errorCode } } } });
      await settle(ctx, m, decision, tx);
    });
    await emitStatus(ctx, { ...m, status, errorCode: r?.errorCode ?? 'RETRIES_EXHAUSTED' });
  }
  if (retry.length) {
    const first = msgs.find((m) => m.id === retry[0])!;
    const delayMs = Math.min(2 ** (first.attempts + 1) * 1000, 15 * 60_000); // exponential backoff
    await ctx.queue.enqueue('message.send', { messageIds: retry }, { delayMs, jobId: `retry-${retry[0]}-${first.attempts + 1}` });
  }
  const campaignIds = [...new Set(ready.map((m) => m.campaignId).filter(Boolean))] as string[];
  for (const id of campaignIds) await maybeCompleteCampaign(ctx, id);
  return { sent, retried: retry.length };
}

async function maybeCompleteCampaign(ctx: Ctx, campaignId: string) {
  const left = await ctx.db.message.count({ where: { campaignId, status: 'queued' } });
  if (left) return;
  const done = await ctx.db.campaign.updateMany({ where: { id: campaignId, status: 'sending' }, data: { status: 'completed', completedAt: now(ctx) } });
  if (done.count) {
    const c = await ctx.db.campaign.findUniqueOrThrow({ where: { id: campaignId } });
    await emitEvent(ctx, c.accountId, 'campaign.completed', { campaignId, recipients: c.totalRecipients });
    await campaignFinishedEmail(ctx, c.id).catch((e) => console.error('[campaign-finished email]', (e as Error).message));
  }
}

async function campaignFinishedEmail(ctx: Ctx, campaignId: string) {
  const c = await ctx.db.campaign.findUniqueOrThrow({ where: { id: campaignId }, include: { account: true } });
  const creator = c.createdBy ? await ctx.db.user.findUnique({ where: { id: c.createdBy }, select: { email: true } }) : null;
  const to = creator?.email ?? (await ctx.db.membership.findFirst({ where: { accountId: c.accountId, role: 'owner' }, include: { user: true } }))?.user.email;
  if (!to) return;
  const counts = await ctx.db.message.groupBy({ by: ['status'], where: { campaignId }, _count: { _all: true }, _sum: { priceMicros: true } });
  const n = (s: string) => counts.find((x) => x.status === s)?._count._all ?? 0;
  const cost = counts.reduce((a, x) => a + (x._sum.priceMicros ?? 0n), 0n);
  await sendBrandedEmail(ctx, to, 'campaign_finished', c.account.locale, { campaign: c.name, delivered: n('delivered'), failed: n('failed') + n('rejected') + n('expired'), cost: formatMoney(money(cost, c.currency)), id: c.id });
}

async function emitStatus(ctx: Ctx, m: Pick<Message, 'id' | 'accountId' | 'toE164' | 'status' | 'errorCode' | 'campaignId' | 'network'>) {
  await emitEvent(ctx, m.accountId, 'message.status', { messageId: m.id, to: m.toE164, status: m.status, errorCode: m.errorCode, campaignId: m.campaignId, network: m.network });
}

// ---------------- Delivery reports ----------------
const FINAL = new Set(['delivered', 'failed', 'rejected', 'expired']);

export async function handleDeliveryReport(ctx: Ctx, raw: RawCallback, providerCode: string = ctx.sms.code) {
  const sms = ctx.sms.route?.(providerCode) ?? ctx.sms;
  const code = sms.code;
  const dedupeKey = `dlr:${code}:${sha256(JSON.stringify(raw.body ?? {}) + JSON.stringify(raw.query ?? {}))}`;
  // Look first so an ordinary duplicate is not logged as a database error; the unique key still decides races.
  if (await ctx.db.rawCallback.findUnique({ where: { dedupeKey }, select: { id: true } })) return { duplicate: true, updated: 0 };
  let rawRow;
  try {
    rawRow = await ctx.db.rawCallback.create({ data: { source: `dlr:${code}`, headers: raw.headers as Prisma.InputJsonValue, body: ((raw.body ?? raw.query) ?? {}) as Prisma.InputJsonValue, dedupeKey } });
  } catch (e) {
    if ((e as Prisma.PrismaClientKnownRequestError).code === 'P2002') return { duplicate: true, updated: 0 };
    throw e;
  }
  const updates = sms.parseDeliveryReport(raw);
  let updated = 0;
  for (const u of updates) {
    const m = await ctx.db.message.findFirst({ where: { providerCode: code, providerMsgId: u.providerMessageId } });
    if (!m) continue;
    if (FINAL.has(m.status) && m.status === u.status) continue; // duplicate report
    if (u.status === 'sent') {
      if (m.status === 'queued') await ctx.db.message.update({ where: { id: m.id }, data: { status: 'sent' } });
      continue;
    }
    if (m.status === 'delivered') continue; // never downgrade a delivered message
    await applyFinalUpdate(ctx, m, u, { rawCallbackId: rawRow.id });
    updated++;
  }
  await ctx.db.rawCallback.update({ where: { id: rawRow.id }, data: { processedAt: now(ctx) } });
  return { duplicate: false, updated };
}

/** Records a final delivery state for a message and settles its reserved money (capture or refund under D3). */
async function applyFinalUpdate(ctx: Ctx, m: Message, u: DeliveryUpdate, src: { rawCallbackId?: string; detail?: string }) {
  const decision = u.status === 'delivered' ? 'capture' : await refundDecision(ctx, u.status === 'rejected' ? 'rejected' : u.providerFault ? 'provider_fault' : u.status === 'expired' ? 'expired' : 'subscriber_fault');
  await ctx.db.$transaction(async (tx) => {
    await tx.message.update({ where: { id: m.id }, data: { status: u.status, errorCode: u.errorCode ?? null, deliveredAt: u.status === 'delivered' ? (u.at ?? now(ctx)) : undefined, finalAt: u.at ?? now(ctx), events: { create: { status: u.status, rawCallbackId: src.rawCallbackId, detail: src.detail ?? u.errorCode } } } });
    await settle(ctx, m, decision, tx);
  });
  await emitStatus(ctx, { ...m, status: u.status, errorCode: u.errorCode ?? null });
}

/** Asks the provider for a missed report (some providers, such as NextSMS, never retry callbacks). */
async function pullFinalStatus(ctx: Ctx, m: Message): Promise<DeliveryUpdate | null> {
  if (!m.providerMsgId || !m.providerCode) return null;
  const p = ctx.sms.route?.(m.providerCode) ?? (m.providerCode === ctx.sms.code ? ctx.sms : undefined);
  const u = await p?.getStatus(m.providerMsgId).catch(() => null);
  return u && FINAL.has(u.status) ? u : null;
}

/**
 * Worker job: before a silent message expires, ask its provider once for the report. Messages still with no
 * final report after the expiry window become "expired" (charged under D3).
 */
export async function expireStaleMessages(ctx: Ctx) {
  const hours = await getSetting(ctx, 'dlrExpiryHours');
  const cutoff = new Date(now(ctx).getTime() - hours * 3600_000);
  let total = 0;
  for (;;) {
    const batch = await ctx.db.message.findMany({ where: { status: 'sent', submittedAt: { lt: cutoff } }, take: 500 });
    if (!batch.length) break;
    for (const m of batch) {
      const pulled = await pullFinalStatus(ctx, m);
      if (pulled) {
        await applyFinalUpdate(ctx, m, pulled, { detail: `report pulled from ${m.providerCode}${pulled.errorCode ? `: ${pulled.errorCode}` : ''}` });
        continue;
      }
      const decision = await refundDecision(ctx, 'expired');
      await ctx.db.$transaction(async (tx) => {
        await tx.message.update({ where: { id: m.id }, data: { status: 'expired', errorCode: 'NO_DLR', finalAt: now(ctx), events: { create: { status: 'expired', detail: `no report after ${hours}h` } } } });
        await settle(ctx, m, decision, tx);
      });
      await emitStatus(ctx, { ...m, status: 'expired', errorCode: 'NO_DLR' });
    }
    total += batch.length;
    if (batch.length < 500) break;
  }
  return { expired: total };
}

/** Worker job: re-queue messages stuck in "queued" (e.g. a send job failed during an outage). Holds stay until they settle. */
export async function requeueStuckMessages(ctx: Ctx, olderThanMinutes = 15) {
  const cutoff = new Date(now(ctx).getTime() - olderThanMinutes * 60_000);
  const stuck = await ctx.db.message.findMany({ where: { status: 'queued', createdAt: { lt: cutoff }, OR: [{ campaignId: null }, { campaign: { status: 'sending' } }] }, select: { id: true }, take: 5000, orderBy: { createdAt: 'asc' } });
  for (let i = 0; i < stuck.length; i += SEND_BATCH) {
    const ids = stuck.slice(i, i + SEND_BATCH).map((m) => m.id);
    await ctx.queue.enqueue('message.send', { messageIds: ids }, { jobId: `requeue-${ids[0]}-${Math.floor(now(ctx).getTime() / 600_000)}` });
  }
  return { requeued: stuck.length };
}

// ---------------- Campaign controls ----------------
async function ownCampaign(ctx: Ctx, p: Principal, id: string) {
  const accountId = tenant(p);
  const c = await ctx.db.campaign.findFirst({ where: { id, accountId, ...(ownOnly(p) ? { createdBy: ownOnly(p) } : {}) } });
  if (!c) throw notFound('Campaign');
  return c;
}

export async function pauseCampaign(ctx: Ctx, p: Principal, id: string) {
  requireRole(p, ['owner', 'manager', 'agent']);
  requireWrite(p);
  const c = await ownCampaign(ctx, p, id);
  if (!['sending', 'queued', 'scheduled', 'waiting_quiet_hours'].includes(c.status)) throw invalid(`A ${c.status} campaign cannot be paused`);
  await ctx.db.campaign.update({ where: { id }, data: { status: 'paused', pausedAt: now(ctx) } });
  await audit(ctx, actorOf(p), 'campaign.pause', 'Campaign', id, { status: c.status }, { status: 'paused' });
}

export async function resumeCampaign(ctx: Ctx, p: Principal, id: string) {
  requireRole(p, ['owner', 'manager', 'agent']);
  requireWrite(p);
  const c = await ownCampaign(ctx, p, id);
  if (c.status !== 'paused') throw invalid('Only paused campaigns can be resumed');
  if (c.expandedAt) {
    await ctx.db.campaign.update({ where: { id }, data: { status: 'sending', pausedAt: null } });
    await enqueueCampaignSends(ctx, id);
  } else {
    await ctx.db.campaign.update({ where: { id }, data: { status: c.scheduledAt && c.scheduledAt > now(ctx) ? 'scheduled' : 'queued', pausedAt: null } });
    if (!(c.scheduledAt && c.scheduledAt > now(ctx))) await ctx.queue.enqueue('campaign.expand', { campaignId: id }, { jobId: `expand-${id}-r${Date.now()}` });
  }
  await audit(ctx, actorOf(p), 'campaign.resume', 'Campaign', id, { status: 'paused' }, null);
}

/** Cancels a campaign and releases the hold for every message not yet sent. */
export async function cancelCampaign(ctx: Ctx, p: Principal | null, id: string, reason = 'cancelled by user') {
  let c: Campaign;
  if (p) {
    requireRole(p, ['owner', 'manager', 'agent']);
    requireWrite(p);
    c = await ownCampaign(ctx, p, id);
  } else c = await ctx.db.campaign.findUniqueOrThrow({ where: { id } });
  if (['completed', 'cancelled', 'failed'].includes(c.status)) throw invalid(`This campaign is already ${c.status}`);
  const wallet = await walletOf(ctx.db, c.accountId);
  const released = await ctx.db.$transaction(async (tx) => {
    const fresh = await tx.campaign.update({ where: { id }, data: { status: 'cancelled', completedAt: now(ctx), expandedAt: c.expandedAt ?? now(ctx) } });
    if (!c.expandedAt) {
      if (fresh.estCostMicros > 0n) await postTransaction(ctx, wallet.id, 'release', fresh.estCostMicros, c.currency, { idempotencyKey: `campaign-cancel:${id}`, reference: id, memo: `Released: ${reason}`, tx });
      return fresh.estCostMicros;
    }
    const pending = await tx.message.findMany({ where: { campaignId: id, status: 'queued', holdSettled: false }, select: { id: true, priceMicros: true } });
    const sumMicros = pending.reduce((a, m) => a + m.priceMicros, 0n);
    await tx.message.updateMany({ where: { id: { in: pending.map((m) => m.id) } }, data: { status: 'cancelled', holdSettled: true, finalAt: now(ctx) } });
    if (sumMicros > 0n) await postTransaction(ctx, wallet.id, 'release', sumMicros, c.currency, { idempotencyKey: `campaign-cancel:${id}`, reference: id, memo: `Released: ${reason}`, tx });
    return sumMicros;
  });
  await ctx.db.reviewItem.updateMany({ where: { campaignId: id, decision: null }, data: { decision: 'cancelled', decidedAt: now(ctx) } });
  await audit(ctx, p ? actorOf(p) : SYSTEM, 'campaign.cancel', 'Campaign', id, { status: c.status }, { status: 'cancelled', releasedMicros: released, reason }, c.accountId);
  return { releasedMicros: released };
}

/** Worker job: start scheduled campaigns whose time has come (EAT schedule stored in UTC) and quiet-hour waits that ended. */
export async function startDueCampaigns(ctx: Ctx) {
  const t = now(ctx);
  const quiet = await getSetting(ctx, 'quietHours');
  const due = await ctx.db.campaign.findMany({ where: { status: { in: ['scheduled', 'waiting_quiet_hours'] }, scheduledAt: { lte: t } }, take: 100 });
  let started = 0;
  for (const c of due) {
    if (c.messageType === 'promotional' && quiet.enabled && isInQuietHours(t, quiet)) {
      await ctx.db.campaign.update({ where: { id: c.id }, data: { status: 'waiting_quiet_hours', scheduledAt: nextAllowedSendTime(t, quiet) } });
      continue;
    }
    const r = await ctx.db.campaign.updateMany({ where: { id: c.id, status: c.status }, data: { status: 'queued' } });
    if (r.count) {
      await ctx.queue.enqueue('campaign.expand', { campaignId: c.id }, { jobId: `expand-${c.id}` });
      started++;
    }
  }
  return { started };
}

// ---------------- Review queue (staff) ----------------
export async function decideReview(ctx: Ctx, staff: Principal, campaignId: string, decision: 'approve' | 'reject', reason?: string) {
  if (!staff.staffRole || !['super_admin', 'support'].includes(staff.staffRole)) throw invalid('Support only');
  const item = await ctx.db.reviewItem.findUnique({ where: { campaignId }, include: { campaign: true } });
  if (!item || item.decision) throw notFound('Pending review');
  await ctx.db.reviewItem.update({ where: { id: item.id }, data: { decision, decidedBy: staff.userId, decidedAt: now(ctx) } });
  await audit(ctx, { type: 'staff', userId: staff.userId, ip: staff.ip }, 'review.decision', 'Campaign', campaignId, null, { decision, reason }, item.campaign.accountId);
  if (decision === 'reject') return cancelCampaign(ctx, null, campaignId, `rejected in review: ${reason ?? ''}`);
  const c = item.campaign;
  const t = now(ctx);
  const quiet = await getSetting(ctx, 'quietHours');
  const status = c.scheduledAt && c.scheduledAt > t ? 'scheduled' : c.messageType === 'promotional' && quiet.enabled && isInQuietHours(t, quiet) ? 'waiting_quiet_hours' : 'queued';
  await ctx.db.campaign.update({ where: { id: c.id }, data: { status, scheduledAt: status === 'waiting_quiet_hours' ? nextAllowedSendTime(t, quiet) : c.scheduledAt } });
  if (status === 'queued') await ctx.queue.enqueue('campaign.expand', { campaignId: c.id }, { jobId: `expand-${c.id}` });
  return { status };
}

export async function reviewQueue(ctx: Ctx) {
  return ctx.db.reviewItem.findMany({ where: { decision: null }, include: { campaign: { include: { account: { select: { id: true, name: true, createdAt: true } } } } }, orderBy: { createdAt: 'asc' } });
}

// ---------------- Single message (API) ----------------
export async function sendSingle(ctx: Ctx, p: Principal, input: { to: string; body: string; messageType: MessageType; senderName?: string | null; idempotencyKey?: string; addOptOut?: boolean; otp?: { code: string; validUntil: Date } }) {
  const accountId = requireRole(p, ['owner', 'manager', 'agent']);
  requireScope(p, 'messages:send');
  requireWrite(p);
  if (input.idempotencyKey) {
    const existing = await ctx.db.message.findUnique({ where: { accountId_idempotencyKey: { accountId, idempotencyKey: `api:${input.idempotencyKey}` } } });
    if (existing) return { message: existing, duplicate: true };
  }
  const n = normalizeTzPhone(input.to);
  if (!n.ok) throw invalid('Invalid phone number', { field: 'to', reason: n.reason });
  const preview = await previewSend(ctx, p, { body: input.body, messageType: input.messageType, senderName: input.senderName, addOptOut: input.addOptOut, recipients: { numbers: n.e164 } });
  const errs = preview.errors.filter((e) => e !== 'no_recipients' || !preview.suppressed);
  if (preview.suppressed) throw new AppError('recipient_opted_out', 'This number has opted out of your messages', 422);
  if (errs.length) throw new AppError('cannot_send', `Cannot send: ${errs.join(', ')}`, errs.includes('insufficient_balance') ? 402 : 422, preview);
  const rv = await reviewAndVelocity(ctx, accountId, 1, now(ctx));
  if (rv.overLimit) throw new AppError('velocity_limit', `New accounts can send up to ${rv.overLimit.limit} messages per day`, 429);
  const content = await checkContent(ctx, input.body);
  if (content.action !== 'allow') throw new AppError('content_review', 'This message needs review. Send it as a campaign from the dashboard.', 422, content);
  const account = await ctx.db.account.findUniqueOrThrow({ where: { id: accountId }, include: { wallet: true } });
  const [defaultSender, inboundNumber] = await Promise.all([getSetting(ctx, 'defaultSenderId'), getSetting(ctx, 'inboundNumber')]);
  const network = (Object.keys(preview.byNetwork)[0] ?? null) as NetworkCode | null;
  const approved = await approvedSenders(ctx, accountId);
  const r: Recipient = { e164: n.e164, network: network && (NETWORKS as readonly string[]).includes(network) ? network : null, data: {} };
  const opts: RenderOpts = { body: input.body, messageType: input.messageType, addOptOut: input.messageType === 'promotional' && (input.addOptOut ?? true), locale: account.locale === 'sw' ? 'sw' : 'en', inboundNumber, appUrl: ctx.config.appUrl };
  let code: string | undefined;
  if (opts.addOptOut && !inboundNumber) {
    const link = await ctx.db.optOutLink.upsert({ where: { accountId_phoneE164: { accountId, phoneE164: n.e164 } }, create: { code: shortCode(8), accountId, phoneE164: n.e164 }, update: {} });
    code = link.code;
  }
  const body = renderFor(r, opts, code);
  // One-time codes are never stored readable: the row keeps a mask of the same length, and the real text
  // stays encrypted only until the SMS is handed to the provider.
  const secret = input.otp ? { body: body.replaceAll(input.otp.code, '*'.repeat(input.otp.code.length)), secretEnc: encrypt(body, ctx.config.encryptionKey), purpose: 'otp', validUntil: input.otp.validUntil } : {};
  const seg = calculateSegments(body);
  const rc = await routeCost(ctx, r.network, account.walletCurrency);
  const message = await ctx.db.$transaction(async (tx) => {
    const m = await tx.message.create({ data: { accountId, createdBy: p.userId, apiKeyId: p.apiKeyId, toE164: n.e164, network: r.network, senderName: resolveSender(input.senderName, r.network, approved, defaultSender).name, body, encoding: seg.encoding, segments: seg.segments, messageType: input.messageType, priceMicros: preview.totalMicros, costMicros: (rc?.costMicros ?? 0n) * BigInt(seg.segments), currency: account.walletCurrency, providerCode: ctx.sms.code, idempotencyKey: input.idempotencyKey ? `api:${input.idempotencyKey}` : null, ...secret } });
    await postTransaction(ctx, account.wallet!.id, 'hold', preview.totalMicros, account.walletCurrency, { idempotencyKey: `msg-hold:${m.id}`, reference: m.id, memo: 'Single message', tx });
    return m;
  });
  const delayMs = preview.quietHoursUntil ? preview.quietHoursUntil.getTime() - now(ctx).getTime() : 0;
  await ctx.queue.enqueue('message.send', { messageIds: [message.id] }, { delayMs, jobId: `send-single-${message.id}` });
  await checkLowBalance(ctx, accountId);
  return { message, duplicate: false, preview };
}

// ---------------- Inbound replies and opt-out links ----------------
export async function handleInbound(ctx: Ctx, raw: RawCallback, providerCode: string = ctx.sms.code) {
  const sms = ctx.sms.route?.(providerCode) ?? ctx.sms;
  const rawRow = await ctx.db.rawCallback.create({ data: { source: `inbound:${sms.code}`, headers: raw.headers as Prisma.InputJsonValue, body: (raw.body ?? {}) as Prisma.InputJsonValue } });
  const keywords = await getSetting(ctx, 'optOutKeywords');
  const { matchOptOutKeyword } = await import('@photoasms/core');
  const out: { from: string; matched: string | null; accountId: string | null }[] = [];
  for (const m of sms.parseInbound(raw)) {
    const n = normalizeTzPhone(m.from);
    const from = n.ok ? n.e164 : m.from;
    const matched = matchOptOutKeyword(m.body, keywords);
    const last =
      (m.to ? await ctx.db.message.findFirst({ where: { toE164: from, senderName: m.to }, orderBy: { createdAt: 'desc' }, select: { accountId: true } }) : null) ??
      (await ctx.db.message.findFirst({ where: { toE164: from }, orderBy: { createdAt: 'desc' }, select: { accountId: true } }));
    const accountId = last?.accountId ?? null;
    await ctx.db.inboundMessage.create({ data: { providerCode: sms.code, fromE164: from, to: m.to, body: m.body.slice(0, 1600), matchedKeyword: matched, accountId, rawCallbackId: rawRow.id } });
    if (matched && n.ok) {
      await applyOptOut(ctx, accountId, from, `keyword ${matched}`);
      const brand = await getSetting(ctx, 'brandName');
      await notifySms(ctx, from, matched === 'SIMAMA' || matched === 'ACHA' ? `${brand}: Umejiondoa. Hutapokea ujumbe tena kutoka kwa mtumaji huyu.` : `${brand}: You have opted out and will not receive more messages from this sender.`);
    }
    if (accountId) await emitEvent(ctx, accountId, 'message.inbound', { from, to: m.to, body: m.body, optOut: !!matched });
    out.push({ from, matched, accountId });
  }
  await ctx.db.rawCallback.update({ where: { id: rawRow.id }, data: { processedAt: now(ctx) } });
  return out;
}

async function applyOptOut(ctx: Ctx, accountId: string | null, phoneE164: string, source: string) {
  if (accountId) {
    await ctx.db.suppression.upsert({ where: { accountId_phoneE164: { accountId, phoneE164 } }, create: { accountId, phoneE164, reason: 'opt_out', source }, update: {} });
    await ctx.db.contact.updateMany({ where: { accountId, phoneE164, optedOutAt: null }, data: { optedOutAt: now(ctx) } });
  } else {
    const exists = await ctx.db.suppression.findFirst({ where: { accountId: null, phoneE164 } });
    if (!exists) await ctx.db.suppression.create({ data: { accountId: null, phoneE164, reason: 'opt_out', source } });
  }
  await audit(ctx, SYSTEM, 'suppression.opt_out', 'Suppression', null, null, { phoneE164, source, scope: accountId ? 'account' : 'platform' }, accountId);
}

export async function getOptOutLink(ctx: Ctx, code: string) {
  const link = await ctx.db.optOutLink.findUnique({ where: { code } });
  if (!link) throw notFound('Link');
  const account = await ctx.db.account.findUnique({ where: { id: link.accountId }, select: { name: true } });
  return { senderName: account?.name ?? '', used: !!link.usedAt, maskedPhone: link.phoneE164.replace(/(\+255\d{2})\d{4}(\d{3})/, '$1****$2') };
}

export async function confirmOptOutLink(ctx: Ctx, code: string) {
  const link = await ctx.db.optOutLink.findUnique({ where: { code } });
  if (!link) throw notFound('Link');
  if (!link.usedAt) {
    await ctx.db.optOutLink.update({ where: { code }, data: { usedAt: now(ctx) } });
    await applyOptOut(ctx, link.accountId, link.phoneE164, 'opt-out link');
  }
  return { ok: true };
}

// ---------------- Lists ----------------
export async function listMessages(ctx: Ctx, p: Principal, q: { status?: string; to?: string; campaignId?: string; network?: string; from?: Date; until?: Date; cursor?: string; limit?: number } = {}) {
  const accountId = tenant(p);
  const limit = Math.min(q.limit ?? 50, 500);
  const where: Prisma.MessageWhereInput = { accountId, createdBy: ownOnly(p), status: q.status as never, campaignId: q.campaignId, network: q.network as never, ...(q.to ? { toE164: { contains: q.to.replace(/\s/g, '') } } : {}), createdAt: { gte: q.from, lte: q.until } };
  const rows = await ctx.db.message.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}) });
  return { items: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1]!.id : null };
}

export async function getMessage(ctx: Ctx, p: Principal, id: string) {
  const m = await ctx.db.message.findFirst({ where: { id, accountId: tenant(p), createdBy: ownOnly(p) }, include: { events: { orderBy: { at: 'asc' } } } });
  if (!m) throw notFound('Message');
  return m;
}

export async function listCampaigns(ctx: Ctx, p: Principal, q: { status?: string; cursor?: string; limit?: number } = {}) {
  const accountId = tenant(p);
  const limit = Math.min(q.limit ?? 50, 200);
  const rows = await ctx.db.campaign.findMany({ where: { accountId, createdBy: ownOnly(p), status: q.status as never }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}) });
  return { items: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1]!.id : null };
}

export async function getCampaign(ctx: Ctx, p: Principal, id: string) {
  const c = await ownCampaign(ctx, p, id);
  const stats = await ctx.db.message.groupBy({ by: ['network', 'status'], where: { campaignId: id }, _count: { _all: true }, _sum: { priceMicros: true } });
  return { campaign: c, stats: stats.map((s) => ({ network: s.network, status: s.status, count: s._count._all, priceMicros: s._sum.priceMicros ?? 0n })) };
}

// ---------------- Templates ----------------
export async function listTemplates(ctx: Ctx, p: Principal) {
  return ctx.db.template.findMany({ where: { accountId: tenant(p) }, orderBy: { name: 'asc' } });
}
export async function saveTemplate(ctx: Ctx, p: Principal, input: { id?: string; name: string; body: string; locale?: string }) {
  const accountId = requireRole(p, ['owner', 'manager']);
  requireWrite(p);
  if (!input.name.trim() || !input.body.trim()) throw invalid('Name and text are required');
  if (input.id) {
    const t = await ctx.db.template.findFirst({ where: { id: input.id, accountId } });
    if (!t) throw notFound('Template');
    return ctx.db.template.update({ where: { id: t.id }, data: { name: input.name.trim(), body: input.body, locale: input.locale ?? t.locale } });
  }
  return ctx.db.template.create({ data: { accountId, name: input.name.trim(), body: input.body, locale: input.locale ?? 'en' } });
}
export async function deleteTemplate(ctx: Ctx, p: Principal, id: string) {
  const accountId = requireRole(p, ['owner', 'manager']);
  requireWrite(p);
  const r = await ctx.db.template.deleteMany({ where: { id, accountId } });
  if (!r.count) throw notFound('Template');
}

/** "Send a test to my own number" from the composer. */
export async function testSend(ctx: Ctx, p: Principal, input: { body: string; messageType: MessageType; senderName?: string | null }) {
  const user = await ctx.db.user.findUniqueOrThrow({ where: { id: p.userId! } });
  if (!user.phoneE164 || !user.phoneVerifiedAt) throw invalid('Verify your phone number first to send a test');
  return sendSingle(ctx, p, { to: user.phoneE164, body: input.body, messageType: input.messageType, senderName: input.senderName, addOptOut: false });
}

export type { Currency };
