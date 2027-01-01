import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod/v4';
import { NETWORKS } from '@photoasms/core';
import { apiKeys, contacts, ledger, messaging, otp, pricing, sandbox, senderIds, requireScope, AppError, type Ctx, withTenant } from '@photoasms/services';
import { js, moneyOut, parse, plain, principal } from '../util';

const phone = z.string().min(3).max(32).describe('Tanzanian mobile number in any common format: 07..., 255..., +255...');
const msgType = z.enum(['transactional', 'promotional']).describe('Promotional messages get an opt-out line and wait for quiet hours (20:00–08:00 EAT).');
const limit = z.coerce.number().int().min(1).max(200).default(50);
const errorExample = { error: { code: 'invalid_request', message: 'Request validation failed', details: [] } };

const SendOne = z.object({ to: phone, body: z.string().min(1).max(1600), type: msgType.default('transactional'), sender_id: z.string().max(11).optional(), opt_out: z.boolean().optional() });
const SendBulk = z.object({
  to: z.array(phone).min(1).max(100_000).describe('Same message to many numbers (one campaign)'),
  body: z.string().min(1).max(1600).describe('Merge fields like {first_name} are filled from your contacts where the number is saved'),
  type: msgType.default('transactional'),
  sender_id: z.string().max(11).optional(),
  name: z.string().max(120).optional(),
  schedule_at: z.iso.datetime({ offset: true }).optional().describe('ISO time; shown and scheduled in EAT'),
  opt_out: z.boolean().optional(),
  confirm: z.boolean().default(true),
});
const ListMessages = z.object({ status: z.enum(['queued', 'sent', 'delivered', 'failed', 'rejected', 'expired', 'cancelled']).optional(), to: z.string().optional(), campaign_id: z.string().optional(), network: z.enum(NETWORKS as unknown as [string, ...string[]]).optional(), from: z.iso.datetime({ offset: true }).optional(), until: z.iso.datetime({ offset: true }).optional(), cursor: z.string().optional(), limit });
const ContactBody = z.object({ phone, first_name: z.string().max(80).nullable().optional(), last_name: z.string().max(80).nullable().optional(), fields: z.record(z.string(), z.string().max(500)).optional(), group_ids: z.array(z.string()).max(50).optional(), birthday: z.string().regex(/^\d{2}-\d{2}$/).nullable().optional().describe('Month and day as MM-DD, for example 12-25. No year. null clears it.'), opted_out: z.boolean().optional() });
const ContactPatch = ContactBody.partial().omit({ phone: true });
const SendOtp = z.object({
  to: phone,
  sender_id: z.string().max(11).optional(),
  locale: z.enum(['en', 'sw']).optional().describe('Language of the standard text. Default: your account language'),
  digits: z.number().int().min(4).max(8).default(6),
  expires_in_minutes: z.number().int().min(1).max(30).default(5),
  message: z.string().max(300).optional().describe('Your own text. Must contain {code} once; may contain {minutes}'),
});
const VerifyOtp = z.object({ id: z.string().min(1).max(64), code: z.string().trim().regex(/^\d{4,8}$/, 'The code is 4 to 8 digits') });

const birthdayIn = (v: string | null | undefined) => (v ? { month: Number(v.slice(0, 2)), day: Number(v.slice(3)) } : v === null ? null : undefined);

const IdParam = z.object({ id: z.string().min(1).max(64) });

function messageOut(m: Awaited<ReturnType<typeof messaging.getMessage>> | Awaited<ReturnType<typeof messaging.listMessages>>['items'][number]) {
  return {
    id: m.id,
    to: m.toE164,
    network: m.network,
    sender_id: m.senderName,
    body: m.body,
    type: m.messageType,
    encoding: m.encoding,
    segments: m.segments,
    status: m.status,
    error_code: m.errorCode,
    price: moneyOut(m.priceMicros, m.currency),
    campaign_id: m.campaignId,
    created_at: m.createdAt,
    submitted_at: m.submittedAt,
    delivered_at: m.deliveredAt,
    ...('events' in m ? { events: m.events.map((e) => ({ status: e.status, at: e.at, detail: e.detail })) } : {}),
  };
}

