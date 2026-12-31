import { describe, expect, it } from 'vitest';
import { FailoverPaymentProvider, failedBeforeSending, type PaymentProvider, type PushResult } from '../src';

function fake(code: string, result: PushResult): PaymentProvider & { pushes: number } {
  return {
    code,
    pushes: 0,
    async initiatePush() {
      this.pushes++;
      return result;
    },
    handleCallback: () => ({ reference: `from-${code}`, status: 'succeeded', eventId: code }),
    checkStatus: async () => (code === 'b' ? 'succeeded' : 'pending'),
  };
}
const req = { amountMicros: 1_000_000_000n, currency: 'TZS', msisdn: '+255752000001', reference: 'PA1' } as const;

describe('payment failover', () => {
  it('uses the main provider when it works and says which one took the payment', async () => {
    const a = fake('a', { ok: true, providerRef: 'r1' }), b = fake('b', { ok: true });
    expect(await new FailoverPaymentProvider(a, b).initiatePush(req)).toEqual({ ok: true, providerRef: 'r1', providerCode: 'a' });
    expect(b.pushes).toBe(0);
  });

  it('switches to the backup only when the main provider certainly never got the request', async () => {
    const a = fake('a', { ok: false, error: 'connect timeout', notSent: true }), b = fake('b', { ok: true, providerRef: 'r2' });
    expect(await new FailoverPaymentProvider(a, b).initiatePush(req)).toEqual({ ok: true, providerRef: 'r2', providerCode: 'b' });
  });

  it('never tries the backup after the main provider may have sent a PIN prompt (no double charge)', async () => {
    const a = fake('a', { ok: false, error: 'AzamPay did not answer in time' }), b = fake('b', { ok: true });
    expect(await new FailoverPaymentProvider(a, b).initiatePush(req)).toMatchObject({ ok: false });
    expect(b.pushes).toBe(0);
  });

  it('reports both errors when both fail', async () => {
    const a = fake('a', { ok: false, error: 'down', notSent: true }), b = fake('b', { ok: false, error: 'also down', notSent: true });
    expect(await new FailoverPaymentProvider(a, b).initiatePush(req)).toEqual({ ok: false, error: 'a: down; b: also down', notSent: true });
  });

  it('routes callbacks and status checks to the provider that took the payment', async () => {
    const f = new FailoverPaymentProvider(fake('a', { ok: true }), fake('b', { ok: true }));
    expect(f.code).toBe('a');
    expect(await f.route('b')!.checkStatus('PA1')).toBe('succeeded');
    expect(await f.route('b')!.handleCallback({ headers: {}, body: {} })).toMatchObject({ reference: 'from-b' });
    expect(f.route('zzz')).toBeUndefined();
  });

  it('treats only connection failures as "not sent"', () => {
    expect(failedBeforeSending(Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } }))).toBe(true);
    expect(failedBeforeSending(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }))).toBe(true);
    expect(failedBeforeSending(Object.assign(new Error('timeout'), { name: 'TimeoutError' }))).toBe(false);
    expect(failedBeforeSending(Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_SOCKET' } }))).toBe(false);
  });
});
