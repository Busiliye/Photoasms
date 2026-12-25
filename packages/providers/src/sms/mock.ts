import { randomUUID } from 'node:crypto';
import type { NetworkCode } from '@photoasms/core';
import type { DeliveryUpdate, InboundSms, OutboundSms, ProviderBalance, RawCallback, SmsProvider, SubmitResult } from '../types';

/**
 * MockProvider: behaves like a real upstream without sending anything.
 *
 * Deterministic test numbers (last 4 digits):
 *   ...9999 → rejected at submission (permanent, provider fault: refundable)
 *   ...9998 → temporary submission error (retry with backoff)
 *   ...9997 → accepted but no delivery report ever arrives (becomes "expired")
 *   ...0000 → accepted, then delivery fails (handset/subscriber fault: not refundable under D3)
 *   ...0001 → accepted, then fails because of a route error (provider fault: refundable)
 * Other numbers are delivered, subject to the optional per-network delivery rate.
 */
export interface MockOptions {
  /** Called with a raw DLR callback, as if the provider had POSTed it to us. */
  dlrSink?: (raw: RawCallback) => Promise<void> | void;
  dlrDelayMs?: number;
  /** Probability (0..1) that a normal number is delivered, per network. Default 1. */
  deliveryRates?: Partial<Record<NetworkCode, number>>;
  costMicros?: bigint;
  random?: () => number;
}

export class MockProvider implements SmsProvider {
  readonly code = 'mock';
  readonly sent: OutboundSms[] = [];
  private readonly statuses = new Map<string, DeliveryUpdate>();
  constructor(private readonly opts: MockOptions = {}) {}

  async send(batch: OutboundSms[]): Promise<SubmitResult[]> {
    const results: SubmitResult[] = [];
    for (const m of batch) {
      const tail = m.to.slice(-4);
      if (tail === '9999') {
        results.push({ messageId: m.messageId, ok: false, temporary: false, errorCode: 'MOCK_REJECTED', providerError: true });
        continue;
      }
      if (tail === '9998') {
        results.push({ messageId: m.messageId, ok: false, temporary: true, errorCode: 'MOCK_TEMPORARY' });
        continue;
      }
      const providerMessageId = `mock-${randomUUID()}`;
      this.sent.push(m);
      results.push({ messageId: m.messageId, ok: true, providerMessageId, costMicros: this.opts.costMicros });
      if (tail === '9997') continue; // never reports
      let update: DeliveryUpdate;
      if (tail === '0000') update = { providerMessageId, status: 'failed', errorCode: 'ABSENT_SUBSCRIBER', providerFault: false };
      else if (tail === '0001') update = { providerMessageId, status: 'failed', errorCode: 'ROUTE_ERROR', providerFault: true };
      else {
        const rate = (m.network && this.opts.deliveryRates?.[m.network]) ?? 1;
        const r = (this.opts.random ?? Math.random)();
        update = r < rate ? { providerMessageId, status: 'delivered' } : { providerMessageId, status: 'failed', errorCode: 'DELIVERY_FAILURE', providerFault: false };
      }
      this.statuses.set(providerMessageId, update);
      if (this.opts.dlrSink) {
        const raw: RawCallback = { headers: {}, body: { id: providerMessageId, status: update.status, errorCode: update.errorCode, providerFault: update.providerFault } };
        const fire = () => void Promise.resolve(this.opts.dlrSink!(raw)).catch(() => undefined);
        if (this.opts.dlrDelayMs && this.opts.dlrDelayMs > 0) setTimeout(fire, this.opts.dlrDelayMs);
        else queueMicrotask(fire);
      }
    }
    return results;
  }

  async getStatus(providerMessageId: string): Promise<DeliveryUpdate | null> {
    return this.statuses.get(providerMessageId) ?? null;
  }

  parseDeliveryReport(raw: RawCallback): DeliveryUpdate[] {
    const b = raw.body as { id?: string; status?: string; errorCode?: string; providerFault?: boolean };
    if (!b?.id || !b.status) return [];
    const allowed = ['sent', 'delivered', 'failed', 'rejected', 'expired'] as const;
    const status = allowed.find((s) => s === b.status);
    if (!status) return [];
    return [{ providerMessageId: b.id, status, errorCode: b.errorCode, providerFault: b.providerFault }];
  }

  parseInbound(raw: RawCallback): InboundSms[] {
    const b = raw.body as { from?: string; to?: string; text?: string; id?: string };
    if (!b?.from || !b.text) return [];
    return [{ from: b.from, to: b.to ?? '', body: b.text, providerMessageId: b.id }];
  }

  /** Builds the raw callback a real provider would send for an inbound reply. */
  static inboundCallback(from: string, to: string, text: string): RawCallback {
    return { headers: {}, body: { from, to, text, id: `mock-in-${randomUUID()}` } };
  }

  async getBalance(): Promise<ProviderBalance | null> {
    return { amountMicros: 1_000_000_000_000n, currency: 'TZS' };
  }
}
