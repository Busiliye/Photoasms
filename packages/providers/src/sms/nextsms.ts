import type { DeliveryState, DeliveryUpdate, InboundSms, OutboundSms, ProviderBalance, RawCallback, SmsProvider, SubmitResult } from '../types';

/**
 * NextSMS (Tanzania) adapter, written from the public API documentation at https://nextsms.co.tz/api-docs
 * (read 2026-12-29). VERIFY against the current docs and a test-mode send before going live.
 *  - Auth:      Authorization: Bearer <API token>  (Customer Profile → Customization → API Keys)
 *  - Send:      POST {base}/api/sms/v2/text/single  { from, to: string[], text, reference }
 *  - Test mode: POST {base}/api/sms/v2/test/text/single  (same body; nothing is sent or charged)
 *  - Reports:   GET  {base}/api/v2/reports?messageId=...
 *  - Balance:   GET  {base}/api/v2/balance
 *  - DLR callback: JSON POST { token, messageId, status, id } to the URL set under Customization → Webhooks.
 *    NextSMS does not retry callbacks, so the worker can also pull reports with getStatus().
 * Numbers are sent as 255XXXXXXXXX (no "+"). Message ids are very large integers: always handled as strings.
 */
export interface NextSmsOptions {
  apiToken: string;
  /** Use NextSMS test endpoints: requests are validated but nothing is sent or charged. */
  testMode: boolean;
  /** The "Verify Token" set with the delivery webhook; callbacks carrying another token are ignored. */
  verifyToken?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

interface NsStatus { groupId?: number; groupName?: string; id?: number; name?: string; description?: string }
interface NsMessage { to?: string | number; status?: NsStatus; messageId?: string | number; smsCount?: number; price?: number }

/** Status ids from the NextSMS docs. Rejections that are about the recipient, not us or the route. */
const SUBSCRIBER_REJECTIONS = new Set(['REJECTED_DND', 'REJECTED_INVALID_DESTINATION', 'REJECTED_PREFIX_MISSING']);
/** Our NextSMS account has no credit: temporary (top up and retry) and a provider-side fault. */
const NO_CREDIT = new Set(['FAILED_NOT_ENOUGH_CREDITS', 'REJECTED_NOT_ENOUGH_CREDITS']);
/** Final delivery states that are the subscriber's side (phone off, number gone), not the provider's. */
const SUBSCRIBER_FAILURES = new Set(['UNDELIVERABLE', 'UNDELIVERABLE_NOT_DELIVERED', 'EXPIRED', 'REJECTED_DND', 'REJECTED_INVALID_DESTINATION']);

/** Parse JSON keeping integers of 16+ digits as strings, so message ids are not rounded. */
export function parseJsonKeepBigInts(text: string): unknown {
  return JSON.parse(text.replace(/([:[,]\s*)(-?\d{16,})(?=\s*[,}\]])/g, '$1"$2"'));
}

const digits = (n: string | number | undefined) => String(n ?? '').replace(/\D/g, '');

export function mapNextSmsStatus(name: string | undefined, groupName?: string): DeliveryState | null {
  const n = (name ?? '').toUpperCase();
  const g = (groupName ?? '').toUpperCase();
  if (n === 'DELIVERED' || n.startsWith('DELIVERED')) return 'delivered';
  if (n.startsWith('EXPIRED')) return 'expired';
  if (n.startsWith('REJECTED') || g === 'REJECTED') return 'rejected';
  if (n.startsWith('UNDELIVERABLE') || n.startsWith('FAILED') || g === 'FAILED' || g === 'UNDELIVERABLE') return 'failed';
  if (n.startsWith('ENROUTE') || n === 'ACCEPTED' || n.startsWith('PENDING') || g === 'PENDING') return 'sent';
  return null;
}

