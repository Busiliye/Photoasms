import { describe, expect, it } from 'vitest';
import { FailoverSmsProvider, MockProvider, NextSmsProvider, parseJsonKeepBigInts, type OutboundSms, type SmsProvider, type SubmitResult } from '../src';

function fakeFetch(handler: (url: string, init?: RequestInit) => { status: number; text: string }) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const r = handler(url, init);
    return new Response(r.text, { status: r.status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { f, calls };
}

const msg = (id: string, to: string): OutboundSms => ({ messageId: id, to, from: 'MYSHOP', body: 'Habari', network: null });

// Shaped like the send response in the NextSMS API docs; message ids are larger than a JS number can hold.
const SEND_RESPONSE = `{"messages":[
 {"to":"255754000011","status":{"groupId":18,"groupName":"PENDING","id":51,"name":"ENROUTE (SENT)","description":"Message sent to next instance"},"messageId":28089492984101631440,"smsCount":1,"price":16},
 {"to":"255754000012","status":{"groupId":19,"groupName":"REJECTED","id":69,"name":"REJECTED_INVALID_DESTINATION","description":"Invalid destination"}},
 {"to":"255754000013","status":{"groupId":19,"groupName":"REJECTED","id":57,"name":"FAILED_NOT_ENOUGH_CREDITS","description":"Not enough credits"}},
 {"to":"255754000014","status":{"groupId":19,"groupName":"REJECTED","id":12,"name":"REJECTED_SENDER","description":"Sender not allowed"}}
]}`;

describe('NextSMS adapter (offline, fake HTTP)', () => {
  it('keeps very large message ids exact', () => {
    expect(parseJsonKeepBigInts('{"messageId":28089492984101631440,"n":5}')).toEqual({ messageId: '28089492984101631440', n: 5 });
  });

  it('sends one bearer-authenticated JSON request per identical body and maps each recipient', async () => {
    const { f, calls } = fakeFetch(() => ({ status: 200, text: SEND_RESPONSE }));
    const p = new NextSmsProvider({ apiToken: 'tok', testMode: false, fetchImpl: f });
    const r = await p.send([msg('a', '+255754000011'), msg('b', '+255754000012'), msg('c', '+255754000013'), msg('d', '+255754000014')]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://messaging-service.co.tz/api/sms/v2/text/single');
    const headers = calls[0]!.init!.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer tok');
    const body = JSON.parse(String(calls[0]!.init!.body));
    expect(body).toMatchObject({ from: 'MYSHOP', text: 'Habari', to: ['255754000011', '255754000012', '255754000013', '255754000014'] });
    expect(body.reference).toBe('a');
    expect(r[0]).toEqual({ messageId: 'a', ok: true, providerMessageId: '28089492984101631440' });
    expect(r[1]).toMatchObject({ ok: false, temporary: false, providerError: false, errorCode: 'NEXTSMS_REJECTED_INVALID_DESTINATION' });
    expect(r[2]).toMatchObject({ ok: false, temporary: true, providerError: true });
    expect(r[3]).toMatchObject({ ok: false, temporary: false, providerError: true });
  });

  it('uses the test endpoint in test mode and treats 5xx and network errors as temporary', async () => {
    const { f, calls } = fakeFetch(() => ({ status: 503, text: '{}' }));
    const p = new NextSmsProvider({ apiToken: 't', testMode: true, fetchImpl: f });
    expect((await p.send([msg('a', '+255754000011')]))[0]).toMatchObject({ ok: false, temporary: true, errorCode: 'HTTP_503' });
    expect(calls[0]!.url).toBe('https://messaging-service.co.tz/api/sms/v2/test/text/single');
    const p401 = new NextSmsProvider({ apiToken: 't', testMode: false, fetchImpl: fakeFetch(() => ({ status: 401, text: '{"success":false}' })).f });
    expect((await p401.send([msg('a', '+255754000011')]))[0]).toMatchObject({ ok: false, temporary: false, providerError: true, errorCode: 'HTTP_401' });
    const broken = (async () => { throw new Error('down'); }) as unknown as typeof fetch;
    expect((await new NextSmsProvider({ apiToken: 't', testMode: false, fetchImpl: broken }).send([msg('a', '+255754000011')]))[0]).toMatchObject({ temporary: true, errorCode: 'NETWORK_ERROR' });
  });

  it('parses delivery callbacks, checks the verify token and separates subscriber faults', () => {
    const p = new NextSmsProvider({ apiToken: 't', testMode: false, verifyToken: 'vt' });
    const raw = (body: unknown) => ({ headers: {}, body }) as never;
    expect(p.parseDeliveryReport(raw({ token: 'vt', messageId: '28089492984101631440', status: 'DELIVERED' }))[0]).toMatchObject({ providerMessageId: '28089492984101631440', status: 'delivered' });
    expect(p.parseDeliveryReport(raw({ token: 'vt', messageId: '1', status: 'UNDELIVERABLE' }))[0]).toMatchObject({ status: 'failed', providerFault: false });
    expect(p.parseDeliveryReport(raw({ token: 'vt', messageId: '2', status: 'REJECTED_NETWORK' }))[0]).toMatchObject({ status: 'rejected', providerFault: true });
    expect(p.parseDeliveryReport(raw({ token: 'vt', messageId: '3', status: 'EXPIRED' }))[0]).toMatchObject({ status: 'expired' });
    expect(p.parseDeliveryReport(raw({ token: 'wrong', messageId: '1', status: 'DELIVERED' }))).toEqual([]);
    expect(p.parseDeliveryReport(raw({ token: 'vt', nothing: 'here' }))).toEqual([]);
  });

  it('pulls a missed report and reads the balance', async () => {
    const { f, calls } = fakeFetch((url) => url.includes('/reports')
      ? { status: 200, text: '{"results":[{"messageId":28089492984101631440,"status":{"groupName":"DELIVERED","name":"DELIVERED"},"doneAt":"2026-12-29T10:00:00Z"}]}' }
      : { status: 200, text: '{"sms_balance":15230.5,"type":"price"}' });
    const p = new NextSmsProvider({ apiToken: 't', testMode: false, fetchImpl: f });
    expect(await p.getStatus('28089492984101631440')).toMatchObject({ status: 'delivered', providerMessageId: '28089492984101631440' });
    expect(calls[0]!.url).toBe('https://messaging-service.co.tz/api/v2/reports?messageId=28089492984101631440');
    expect(await p.getBalance()).toEqual({ amountMicros: 15_230_500_000n, currency: 'TZS' });
  });
});

describe('Main route with a backup', () => {
  class Scripted implements SmsProvider {
    sent: string[] = [];
    constructor(readonly code: string, private readonly answer: (m: OutboundSms) => SubmitResult) {}
    async send(b: OutboundSms[]) { this.sent.push(...b.map((m) => m.messageId)); return b.map(this.answer); }
    async getStatus() { return null; }
    parseDeliveryReport() { return []; }
    parseInbound() { return []; }
    async getBalance() { return null; }
  }

  it('sends through the backup only what the main route could not take for its own reasons', async () => {
    const main = new Scripted('nextsms', (m) =>
      m.messageId === 'ok' ? { messageId: m.messageId, ok: true, providerMessageId: 'N1' }
      : m.messageId === 'outage' ? { messageId: m.messageId, ok: false, temporary: true, errorCode: 'HTTP_503', providerError: true }
      : { messageId: m.messageId, ok: false, temporary: false, errorCode: 'NEXTSMS_REJECTED_DND', providerError: false });
    const backup = new Scripted('africastalking', (m) => ({ messageId: m.messageId, ok: true, providerMessageId: `AT-${m.messageId}` }));
    const p = new FailoverSmsProvider(main, backup);
    const r = await p.send([msg('ok', '+255754000011'), msg('outage', '+255754000012'), msg('dnd', '+255754000013')]);
    expect(backup.sent).toEqual(['outage']);
    expect(r[0]).toMatchObject({ ok: true, providerCode: 'nextsms', providerMessageId: 'N1' });
    expect(r[1]).toMatchObject({ ok: true, providerCode: 'africastalking', providerMessageId: 'AT-outage' });
    expect(r[2]).toMatchObject({ ok: false, errorCode: 'NEXTSMS_REJECTED_DND' });
    expect(p.code).toBe('nextsms');
    expect(p.route('africastalking')).toBe(backup);
    expect(p.route('other')).toBeUndefined();
  });

  it('refuses the same provider as main and backup', () => {
    expect(() => new FailoverSmsProvider(new MockProvider({}), new MockProvider({}))).toThrow(/must differ/);
  });
});