function contactOut(c: { id: string; phoneE164: string; network: string | null; firstName: string | null; lastName: string | null; fields: unknown; birthMonth: number | null; birthDay: number | null; optedOutAt: Date | null; createdAt: Date; groups?: { groupId: string }[] }) {
  return { id: c.id, phone: c.phoneE164, network: c.network, first_name: c.firstName, last_name: c.lastName, fields: c.fields, birthday: c.birthMonth && c.birthDay ? `${String(c.birthMonth).padStart(2, '0')}-${String(c.birthDay).padStart(2, '0')}` : null, opted_out: !!c.optedOutAt, group_ids: c.groups?.map((g) => g.groupId), created_at: c.createdAt };
}

type TestMessage = Awaited<ReturnType<typeof sandbox.getTestMessage>>;
/** Same shape as a live message, plus test: true. */
function testMessageOut(m: TestMessage, currency: string) {
  return { id: m.id, to: m.toE164, network: m.network, sender_id: m.senderName, body: m.body, type: m.messageType, encoding: m.encoding, segments: m.segments, status: m.status, error_code: m.errorCode, price: moneyOut(0n, currency), campaign_id: m.batchId, created_at: m.createdAt, submitted_at: m.submittedAt, delivered_at: m.status === 'delivered' ? m.finalAt : null, test: true };
}

