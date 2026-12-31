import { describe, expect, it } from 'vitest';
import { ClickPesaProvider, mapClickPesaStatus } from '../src';

function fakeFetch(handler: (url: string, init?: RequestInit) => { status: number; body: unknown }) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const r = handler(url, init);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { f, calls };
}
const TOKEN = { status: 200, body: { success: true, token: 'Bearer jwt-1' } };
const hdr = (init: RequestInit | undefined, k: string) => (init?.headers as Record<string, string>)[k];

describe('ClickPesa adapter (offline, fake HTTP)', () => {
  it('gets a token with client-id and api-key, then sends a USSD push with the documented body', async () => {
    const { f, calls } = fakeFetch((url) => (url.endsWith('/generate-token') ? TOKEN : { status: 200, body: { id: 'cp-9', status: 'PROCESSING', orderReference: 'PAABC123' } }));
    const p = new ClickPesaProvider({ clientId: 'cid', apiKey: 'key', fetchImpl: f });
    const r = await p.initiatePush({ amountMicros: 10_000_000_000n, currency: 'TZS', msisdn: '+255752000001', reference: 'PAABC123', walletProvider: 'mpesa' });
    expect(r).toEqual({ ok: true, providerRef: 'cp-9' });
    expect(hdr(calls[0]!.init, 'client-id')).toBe('cid');
    expect(hdr(calls[0]!.init, 'api-key')).toBe('key');
    expect(calls[1]!.url).toBe('https://api.clickpesa.com/third-parties/payments/initiate-ussd-push-request');
    expect(hdr(calls[1]!.init, 'Authorization')).toBe('Bearer jwt-1'); // not "Bearer Bearer"
    expect(JSON.parse(String(calls[1]!.init!.body))).toEqual({ amount: '10000', currency: 'TZS', orderReference: 'PAABC123', phoneNumber: '255752000001' });
  });

  it('reuses the token, and renews it once when ClickPesa answers 401', async () => {
    let pushes = 0;
    const { f, calls } = fakeFetch((url) => {
      if (url.endsWith('/generate-token')) return TOKEN;
      pushes++;
      return pushes === 2 ? { status: 401, body: { message: 'expired' } } : { status: 200, body: { id: `cp-${pushes}`, status: 'PROCESSING' } };
    });
    const p = new ClickPesaProvider({ clientId: 'cid', apiKey: 'key', fetchImpl: f });
    const req = { amountMicros: 1_000_000_000n, currency: 'TZS' as const, msisdn: '+255752000001', reference: 'PA1' };
    await p.initiatePush(req);
    const second = await p.initiatePush({ ...req, reference: 'PA2' });
    expect(second.ok).toBe(true);
    expect(calls.filter((c) => c.url.endsWith('/generate-token'))).toHaveLength(2);
  });

  it('reports refusals and rejects USD or bad references before calling ClickPesa', async () => {
    const { f, calls } = fakeFetch((url) => (url.endsWith('/generate-token') ? TOKEN : { status: 409, body: { message: 'Order reference already used' } }));
    const p = new ClickPesaProvider({ clientId: 'cid', apiKey: 'key', fetchImpl: f });
    expect(await p.initiatePush({ amountMicros: 1n, currency: 'TZS', msisdn: '+255752000001', reference: 'PA1' })).toEqual({ ok: false, error: 'Order reference already used' });
    const n = calls.length;
    expect((await p.initiatePush({ amountMicros: 1n, currency: 'USD', msisdn: '+255752000001', reference: 'PA1' })).ok).toBe(false);
    expect((await p.initiatePush({ amountMicros: 1n, currency: 'TZS', msisdn: '+255752000001', reference: 'PA-1_with-symbols' })).ok).toBe(false);
    expect(calls.length).toBe(n);
  });

  it('a webhook is confirmed with ClickPesa: the status and amount come from the API, not the webhook body', async () => {
    const { f, calls } = fakeFetch((url) => (url.endsWith('/generate-token') ? TOKEN : { status: 200, body: [{ id: 'cp-9', status: 'SUCCESS', orderReference: 'PAABC123', collectedAmount: 10000, collectedCurrency: 'TZS', paymentReference: 'MP123' }] }));
    const p = new ClickPesaProvider({ clientId: 'cid', apiKey: 'key', fetchImpl: f });
    // The body claims a different amount; it is ignored.
    const u = await p.handleCallback({ headers: {}, body: { event: 'PAYMENT RECEIVED', data: { orderReference: 'PAABC123', collectedAmount: 999999 } } });
    expect(calls.at(-1)!.url).toBe('https://api.clickpesa.com/third-parties/payments/PAABC123');
    expect(u).toMatchObject({ reference: 'PAABC123', status: 'succeeded', amountMicros: 10_000_000_000n, providerRef: 'MP123', eventId: 'PAABC123:succeeded' });
  });

  it('a webhook for a payment ClickPesa does not know, or without a reference, is rejected', async () => {
    const { f } = fakeFetch((url) => (url.endsWith('/generate-token') ? TOKEN : { status: 404, body: { message: 'Invalid or missing payment: PAX' } }));
    const p = new ClickPesaProvider({ clientId: 'cid', apiKey: 'key', fetchImpl: f });
    await expect(p.handleCallback({ headers: {}, body: { data: { orderReference: 'PAX' } } })).rejects.toThrow(/no payment/);
    await expect(p.handleCallback({ headers: {}, body: { hello: 1 } })).rejects.toThrow(/no order reference/);
  });

  it('maps ClickPesa statuses and answers status checks', async () => {
    expect(['SUCCESS', 'SETTLED', 'FAILED', 'PROCESSING', 'PENDING', undefined].map(mapClickPesaStatus)).toEqual(['succeeded', 'succeeded', 'failed', 'pending', 'pending', 'pending']);
    const { f } = fakeFetch((url) => (url.endsWith('/generate-token') ? TOKEN : { status: 200, body: [{ status: 'FAILED', message: 'Insufficient balance' }] }));
    expect(await new ClickPesaProvider({ clientId: 'c', apiKey: 'k', fetchImpl: f }).checkStatus('PA1')).toBe('failed');
  });
});
