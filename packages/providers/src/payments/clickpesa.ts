import { failedBeforeSending } from './failover';
import type { PaymentProvider, PaymentState, PaymentUpdate, PushRequest, PushResult, RawCallback } from '../types';

/**
 * ClickPesa mobile-money collection (USSD push), Tanzania, TZS only.
 * Written from ClickPesa's public API reference (docs.clickpesa.com):
 *  - Token:    POST /third-parties/generate-token, headers client-id + api-key. The returned token already starts with "Bearer". Valid 1 hour.
 *  - Push:     POST /third-parties/payments/initiate-ussd-push-request { amount, currency: 'TZS', orderReference (alphanumeric, max 20), phoneNumber (255...) }
 *  - Status:   GET  /third-parties/payments/{orderReference} -> array of payments with status SUCCESS | SETTLED | PROCESSING | PENDING | FAILED
 * Webhooks: we do not trust the webhook body. We read the order reference from it, then ask ClickPesa for the real status
 * and amount, so a forged or replayed webhook cannot credit a wallet.
 */
const BASE = 'https://api.clickpesa.com/third-parties';

interface ClickPesaPayment { id?: string; status?: string; orderReference?: string; collectedAmount?: number | string; collectedCurrency?: string; message?: string; paymentReference?: string }

export function mapClickPesaStatus(s: string | undefined): PaymentState {
  switch ((s ?? '').toUpperCase()) {
    case 'SUCCESS':
    case 'SETTLED':
      return 'succeeded';
    case 'FAILED':
      return 'failed';
    default:
      return 'pending';
  }
}

export class ClickPesaProvider implements PaymentProvider {
  readonly code = 'clickpesa';
  private token: { value: string; expires: number } | null = null;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: { clientId: string; apiKey: string; fetchImpl?: typeof fetch }) {
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  private async getToken(force = false): Promise<string> {
    if (!force && this.token && this.token.expires > Date.now() + 60_000) return this.token.value;
    const res = await this.fetchImpl(`${BASE}/generate-token`, { method: 'POST', headers: { 'client-id': this.opts.clientId, 'api-key': this.opts.apiKey }, signal: AbortSignal.timeout(20_000) });
    const json = (await res.json().catch(() => ({}))) as { success?: boolean; token?: string; message?: string };
    if (!res.ok || !json.token) throw new Error(`ClickPesa token failed: HTTP ${res.status} ${json.message ?? ''}`.trim());
    const value = json.token.startsWith('Bearer ') ? json.token : `Bearer ${json.token}`;
    this.token = { value, expires: Date.now() + 55 * 60_000 };
    return value;
  }

  /** Calls ClickPesa with a token, renewing it once if ClickPesa says it expired. */
  private async call(path: string, init: { method: 'GET' | 'POST'; body?: unknown }, timeoutMs = 30_000): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const token = await this.getToken(attempt > 0);
      const res = await this.fetchImpl(`${BASE}${path}`, {
        method: init.method,
        headers: { Authorization: token, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
        body: init.body ? JSON.stringify(init.body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 401 && attempt === 0) continue;
      return res;
    }
  }

  async initiatePush(req: PushRequest): Promise<PushResult> {
    if (req.currency !== 'TZS') return { ok: false, error: 'ClickPesa mobile money supports TZS only' };
    if (!/^[A-Za-z0-9]{1,20}$/.test(req.reference)) return { ok: false, error: 'Payment reference must be 1-20 letters or digits' };
    try {
      await this.getToken();
    } catch (e) {
      console.warn(`[clickpesa] login failed: ${(e as Error).message}`);
      return { ok: false, error: `ClickPesa login failed: ${(e as Error).message}`, notSent: true };
    }
    try {
      const res = await this.call('/payments/initiate-ussd-push-request', {
        method: 'POST',
        body: { amount: (req.amountMicros / 1_000_000n).toString(), currency: 'TZS', orderReference: req.reference, phoneNumber: req.msisdn.replace(/^\+/, '') },
      });
      const json = (await res.json().catch(() => ({}))) as ClickPesaPayment;
      if (!res.ok || json.status?.toUpperCase() === 'FAILED') {
        console.warn(`[clickpesa] push refused: HTTP ${res.status} ${json.message ?? ''}`);
        return { ok: false, error: json.message ?? `HTTP_${res.status}` };
      }
      return { ok: true, providerRef: json.id };
    } catch (e) {
      const msg = (e as Error).name === 'TimeoutError' ? 'ClickPesa did not answer in time' : (e as Error).message;
      console.warn(`[clickpesa] push failed: ${msg}`);
      return { ok: false, error: msg, ...(failedBeforeSending(e) && { notSent: true }) };
    }
  }

  private async lookup(reference: string): Promise<ClickPesaPayment | null> {
    const res = await this.call(`/payments/${encodeURIComponent(reference)}`, { method: 'GET' }, 20_000);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`ClickPesa status failed: HTTP ${res.status}`);
    const json = (await res.json()) as ClickPesaPayment[] | ClickPesaPayment;
    const list = Array.isArray(json) ? json : [json];
    // Prefer a final result if ClickPesa lists more than one attempt for the reference.
    return list.find((p) => mapClickPesaStatus(p.status) === 'succeeded') ?? list.find((p) => mapClickPesaStatus(p.status) === 'failed') ?? list[0] ?? null;
  }

  async handleCallback(raw: RawCallback): Promise<PaymentUpdate> {
    const b = (raw.body ?? {}) as { orderReference?: string; data?: { orderReference?: string } };
    const reference = b.data?.orderReference ?? b.orderReference;
    if (!reference || !/^[A-Za-z0-9]{1,20}$/.test(reference)) throw new Error('Malformed ClickPesa webhook: no order reference');
    const p = await this.lookup(reference);
    if (!p) throw new Error(`ClickPesa has no payment ${reference}`);
    const status = mapClickPesaStatus(p.status);
    const amount = p.collectedAmount !== undefined ? String(p.collectedAmount) : undefined;
    const [whole = '0', frac = ''] = (amount ?? '0').split('.');
    return {
      reference,
      status,
      providerRef: p.paymentReference ?? p.id,
      amountMicros: amount !== undefined ? BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, '0').slice(0, 6)) : undefined,
      currency: 'TZS',
      reason: status === 'failed' ? p.message : undefined,
      eventId: `${reference}:${status}`,
    };
  }

  async checkStatus(reference: string): Promise<PaymentState> {
    const p = await this.lookup(reference);
    return p ? mapClickPesaStatus(p.status) : 'pending';
  }
}