export function v1Routes(app: FastifyInstance, ctx: Ctx) {
  // Authenticate every /v1 request (except the docs) with an API key.
  app.addHook('onRequest', async (req: FastifyRequest) => {
    if (!req.url.startsWith('/v1/') || req.url.startsWith('/v1/docs')) return;
    const h = req.headers.authorization;
    req.principal = await apiKeys.principalFromApiKey(ctx, h?.startsWith('Bearer ') ? h.slice(7).trim() : undefined, req.ip);
  });
  const currencyOf = async (p: { accountId: string | null }) => (await ctx.db.account.findUniqueOrThrow({ where: { id: p.accountId! }, select: { walletCurrency: true } })).walletCurrency;
  const rl = { rateLimit: { max: 600, timeWindow: '1 minute' } };
  const doc = (tag: string, summary: string, extra: Record<string, unknown> = {}) => ({ tags: [tag], summary, description: `Errors use the shape ${JSON.stringify(errorExample)}.`, ...extra });

  app.post('/v1/messages', { config: rl, schema: doc('Messages', 'Send one SMS', { body: js(SendOne), headers: { type: 'object', properties: { 'idempotency-key': { type: 'string', description: 'Retry safely: the same key returns the same message' } } } }) }, async (req, reply) => {
    const p = principal(req);
    const b = parse(SendOne, req.body);
    const key = req.headers['idempotency-key'];
    if (p.testMode) {
      const r = await sandbox.sendTest(ctx, p, { to: b.to, body: b.body, messageType: b.type, senderName: b.sender_id, addOptOut: b.opt_out, idempotencyKey: typeof key === 'string' ? key.slice(0, 100) : undefined });
      return reply.status(r.duplicate ? 200 : 201).send(plain(testMessageOut(r.message, await currencyOf(p))));
    }
    const r = await messaging.sendSingle(ctx, p, { to: b.to, body: b.body, messageType: b.type, senderName: b.sender_id, addOptOut: b.opt_out, idempotencyKey: typeof key === 'string' ? key.slice(0, 100) : undefined });
    return reply.status(r.duplicate ? 200 : 201).send(messageOut(r.message));
  });

  app.post('/v1/messages/bulk', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } }, schema: doc('Messages', 'Send one message to many numbers (creates a campaign)', { body: js(SendBulk) }) }, async (req, reply) => {
    const p = principal(req);
    const b = parse(SendBulk, req.body);
    if (p.testMode) {
      const r = await sandbox.sendTestBulk(ctx, p, { to: b.to, body: b.body, messageType: b.type, senderName: b.sender_id, addOptOut: b.opt_out });
      return reply.status(201).send(plain({ campaign_id: r.batchId, status: 'completed', recipients: r.recipients, invalid: r.invalid, duplicates: r.duplicates, suppressed: 0, cost: moneyOut(0n, await currencyOf(p)), warnings: [], test: true }));
    }
    const key = req.headers['idempotency-key'];
    if (typeof key === 'string') {
      const prior = await ctx.db.auditLog.findFirst({ where: { accountId: p.accountId, action: 'api.bulk_idempotency', entityId: key.slice(0, 100) } });
      if (prior) {
        const c = await messaging.getCampaign(ctx, p, (prior.after as { campaignId: string }).campaignId);
        return reply.status(200).send(plain({ campaign_id: c.campaign.id, status: c.campaign.status, recipients: c.campaign.totalRecipients }));
      }
    }
    const { campaign, preview } = await messaging.createCampaign(ctx, p, { name: b.name, body: b.body, messageType: b.type, senderName: b.sender_id, addOptOut: b.opt_out, scheduledAt: b.schedule_at, confirm: b.confirm, recipients: { numbers: b.to.join('\n') } });
    if (typeof key === 'string') await ctx.db.auditLog.create({ data: { accountId: p.accountId, actorType: 'api', action: 'api.bulk_idempotency', entity: 'Campaign', entityId: key.slice(0, 100), after: { campaignId: campaign.id } } });
    return reply.status(201).send(plain({ campaign_id: campaign.id, status: campaign.status, recipients: preview.totalRecipients, invalid: preview.invalid, duplicates: preview.duplicates, suppressed: preview.suppressed, cost: moneyOut(preview.totalMicros, preview.currency), warnings: preview.warnings }));
  });

  app.get('/v1/messages/:id', { config: rl, schema: doc('Messages', 'Get one message and its status history', { params: js(IdParam) }) }, async (req) => {
    const p = principal(req);
    requireScope(p, 'messages:read');
    const { id } = parse(IdParam, req.params);
    if (p.testMode) return plain(testMessageOut(await withTenant(ctx, p.accountId!, (t) => sandbox.getTestMessage(t, p, id)), await currencyOf(p)));
    return withTenant(ctx, p.accountId!, async (t) => plain(messageOut(await messaging.getMessage(t, p, id))));
  });

  app.get('/v1/messages', { config: rl, schema: doc('Messages', 'List messages (newest first, cursor pagination)', { querystring: js(ListMessages) }) }, async (req) => {
    const p = principal(req);
    requireScope(p, 'messages:read');
    const q = parse(ListMessages, req.query);
    if (p.testMode) {
      const r = await withTenant(ctx, p.accountId!, (t) => sandbox.listTestMessages(t, p, { status: q.status, to: q.to, batchId: q.campaign_id, network: q.network, from: q.from ? new Date(q.from) : undefined, until: q.until ? new Date(q.until) : undefined, cursor: q.cursor, limit: q.limit }));
      const currency = await currencyOf(p);
      return plain({ data: r.items.map((m) => testMessageOut(m, currency)), next_cursor: r.nextCursor });
    }
    const r = await withTenant(ctx, p.accountId!, (t) => messaging.listMessages(t, p, { status: q.status, to: q.to, campaignId: q.campaign_id, network: q.network, from: q.from ? new Date(q.from) : undefined, until: q.until ? new Date(q.until) : undefined, cursor: q.cursor, limit: q.limit }));
    return plain({ data: r.items.map(messageOut), next_cursor: r.nextCursor });
  });

  app.get('/v1/campaigns/:id', { config: rl, schema: doc('Messages', 'Campaign status and delivery split by network', { params: js(IdParam) }) }, async (req) => {
    const p = principal(req);
    requireScope(p, 'messages:read');
    const { id } = parse(IdParam, req.params);
    if (p.testMode) {
      const b = await withTenant(ctx, p.accountId!, (t) => sandbox.getTestBatch(t, p, id));
      return plain({ id: b.id, name: 'Test send', status: 'completed', recipients: b.recipients, scheduled_at: null, cost: moneyOut(0n, await currencyOf(p)), stats: b.stats, test: true });
    }
    const c = await withTenant(ctx, p.accountId!, (t) => messaging.getCampaign(t, p, id));
    return plain({ id: c.campaign.id, name: c.campaign.name, status: c.campaign.status, recipients: c.campaign.totalRecipients, scheduled_at: c.campaign.scheduledAt, cost: moneyOut(c.campaign.estCostMicros, c.campaign.currency), stats: c.stats });
  });

  app.post('/v1/otp', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } }, schema: doc('Verification', 'Send a one-time code by SMS', { body: js(SendOtp) }) }, async (req, reply) => {
    const p = principal(req);
    const b = parse(SendOtp, req.body);
    const { otp: o, testCode } = await otp.sendOtp(ctx, p, { to: b.to, senderName: b.sender_id, locale: b.locale, digits: b.digits, minutes: b.expires_in_minutes, message: b.message });
    return reply.status(201).send(plain({ id: o.id, to: o.phoneE164, status: o.status, expires_at: o.expiresAt, message_id: o.messageId, ...(testCode ? { test: true, test_code: testCode } : {}) }));
  });

  app.post('/v1/otp/verify', { config: { rateLimit: { max: 300, timeWindow: '1 minute' } }, schema: doc('Verification', 'Check the code your user typed (free)', { body: js(VerifyOtp) }) }, async (req) => {
    const p = principal(req);
    const b = parse(VerifyOtp, req.body);
    const r = await otp.verifyOtp(ctx, p, b);
    return plain({ id: r.otp.id, to: r.otp.phoneE164, verified: r.verified, reason: r.reason ?? null, attempts_left: r.attemptsLeft });
  });

  app.get('/v1/balance', { config: rl, schema: doc('Account', 'Wallet balance') }, async (req) => {
    const p = principal(req);
    requireScope(p, 'balance:read');
    if (p.testMode) {
      // A made-up balance: test keys never see the real one.
      const currency = await currencyOf(p);
      return { currency, available: moneyOut(1_000_000_000n, currency), held: moneyOut(0n, currency), test: true };
    }
    const { w, b } = await withTenant(ctx, p.accountId!, async (t) => {
      const w = await ledger.walletOf(t.db, p.accountId!);
      return { w, b: await ledger.walletBalances(t.db, w.id) };
    });
    return { currency: w.currency, available: moneyOut(b.available, w.currency), held: moneyOut(b.held, w.currency) };
  });

  app.get('/v1/networks/price', { config: rl, schema: doc('Account', 'Your price per SMS segment for each network (excluding VAT)') }, async (req) => {
    const p = principal(req);
    const acc = await ctx.db.account.findUniqueOrThrow({ where: { id: p.accountId! } });
    const book = await pricing.priceBook(ctx, acc.id, acc.walletCurrency);
    return { currency: acc.walletCurrency, vat_included: false, data: NETWORKS.map((n) => ({ network: n, tiers: book.rates.filter((r) => r.network === n).map((r) => ({ min_segments: r.minSegments, price: moneyOut(book.overrides.find((o) => o.network === n)?.retailMicros ?? r.retailMicros, acc.walletCurrency) })) })) };
  });

  app.get('/v1/sender-ids', { config: rl, schema: doc('Account', 'Your sender IDs and their approval per network') }, async (req) => {
    const p = principal(req);
    const rows = await withTenant(ctx, p.accountId!, (t) => senderIds.listSenderIds(t, p));
    return plain({ data: rows.map((s) => ({ id: s.id, name: s.name, networks: Object.fromEntries(s.networks.map((n) => [n.network, { status: n.status, reason: n.reason }])) })) });
  });

  // ---- Contacts ----
  const ListContacts = z.object({ search: z.string().max(80).optional(), group_id: z.string().optional(), cursor: z.string().optional(), limit });
  app.get('/v1/contacts', { config: rl, schema: doc('Contacts', 'List contacts', { querystring: js(ListContacts) }) }, async (req) => {
    const p = principal(req);
    requireScope(p, 'contacts:read');
    const q = parse(ListContacts, req.query);
    const r = await withTenant(ctx, p.accountId!, (t) => contacts.listContacts(t, p, { search: q.search, groupId: q.group_id, cursor: q.cursor, limit: q.limit }));
    return plain({ data: r.items.map(contactOut), next_cursor: r.nextCursor, total: r.total });
  });
  app.post('/v1/contacts', { config: rl, schema: doc('Contacts', 'Create a contact', { body: js(ContactBody) }) }, async (req, reply) => {
    const p = principal(req);
    requireScope(p, 'contacts:write');
    const b = parse(ContactBody, req.body);
    const c = await contacts.createContact(ctx, p, { phone: b.phone, firstName: b.first_name, lastName: b.last_name, fields: b.fields, birthday: birthdayIn(b.birthday), groupIds: b.group_ids, consent: { source: 'api', purpose: 'messages from this sender' } });
    return reply.status(201).send(plain(contactOut(c)));
  });
  app.get('/v1/contacts/:id', { config: rl, schema: doc('Contacts', 'Get a contact', { params: js(IdParam) }) }, async (req) => {
    const p = principal(req);
    requireScope(p, 'contacts:read');
    const id = parse(IdParam, req.params).id;
    const c = await withTenant(ctx, p.accountId!, (t) => contacts.getContact(t, p, id));
    return plain(contactOut({ ...c, groups: c.groups.map((g) => ({ groupId: g.groupId })) }));
  });
  app.patch('/v1/contacts/:id', { config: rl, schema: doc('Contacts', 'Update a contact', { params: js(IdParam), body: js(ContactPatch) }) }, async (req) => {
    const p = principal(req);
    requireScope(p, 'contacts:write');
    const b = parse(ContactPatch, req.body);
    const c = await contacts.updateContact(ctx, p, parse(IdParam, req.params).id, { firstName: b.first_name, lastName: b.last_name, fields: b.fields, birthday: birthdayIn(b.birthday), groupIds: b.group_ids, optedOut: b.opted_out });
    return plain(contactOut(c));
  });
  app.delete('/v1/contacts/:id', { config: rl, schema: doc('Contacts', 'Delete a contact', { params: js(IdParam) }) }, async (req, reply) => {
    const p = principal(req);
    requireScope(p, 'contacts:write');
    const n = await contacts.deleteContacts(ctx, p, [parse(IdParam, req.params).id]);
    if (!n) throw new AppError('not_found', 'Contact not found', 404);
    return reply.status(204).send();
  });

  // ---- Groups ----
  const GroupBody = z.object({ name: z.string().min(1).max(80) });
  const Members = z.object({ contact_ids: z.array(z.string()).min(1).max(1000) });
  app.get('/v1/groups', { config: rl, schema: doc('Groups', 'List groups') }, async (req) => {
    const p = principal(req);
    requireScope(p, 'contacts:read');
    return plain({ data: await withTenant(ctx, p.accountId!, (t) => contacts.listGroups(t, p)) });
  });
  app.post('/v1/groups', { config: rl, schema: doc('Groups', 'Create a group', { body: js(GroupBody) }) }, async (req, reply) => {
    const p = principal(req);
    requireScope(p, 'contacts:write');
    return reply.status(201).send(plain(await contacts.createGroup(ctx, p, parse(GroupBody, req.body).name)));
  });
  app.patch('/v1/groups/:id', { config: rl, schema: doc('Groups', 'Rename a group', { params: js(IdParam), body: js(GroupBody) }) }, async (req) => {
    const p = principal(req);
    requireScope(p, 'contacts:write');
    return plain(await contacts.renameGroup(ctx, p, parse(IdParam, req.params).id, parse(GroupBody, req.body).name));
  });
  app.delete('/v1/groups/:id', { config: rl, schema: doc('Groups', 'Delete a group (contacts are kept)', { params: js(IdParam) }) }, async (req, reply) => {
    const p = principal(req);
    requireScope(p, 'contacts:write');
    await contacts.deleteGroup(ctx, p, parse(IdParam, req.params).id);
    return reply.status(204).send();
  });
  app.post('/v1/groups/:id/members', { config: rl, schema: doc('Groups', 'Add contacts to a group', { params: js(IdParam), body: js(Members) }) }, async (req) => {
    const p = principal(req);
    requireScope(p, 'contacts:write');
    return { added: await contacts.addToGroup(ctx, p, parse(IdParam, req.params).id, parse(Members, req.body).contact_ids) };
  });
  app.delete('/v1/groups/:id/members', { config: rl, schema: doc('Groups', 'Remove contacts from a group', { params: js(IdParam), body: js(Members) }) }, async (req) => {
    const p = principal(req);
    requireScope(p, 'contacts:write');
    return { removed: await contacts.removeFromGroup(ctx, p, parse(IdParam, req.params).id, parse(Members, req.body).contact_ids) };
  });
}
