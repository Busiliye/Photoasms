import { describe, expect, it } from 'vitest';
import { AfricasTalkingProvider } from '../src';

function fakeFetch(handler: (url: string, init?: RequestInit) => { status: number; json: unknown }) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const r = handler(url, init);
    return new Response(JSON.stringify(r.json), { status: r.status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { f, calls };
}

const msg = (id: string, to: string) => ({ messageId: id, to, from: 'MYSHOP', body: 'Habari', network: null });

describe("Africa's Talking adapter (offline, fake HTTP)", () => {
  it('sends one request per identical body and maps per-recipient status codes', async () => {
    const { f, calls } = fakeFetch(() => ({
      status: 201,
      json: { SMSMessageData: { Message: 'Sent to 2/3', Recipients: [
        { number: '+255754000011', statusCode: 101, status: 'Success', messageId: 'ATX1', cost: 'TZS 20' },
        { number: '+255754000012', statusCode: 406, status: 'UserInBlacklist', messageId: 'None' },
        { number: '+255754000013', statusCode: 500, status: 'InternalServerError', messageId: 'None' },
      ] } },
    }));
    const p = new AfricasTalkingProvider({ username: 'u', apiKey: 'k', sandbox: false, fetchImpl: f });
    const r = await p.send([msg('a', '+255754000011'), msg('b', '+255754000012'), msg('c', '+255754000013')]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://api.africastalking.com/version1/messaging');
    const form = new URLSearchParams(String(calls[0]!.init!.body));
    expect(form.get('to')).toBe('+255754000011,+255754000012,+255754000013');
    expect(form.get('from')).toBe('MYSHOP');
    expect(form.get('bulkSMSMode')).toBe('1');
    expect((calls[0]!.init!.headers as Record<string, string>).apiKey).toBe('k');
    expect(r[0]).toMatchObject({ ok: true, providerMessageId: 'ATX1' });
    expect(r[1]).toMatchObject({ ok: false, temporary: false, providerError: false });
    expect(r[2]).toMatchObject({ ok: false, temporary: true, providerError: true });
  });

  it('treats HTTP 5xx and network errors as temporary provider faults', async () => {
    const p = new AfricasTalkingProvider({ username: 'u', apiKey: 'k', sandbox: true, fetchImpl: fakeFetch(() => ({ status: 503, json: {} })).f });
    expect((await p.send([msg('a', '+255754000011')]))[0]).toMatchObject({ ok: false, temporary: true, errorCode: 'HTTP_503' });
    const broken = (async () => { throw new Error('down'); }) as unknown as typeof fetch;
    const p2 = new AfricasTalkingProvider({ username: 'u', apiKey: 'k', sandbox: true, fetchImpl: broken });
    expect((await p2.send([msg('a', '+255754000011')]))[0]).toMatchObject({ ok: false, temporary: true, errorCode: 'NETWORK_ERROR' });
  });

  it('parses delivery reports and separates subscriber faults from provider faults', () => {
    const p = new AfricasTalkingProvider({ username: 'u', apiKey: 'k', sandbox: true });
    const raw = (body: string) => ({ headers: {}, body, receivedAt: new Date() }) as never;
    expect(p.parseDeliveryReport(raw('id=ATX1&status=Success&phoneNumber=%2B255754000011'))[0]).toMatchObject({ providerMessageId: 'ATX1', status: 'delivered' });
    expect(p.parseDeliveryReport(raw('id=ATX2&status=Failed&failureReason=UserIsInactive'))[0]).toMatchObject({ status: 'failed', providerFault: false });
    expect(p.parseDeliveryReport(raw('id=ATX3&status=Rejected&failureReason=DeliveryFailure'))[0]).toMatchObject({ status: 'rejected', providerFault: true });
    expect(p.parseDeliveryReport(raw('nothing=here'))).toEqual([]);
  });

  it('parses inbound SMS and the account balance', async () => {
    const p = new AfricasTalkingProvider({ username: 'u', apiKey: 'k', sandbox: true, fetchImpl: fakeFetch(() => ({ status: 200, json: { UserData: { balance: 'TZS 15230.50' } } })).f });
    const inb = p.parseInbound({ headers: {}, body: 'from=%2B255754000011&to=15678&text=SIMAMA&id=IN1', receivedAt: new Date() } as never);
    expect(inb[0]).toMatchObject({ from: '+255754000011', body: 'SIMAMA' });
    expect(await p.getBalance()).toEqual({ amountMicros: 15_230_500_000n, currency: 'TZS' });
  });
});