export class NextSmsProvider implements SmsProvider {
  readonly code = 'nextsms';
  private readonly base: string;
  private readonly fetchImpl: typeof fetch;
  constructor(private readonly opts: NextSmsOptions) {
    this.base = (opts.baseUrl ?? 'https://messaging-service.co.tz').replace(/\/$/, '');
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  private headers(json = true): Record<string, string> {
    return { Authorization: `Bearer ${this.opts.apiToken}`, Accept: 'application/json', ...(json ? { 'Content-Type': 'application/json' } : {}) };
  }

  async send(batch: OutboundSms[]): Promise<SubmitResult[]> {
    const groups = new Map<string, OutboundSms[]>();
    for (const m of batch) {
      const k = `${m.from}\u0000${m.body}`;
      groups.set(k, [...(groups.get(k) ?? []), m]);
    }
    const path = this.opts.testMode ? '/api/sms/v2/test/text/single' : '/api/sms/v2/text/single';
    const results: SubmitResult[] = [];
    for (const msgs of groups.values()) {
      const first = msgs[0]!;
      // Reference: our first message id (max 50 chars, no spaces); per-recipient mapping uses the number.
      const body = { from: first.from, to: msgs.map((m) => digits(m.to)), text: first.body, reference: first.messageId.replace(/\s/g, '').slice(0, 50) };
      let json: { messages?: NsMessage[] };
      try {
        const res = await this.fetchImpl(`${this.base}${path}`, { method: 'POST', headers: this.headers(), body: JSON.stringify(body) });
        if (!res.ok) {
          const temporary = res.status >= 500 || res.status === 429;
          for (const m of msgs) results.push({ messageId: m.messageId, ok: false, temporary, errorCode: `HTTP_${res.status}`, providerError: true });
          continue;
        }
        json = parseJsonKeepBigInts(await res.text()) as typeof json;
      } catch {
        for (const m of msgs) results.push({ messageId: m.messageId, ok: false, temporary: true, errorCode: 'NETWORK_ERROR', providerError: true });
        continue;
      }
      const byNumber = new Map((json.messages ?? []).map((r) => [digits(r.to), r]));
      for (const m of msgs) {
        const r = byNumber.get(digits(m.to));
        const name = r?.status?.name ?? '';
        const state = mapNextSmsStatus(name, r?.status?.groupName);
        if (!r) {
          results.push({ messageId: m.messageId, ok: false, temporary: true, errorCode: 'NO_RECIPIENT_RESULT', providerError: true });
        } else if ((state === 'sent' || state === 'delivered') && r.messageId !== undefined && r.messageId !== null) {
          results.push({ messageId: m.messageId, ok: true, providerMessageId: String(r.messageId) });
        } else if (NO_CREDIT.has(name.toUpperCase())) {
          results.push({ messageId: m.messageId, ok: false, temporary: true, errorCode: `NEXTSMS_${name}`, providerError: true });
        } else {
          results.push({ messageId: m.messageId, ok: false, temporary: false, errorCode: `NEXTSMS_${name || 'UNKNOWN'}`, providerError: !SUBSCRIBER_REJECTIONS.has(name.toUpperCase()) });
        }
      }
    }
    return results;
  }

  private update(id: string, statusName: string | undefined, groupName?: string, at?: Date): DeliveryUpdate | null {
    const status = mapNextSmsStatus(statusName, groupName);
    if (!status) return null;
    const name = (statusName ?? '').toUpperCase();
    return {
      providerMessageId: id,
      status,
      errorCode: status === 'delivered' || status === 'sent' ? undefined : name || undefined,
      providerFault: status === 'failed' || status === 'rejected' ? !SUBSCRIBER_FAILURES.has(name) : undefined,
      at,
    };
  }

  /** Pulls the report for one message. Use it when a callback was missed (NextSMS does not retry callbacks). */
  async getStatus(providerMessageId: string): Promise<DeliveryUpdate | null> {
    const res = await this.fetchImpl(`${this.base}/api/v2/reports?messageId=${encodeURIComponent(providerMessageId)}`, { headers: this.headers(false) });
    if (!res.ok) return null;
    const json = parseJsonKeepBigInts(await res.text()) as { results?: { messageId?: string | number; status?: NsStatus; doneAt?: string }[] };
    const r = (json.results ?? []).find((x) => String(x.messageId) === providerMessageId) ?? json.results?.[0];
    if (!r) return null;
    return this.update(providerMessageId, r.status?.name, r.status?.groupName, r.doneAt ? new Date(r.doneAt) : undefined);
  }

  private body(raw: RawCallback): Record<string, unknown> {
    if (typeof raw.body === 'string') {
      try {
        return parseJsonKeepBigInts(raw.body) as Record<string, unknown>;
      } catch {
        return {};
      }
    }
    return (raw.body ?? {}) as Record<string, unknown>;
  }

  parseDeliveryReport(raw: RawCallback): DeliveryUpdate[] {
    const b = this.body(raw);
    if (this.opts.verifyToken && b.token !== this.opts.verifyToken) return [];
    if (b.messageId === undefined || b.messageId === null || typeof b.status !== 'string') return [];
    const u = this.update(String(b.messageId), b.status);
    return u ? [u] : [];
  }

  parseInbound(raw: RawCallback): InboundSms[] {
    // The public docs describe no inbound SMS webhook for internet SMS; replies need a TCRA short code.
    const b = this.body(raw);
    if (this.opts.verifyToken && b.token !== this.opts.verifyToken) return [];
    if (typeof b.from !== 'string' || typeof b.text !== 'string') return [];
    return [{ from: b.from, to: typeof b.to === 'string' ? b.to : '', body: b.text, providerMessageId: b.messageId !== undefined ? String(b.messageId) : undefined }];
  }

  async getBalance(): Promise<ProviderBalance | null> {
    const res = await this.fetchImpl(`${this.base}/api/v2/balance`, { headers: this.headers(false) });
    if (!res.ok) return null;
    const json = (await res.json()) as { sms_balance?: number | string; type?: string };
    const n = Number(json.sms_balance);
    if (!Number.isFinite(n)) return null;
    // type "price": a TZS amount; type "count": a number of SMS credits.
    return { amountMicros: BigInt(Math.round(n * 1_000_000)), currency: json.type === 'count' ? 'SMS' : 'TZS' };
  }
}
