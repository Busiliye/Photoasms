import { randomUUID } from 'node:crypto';
import type { PaymentProvider, PaymentState, PaymentUpdate, PushRequest, PushResult, RawCallback } from '../types';

/**
 * MockPayment: simulates a mobile-money USSD push and the provider's callback.
 * Payer number tails (last 4 digits):
 *   ...1111 → payer declines / fails
 *   ...2222 → timeout: no callback ever arrives (reconciliation handles it)
 *   ...3333 → success, and the callback is delivered twice (duplicate)
 *   ...4444 → success, delivered late (after `lateDelayMs`)
 *   others  → success
 */
export interface MockPaymentOptions {
  callbackSink?: (raw: RawCallback) => Promise<void> | void;
  delayMs?: number;
  lateDelayMs?: number;
}

export class MockPayment implements PaymentProvider {
  readonly code = 'mock';
  private readonly states = new Map<string, PaymentState>();
  constructor(private readonly opts: MockPaymentOptions = {}) {}

  async initiatePush(req: PushRequest): Promise<PushResult> {
    if (req.amountMicros <= 0n) return { ok: false, error: 'INVALID_AMOUNT' };
    const providerRef = `mockpay-${randomUUID()}`;
    this.states.set(req.reference, 'pending');
    const tail = req.msisdn.slice(-4);
    if (tail === '2222') return { ok: true, providerRef };
    const status: PaymentState = tail === '1111' ? 'failed' : 'succeeded';
    const raw = (): RawCallback => ({
      headers: {},
      body: { reference: req.reference, providerRef, status, amount: req.amountMicros.toString(), currency: req.currency, eventId: `${providerRef}:${status}`, reason: status === 'failed' ? 'PAYER_DECLINED' : undefined },
    });
    const fire = (ms: number) => {
      const run = () => {
        this.states.set(req.reference, status);
        void Promise.resolve(this.opts.callbackSink?.(raw())).catch(() => undefined);
      };
      if (ms > 0) setTimeout(run, ms);
      else queueMicrotask(run);
    };
    const d = this.opts.delayMs ?? 0;
    if (tail === '4444') fire(this.opts.lateDelayMs ?? 5000);
    else fire(d);
    if (tail === '3333') fire(d + 10);
    return { ok: true, providerRef };
  }

  handleCallback(raw: RawCallback): PaymentUpdate {
    const b = raw.body as { reference: string; providerRef?: string; status: PaymentState; amount?: string; currency?: 'TZS' | 'USD'; eventId: string; reason?: string };
    if (!b?.reference || !b.status || !b.eventId) throw new Error('Malformed mock payment callback');
    return { reference: b.reference, status: b.status, providerRef: b.providerRef, amountMicros: b.amount ? BigInt(b.amount) : undefined, currency: b.currency, eventId: b.eventId, reason: b.reason };
  }

  async checkStatus(reference: string): Promise<PaymentState> {
    return this.states.get(reference) ?? 'pending';
  }

  async refund(): Promise<{ ok: boolean; error?: string }> {
    return { ok: true };
  }
}
