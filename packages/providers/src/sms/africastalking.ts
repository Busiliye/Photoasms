import type { DeliveryState, DeliveryUpdate, InboundSms, OutboundSms, ProviderBalance, RawCallback, SmsProvider, SubmitResult } from '../types';

/**
 * Africa's Talking SMS adapter, written from AT's public API documentation.
 * VERIFY against the current docs before going live (endpoints, status codes, callback fields).
 *  - Send:     POST {base}/version1/messaging  (form: username, to, message, from) header apiKey
 *  - Balance:  GET  {base}/version1/user?username=...
 *  - DLR and inbound callbacks are form-encoded POSTs to URLs you set in the AT dashboard.
 */
export interface AfricasTalkingOptions {
  username: string;
  apiKey: string;
  sandbox: boolean;
  fetchImpl?: typeof fetch;
}

const SUBMIT_OK = new Set([100, 101, 102]);
/** Submission codes that are temporary (retry): 500 internal, 501 gateway, 405 insufficient balance on our upstream account. */
const SUBMIT_TEMPORARY = new Set([405, 500, 501]);
/** Codes where the failure is on the provider or route side (refundable under D3). */
const SUBMIT_PROVIDER_FAULT = new Set([401, 405, 407, 500, 501, 502]);

const DLR_FINAL: Record<string, DeliveryState> = {
  Success: 'delivered',
  Sent: 'sent',
  Submitted: 'sent',
  Buffered: 'sent',
  Rejected: 'rejected',
  Failed: 'failed',
  AbsentSubscriber: 'failed',
  Expired: 'expired',
};
/** failureReason values that are the subscriber's side, not the provider's. */
const SUBSCRIBER_FAULTS = new Set(['UserIsInactive', 'UserInBlackList', 'UserAccountSuspended', 'NotNetworkSubcriber', 'UserNotSubscribedToProduct', 'UserDoesNotExist', 'DoNotDisturbRejection', 'AbsentSubscriber']);

export class AfricasTalkingProvider implements SmsProvider {
  readonly code = 'africastalking';
  private readonly base: string;
  private readonly fetchImpl: typeof fetch;
  constructor(private readonly opts: AfricasTalkingOptions) {
    this.base = opts.sandbox ? 'https://api.sandbox.africastalking.com' : 'https://api.africastalking.com';
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  private headers(): Record<string, string> {
    return { apiKey: this.opts.apiKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' };
  }

  async send(batch: OutboundSms[]): Promise<SubmitResult[]> {
    // Group identical (from, body) so one request can carry many recipients.
    const groups = new Map<string, OutboundSms[]>();
    for (const m of batch) {
      const k = `${m.from}\u0000${m.body}`;
      groups.set(k, [...(groups.get(k) ?? []), m]);
    }
    const results: SubmitResult[] = [];
    for (const msgs of groups.values()) {
      const first = msgs[0]!;
      const form = new URLSearchParams({ username: this.opts.username, to: msgs.map((m) => m.to).join(','), message: first.body, from: first.from });
      let json: { SMSMessageData?: { Recipients?: { number: string; statusCode: number; status: string; messageId: string; cost?: string }[] } };
      try {
        const res = await this.fetchImpl(`${this.base}/version1/messaging`, { method: 'POST', headers: this.headers(), body: form });
        if (!res.ok) {
          const temporary = res.status >= 500 || res.status === 429;
          for (const m of msgs) results.push({ messageId: m.messageId, ok: false, temporary, errorCode: `HTTP_${res.status}`, providerError: true });
          continue;
        }
        json = (await res.json()) as typeof json;
      } catch {
        for (const m of msgs) results.push({ messageId: m.messageId, ok: false, temporary: true, errorCode: 'NETWORK_ERROR', providerError: true });
        continue;
      }
      const byNumber = new Map((json.SMSMessageData?.Recipients ?? []).map((r) => [r.number, r]));
      for (const m of msgs) {
        const r = byNumber.get(m.to);
        if (!r) {
          results.push({ messageId: m.messageId, ok: false, temporary: true, errorCode: 'NO_RECIPIENT_RESULT', providerError: true });
        } else if (SUBMIT_OK.has(r.statusCode)) {
          results.push({ messageId: m.messageId, ok: true, providerMessageId: r.messageId });
        } else {
          results.push({ messageId: m.messageId, ok: false, temporary: SUBMIT_TEMPORARY.has(r.statusCode), errorCode: `AT_${r.statusCode}_${r.status}`, providerError: SUBMIT_PROVIDER_FAULT.has(r.statusCode) });
        }
      }
    }
    return results;
  }

  async getStatus(): Promise<DeliveryUpdate | null> {
    // AT reports status via callbacks; there is no per-message status query in the v1 messaging API.
    return null;
  }

  private body(raw: RawCallback): Record<string, string> {
    if (typeof raw.body === 'string') return Object.fromEntries(new URLSearchParams(raw.body));
    return (raw.body ?? {}) as Record<string, string>;
  }

  parseDeliveryReport(raw: RawCallback): DeliveryUpdate[] {
    const b = this.body(raw);
    if (!b.id || !b.status) return [];
    const status = DLR_FINAL[b.status];
    if (!status) return [];
    const reason = b.failureReason;
    return [{
      providerMessageId: b.id,
      status,
      errorCode: reason || (status === 'delivered' ? undefined : b.status),
      providerFault: status === 'failed' || status === 'rejected' ? !(reason && SUBSCRIBER_FAULTS.has(reason)) && b.status !== 'AbsentSubscriber' : undefined,
    }];
  }

  parseInbound(raw: RawCallback): InboundSms[] {
    const b = this.body(raw);
    if (!b.from || b.text === undefined) return [];
    return [{ from: b.from, to: b.to ?? '', body: b.text, providerMessageId: b.id, at: b.date ? new Date(b.date) : undefined }];
  }

  async getBalance(): Promise<ProviderBalance | null> {
    const res = await this.fetchImpl(`${this.base}/version1/user?username=${encodeURIComponent(this.opts.username)}`, { headers: { apiKey: this.opts.apiKey, Accept: 'application/json' } });
    if (!res.ok) return null;
    const json = (await res.json()) as { UserData?: { balance?: string } };
    const m = /^([A-Z]{3})\s+(-?\d+(?:\.\d+)?)$/.exec(json.UserData?.balance ?? '');
    if (!m) return null;
    const [whole, frac = ''] = m[2]!.split('.');
    const micros = BigInt(whole!) * 1_000_000n + BigInt(frac.padEnd(6, '0').slice(0, 6)) * (whole!.startsWith('-') ? -1n : 1n);
    return { amountMicros: micros, currency: m[1]! };
  }
}
