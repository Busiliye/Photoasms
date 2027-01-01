import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { apiKeys, webhooks } from '@photoasms/services';
import { FailoverSmsProvider, NextSmsProvider } from '@photoasms/providers';
import { buildApp } from '../../src/app';
import { db, makeHarness, newCustomer, resetDb, seedBasics, skipReview, type Harness } from '../../../../packages/services/test-int/harness';

let h: Harness;
let app: FastifyInstance;
beforeEach(async () => {
  await resetDb();
  h = makeHarness();
  await seedBasics(h.ctx);
  await skipReview('');
  app = await buildApp({ ctx: h.ctx });
});
afterAll(async () => app?.close());
beforeAll(() => undefined);

async function keyFor(p: Parameters<typeof apiKeys.createApiKey>[1], scopes = ['messages:send', 'messages:read', 'contacts:read', 'contacts:write', 'balance:read']) {
  return (await apiKeys.createApiKey(h.ctx, p, { name: 'Server', scopes })).key;
}

describe('Developer API v1 (test 8 and test 10)', () => {
  it('rejects missing, malformed and revoked keys', async () => {
    expect((await app.inject({ method: 'GET', url: '/v1/balance' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/v1/balance', headers: { authorization: 'Bearer nope' } })).json()).toMatchObject({ error: { code: 'unauthorized' } });
    const c = await newCustomer(h);
    const { key, apiKey } = await apiKeys.createApiKey(h.ctx, c.p, { name: 'k', scopes: ['balance:read'] });
    expect((await app.inject({ method: 'GET', url: '/v1/balance', headers: { authorization: `Bearer ${key}` } })).statusCode).toBe(200);
    expect(await db.apiKey.count({ where: { hash: key } })).toBe(0); // only a hash is stored
    await apiKeys.revokeApiKey(h.ctx, c.p, apiKey.id);
    expect((await app.inject({ method: 'GET', url: '/v1/balance', headers: { authorization: `Bearer ${key}` } })).statusCode).toBe(401);
  });

  it('sends single and bulk messages, reports status, enforces scopes and idempotency keys', async () => {
    const c = await newCustomer(h, { topUp: '50000', old: true });
    const key = await keyFor(c.p);
    const auth = { authorization: `Bearer ${key}` };
    const one = await app.inject({ method: 'POST', url: '/v1/messages', headers: { ...auth, 'idempotency-key': 'order-1001' }, payload: { to: '0754 111 222', body: 'Order #1001 imepokelewa' } });
    expect(one.statusCode).toBe(201);
    const msg = one.json();
    expect(msg).toMatchObject({ to: '+255754111222', network: 'VODACOM', status: 'queued', price: { amount: '20', currency: 'TZS' } });
    const again = await app.inject({ method: 'POST', url: '/v1/messages', headers: { ...auth, 'idempotency-key': 'order-1001' }, payload: { to: '0754 111 222', body: 'Order #1001 imepokelewa' } });
    expect(again.statusCode).toBe(200);
    expect(again.json().id).toBe(msg.id);
    await h.drain();
    const status = await app.inject({ method: 'GET', url: `/v1/messages/${msg.id}`, headers: auth });
    expect(status.json()).toMatchObject({ status: 'delivered' });
    expect(status.json().events.map((e: { status: string }) => e.status)).toEqual(['sent', 'delivered']);
    const bulk = await app.inject({ method: 'POST', url: '/v1/messages/bulk', headers: auth, payload: { to: ['0754 111 223', '0688 111 223', 'not-a-number', '0754 111 223'], body: 'Mkutano kesho saa 4' } });
    expect(bulk.statusCode).toBe(201);
    expect(bulk.json()).toMatchObject({ recipients: 2, duplicates: 1, cost: { amount: '40' } });
    expect(bulk.json().invalid).toHaveLength(1);
    await h.drain();
    const list = await app.inject({ method: 'GET', url: '/v1/messages?status=delivered&limit=2', headers: auth });
    expect(list.json().data).toHaveLength(2);
    expect(list.json().next_cursor).toBeTruthy();
    const page2 = await app.inject({ method: 'GET', url: `/v1/messages?status=delivered&limit=2&cursor=${list.json().next_cursor}`, headers: auth });
    expect(page2.json().data).toHaveLength(1);
    const bal = await app.inject({ method: 'GET', url: '/v1/balance', headers: auth });
    expect(bal.json()).toMatchObject({ currency: 'TZS', held: { amount: '0' } });
    const readOnly = await keyFor(c.p, ['balance:read']);
    const denied = await app.inject({ method: 'POST', url: '/v1/messages', headers: { authorization: `Bearer ${readOnly}` }, payload: { to: '0754111222', body: 'x' } });
    expect(denied.statusCode).toBe(403);
    const bad = await app.inject({ method: 'POST', url: '/v1/messages', headers: auth, payload: { to: '0754111222' } });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().error.code).toBe('invalid_request');
    const price = await app.inject({ method: 'GET', url: '/v1/networks/price', headers: auth });
    expect(price.json().data).toHaveLength(5);
  });

  it('test keys go through the whole flow for free and never reach phones, contacts or the wallet', async () => {
    const c = await newCustomer(h, { topUp: '5000', old: true });
    const { key } = await apiKeys.createApiKey(h.ctx, c.p, { name: 'Test', scopes: [], testMode: true });
    h.sms.sent.length = 0; // drop the sign-up code
    expect(key).toMatch(/^pa_test_/);
    const auth = { authorization: `Bearer ${key}` };
    const post = (url: string, payload: object, extra = {}) => app.inject({ method: 'POST', url, headers: { ...auth, ...extra }, payload });
    const one = await post('/v1/messages', { to: '0754 111 222', body: 'Habari' }, { 'idempotency-key': 'a' });
    expect(one.statusCode).toBe(201);
    expect(one.json()).toMatchObject({ to: '+255754111222', network: 'VODACOM', status: 'delivered', test: true, price: { amount: '0' } });
    expect((await post('/v1/messages', { to: '0754 111 222', body: 'Habari' }, { 'idempotency-key': 'a' })).json().id).toBe(one.json().id);
    expect((await post('/v1/messages', { to: '0754110000', body: 'x' })).json()).toMatchObject({ status: 'failed', error_code: 'ABSENT_SUBSCRIBER' });
    expect((await post('/v1/messages', { to: '0754119999', body: 'x' })).json()).toMatchObject({ status: 'rejected' });
    expect((await app.inject({ method: 'GET', url: `/v1/messages/${one.json().id}`, headers: auth })).json()).toMatchObject({ test: true });
    const bulk = await post('/v1/messages/bulk', { to: ['0754111223', '0754111223', 'bad'], body: 'x' });
    expect(bulk.json()).toMatchObject({ recipients: 1, duplicates: 1, test: true });
    expect((await app.inject({ method: 'GET', url: `/v1/campaigns/${bulk.json().campaign_id}`, headers: auth })).json()).toMatchObject({ recipients: 1, status: 'completed' });
    expect((await app.inject({ method: 'GET', url: '/v1/messages', headers: auth })).json().data).toHaveLength(4);

    const sent = (await post('/v1/otp', { to: '0754111222' })).json();
    expect(sent).toMatchObject({ test: true, test_code: expect.stringMatching(/^\d{6}$/) });
    expect((await post('/v1/otp/verify', { id: sent.id, code: sent.test_code })).json()).toMatchObject({ verified: true, reason: null });

    expect((await app.inject({ method: 'GET', url: '/v1/balance', headers: auth })).json()).toMatchObject({ test: true, available: { amount: '1000' } });
    for (const [method, url] of [['GET', '/v1/contacts'], ['POST', '/v1/contacts'], ['GET', '/v1/groups'], ['GET', '/v1/sender-ids']] as const) {
      const r = await app.inject({ method, url, headers: auth, ...(method === 'POST' ? { payload: { phone: '0754111222' } } : {}) });
      expect(r.statusCode, url).toBe(403);
    }
    await h.drain();
    expect(h.sms.sent).toHaveLength(0);
    expect(await db.message.count({ where: { accountId: c.account.id } })).toBe(0);
    // A live key does not see sandbox data, and the two kinds of code cannot be mixed.
    const live = { authorization: `Bearer ${await keyFor(c.p)}` };
    expect((await app.inject({ method: 'GET', url: `/v1/messages/${one.json().id}`, headers: live })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/v1/otp/verify', headers: live, payload: { id: sent.id, code: sent.test_code } })).statusCode).toBe(404);
  });

  it('live verification codes: sent by SMS, never returned by the API, scope and input checked', async () => {
    const c = await newCustomer(h, { topUp: '5000', old: true });
    const auth = { authorization: `Bearer ${await keyFor(c.p)}` };
    const r = await app.inject({ method: 'POST', url: '/v1/otp', headers: auth, payload: { to: '0754111222', locale: 'sw' } });
    expect(r.statusCode).toBe(201);
    await h.drain();
    const code = h.sms.sent.at(-1)!.body.match(/\d{6}/)![0];
    expect(h.sms.sent.at(-1)!.body).toContain('Namba yako ya uthibitisho');
    expect(r.body).not.toContain(code);
    expect((await app.inject({ method: 'GET', url: `/v1/messages/${r.json().message_id}`, headers: auth })).body).not.toContain(code);
    expect((await app.inject({ method: 'POST', url: '/v1/otp', headers: auth, payload: { to: '0754111222' } })).statusCode).toBe(429);
    expect((await app.inject({ method: 'POST', url: '/v1/otp/verify', headers: auth, payload: { id: r.json().id, code: 'abc' } })).statusCode).toBe(422);
    expect((await app.inject({ method: 'POST', url: '/v1/otp/verify', headers: auth, payload: { id: r.json().id, code } })).json()).toMatchObject({ verified: true });
    const readOnly = { authorization: `Bearer ${await keyFor(c.p, ['balance:read'])}` };
    expect((await app.inject({ method: 'POST', url: '/v1/otp', headers: readOnly, payload: { to: '0754111333' } })).statusCode).toBe(403);
  });

  it('contact birthdays are set, returned and cleared as MM-DD', async () => {
    const c = await newCustomer(h);
    const auth = { authorization: `Bearer ${await keyFor(c.p)}` };
    const made = await app.inject({ method: 'POST', url: '/v1/contacts', headers: auth, payload: { phone: '0754111222', birthday: '12-25' } });
    expect(made.json()).toMatchObject({ birthday: '12-25' });
    const url = `/v1/contacts/${made.json().id}`;
    expect((await app.inject({ method: 'PATCH', url, headers: auth, payload: { first_name: 'Asha' } })).json()).toMatchObject({ birthday: '12-25' });
    expect((await app.inject({ method: 'PATCH', url, headers: auth, payload: { birthday: null } })).json()).toMatchObject({ birthday: null });
    expect((await app.inject({ method: 'PATCH', url, headers: auth, payload: { birthday: '02-31' } })).statusCode).toBe(422);
  });

  it('customer A cannot reach customer B data through any API endpoint (test 10)', async () => {
    const a = await newCustomer(h, { topUp: '10000', old: true });
    const b = await newCustomer(h, { topUp: '10000', old: true });
    const ka = { authorization: `Bearer ${await keyFor(a.p)}` };
    const kb = { authorization: `Bearer ${await keyFor(b.p)}` };
    const bContact = (await app.inject({ method: 'POST', url: '/v1/contacts', headers: kb, payload: { phone: '0713 444 555', first_name: 'Juma' } })).json();
    const bGroup = (await app.inject({ method: 'POST', url: '/v1/groups', headers: kb, payload: { name: 'VIP' } })).json();
    const bMsg = (await app.inject({ method: 'POST', url: '/v1/messages', headers: kb, payload: { to: '0754 444 555', body: 'Siri ya B' } })).json();
    await h.drain();
    const bCampaign = (await app.inject({ method: 'POST', url: '/v1/messages/bulk', headers: kb, payload: { to: ['0754 444 556'], body: 'B campaign' } })).json();
    const attempts = [
      ['GET', `/v1/messages/${bMsg.id}`],
      ['GET', `/v1/campaigns/${bCampaign.campaign_id}`],
      ['GET', `/v1/contacts/${bContact.id}`],
      ['PATCH', `/v1/contacts/${bContact.id}`, { first_name: 'Hacked' }],
      ['DELETE', `/v1/contacts/${bContact.id}`],
      ['PATCH', `/v1/groups/${bGroup.id}`, { name: 'Hacked' }],
      ['DELETE', `/v1/groups/${bGroup.id}`],
      ['POST', `/v1/groups/${bGroup.id}/members`, { contact_ids: [bContact.id] }],
    ] as const;
    for (const [method, url, payload] of attempts) {
      const r = await app.inject({ method, url, headers: ka, payload: payload as never });
      expect(r.statusCode, `${method} ${url}`).toBe(404);
    }
    const lists = await Promise.all(['/v1/messages', '/v1/contacts', '/v1/groups', '/v1/sender-ids'].map((u) => app.inject({ method: 'GET', url: u, headers: ka })));
    for (const l of lists) expect(JSON.stringify(l.json())).not.toMatch(/Juma|Siri ya B|VIP|444555/);
    expect((await db.contact.findUniqueOrThrow({ where: { id: bContact.id } })).firstName).toBe('Juma');
  });

  it('DLR, inbound and payment callbacks are stored raw and idempotent', async () => {
    const c = await newCustomer(h, { topUp: '10000', old: true });
    const key = await keyFor(c.p);
    const m = (await app.inject({ method: 'POST', url: '/v1/messages', headers: { authorization: `Bearer ${key}` }, payload: { to: '0754 222 111', body: 'x' } })).json();
    await h.drain({ dlr: false });
    const sent = await db.message.findUniqueOrThrow({ where: { id: m.id } });
    const payload = { id: sent.providerMsgId, status: 'delivered' };
    const r1 = await app.inject({ method: 'POST', url: '/callbacks/sms/mock/dlr', payload });
    const r2 = await app.inject({ method: 'POST', url: '/callbacks/sms/mock/dlr', payload });
    expect(r1.json()).toMatchObject({ ok: true, updated: 1 });
    expect(r2.json()).toMatchObject({ ok: true, duplicate: true });
    expect((await app.inject({ method: 'POST', url: '/callbacks/sms/other/dlr', payload })).statusCode).toBe(404);
    const inbound = await app.inject({ method: 'POST', url: '/callbacks/sms/mock/inbound', payload: { from: '+255754222111', to: 'PHOTOASMS', text: 'ACHA' } });
    expect(inbound.json()).toMatchObject({ ok: true, processed: 1 });
    expect(await db.suppression.count({ where: { accountId: c.account.id, phoneE164: '+255754222111' } })).toBe(1);
    const pay = await app.inject({ method: 'POST', url: '/callbacks/payments/mock', payload: { nonsense: true } });
    expect(pay.statusCode).toBe(422);
  });

  it('NextSMS callbacks keep huge message ids exact, and backup-route callbacks reach the backup provider', async () => {
    const c = await newCustomer(h, { topUp: '10000', old: true });
    const big = '28089492984101631440';
    const nextsms = new NextSmsProvider({ apiToken: 't', testMode: false, verifyToken: 'vt', fetchImpl: (async () => new Response(`{"messages":[{"to":"255754222113","status":{"groupName":"PENDING","name":"ENROUTE (SENT)"},"messageId":${big}}]}`)) as unknown as typeof fetch });
    h.ctx.sms = new FailoverSmsProvider(nextsms, h.sms);
    const key = await keyFor(c.p);
    const m = (await app.inject({ method: 'POST', url: '/v1/messages', headers: { authorization: `Bearer ${key}` }, payload: { to: '0754 222 113', body: 'x' } })).json();
    await h.drain({ dlr: false });
    expect(await db.message.findUniqueOrThrow({ where: { id: m.id } })).toMatchObject({ providerCode: 'nextsms', providerMsgId: big });
    const r = await app.inject({ method: 'POST', url: '/callbacks/sms/nextsms/dlr', headers: { 'content-type': 'application/json' }, payload: `{"token":"vt","messageId":${big},"status":"DELIVERED","id":1}` });
    expect(r.json()).toMatchObject({ ok: true, updated: 1 });
    expect((await db.message.findUniqueOrThrow({ where: { id: m.id } })).status).toBe('delivered');
    expect((await app.inject({ method: 'POST', url: '/callbacks/sms/mock/dlr', payload: { id: 'none', status: 'delivered' } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/callbacks/sms/other/dlr', payload: {} })).statusCode).toBe(404);
  });

  it('with CALLBACK_TOKEN set, callbacks without the token are refused and the token is never stored', async () => {
    const secured = await buildApp({ ctx: h.ctx, callbackToken: 't'.repeat(32) });
    const payload = { id: 'nope', status: 'delivered' };
    expect((await secured.inject({ method: 'POST', url: '/callbacks/sms/mock/dlr', payload })).statusCode).toBe(404);
    expect((await secured.inject({ method: 'POST', url: '/callbacks/sms/mock/dlr?token=wrong', payload })).statusCode).toBe(404);
    expect((await secured.inject({ method: 'POST', url: '/callbacks/payments/mock', payload: {} })).statusCode).toBe(404);
    const ok = await secured.inject({ method: 'POST', url: `/callbacks/sms/mock/dlr?token=${'t'.repeat(32)}`, payload });
    expect(ok.statusCode).toBe(200);
    const stored = await db.rawCallback.findMany({ where: { source: 'dlr:mock' } });
    expect(JSON.stringify(stored)).not.toContain('t'.repeat(32));
    await secured.close();
  });

  it('serves the OpenAPI document at /v1/docs', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/docs/json' });
    expect(r.statusCode).toBe(200);
    const spec = r.json();
    expect(spec.openapi).toBe('3.0.3');
    expect(Object.keys(spec.paths)).toEqual(expect.arrayContaining(['/v1/messages', '/v1/messages/bulk', '/v1/messages/{id}', '/v1/balance', '/v1/networks/price', '/v1/sender-ids', '/v1/contacts', '/v1/groups']));
    expect((await app.inject({ method: 'GET', url: '/health' })).json()).toMatchObject({ status: 'ok' });
  });

  it('webhook signature helper verifies and rejects old timestamps', () => {
    const body = '{"a":1}';
    const t = Math.floor(Date.now() / 1000);
    const sig = webhooks.signPayload('whsec_x', body, t);
    expect(webhooks.verifySignature('whsec_x', body, sig)).toBe(true);
    expect(webhooks.verifySignature('whsec_x', body, webhooks.signPayload('whsec_x', body, t - 3600))).toBe(false);
  });
});
