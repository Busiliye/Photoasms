import { failedBeforeSending } from './failover';
import type { PaymentProvider, PaymentState, PaymentUpdate, PushRequest, PushResult, RawCallback } from '../types';

/**
 * AzamPay mobile-money (MNO checkout) adapter, written from AzamPay's public developer docs.
 * VERIFY endpoints, field names and callback format against the current AzamPay docs before going live.
 *  - Token:    POST {auth}/AppRegistration/GenerateToken  { appName, clientId, clientSecret }
 *  - Checkout: POST {checkout}/azampay/mno/checkout  { accountNumber, amount, currency, externalId, provider }
 *  - Callback: POST to the callback URL registered with AzamPay (fields include utilityref, transactionstatus, reference, amount, msisdn).
 * AzamPay callbacks are not signed: we only accept a callback whose utilityref matches a pending payment we created,
 * with the same amount; restrict the callback route by IP in production if AzamPay publishes its IPs.
 */
export interface AzamPayOptions {
  appName: string;
  clientId: string;
  clientSecret: string;
  apiKey: string;
  sandbox: boolean;
  fetchImpl?: typeof fetch;
}

const PROVIDER_NAMES: Record<NonNullable<PushRequest['walletProvider']>, string> = {
  mpesa: 'Mpesa',
  airtel: 'Airtel',
  mixx: 'Tigo',
  halopesa: 'Halopesa',
};

export class AzamPayProvider implements PaymentProvider {
  readonly code = 'azampay';
  private token: { value: string; expires: number } | null = null;
  private readonly fetchImpl: typeof fetch;
  private readonly authBase: string;
  private readonly checkoutBase: string;

  constructor(private readonly opts: AzamPayOptions) {
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.authBase = opts.sandbox ? 'https://authenticator-sandbox.azampay.co.tz' : 'https://authenticator.azampay.co.tz';
    this.checkoutBase = opts.sandbox ? 'https://sandbox.azampay.co.tz' : 'https://checkout.azampay.co.tz';
  }

  private async getToken(): Promise<string> {
    if (this.token && this.token.expires > Date.now() + 60_000) return this.token.value;
    const res = await this.fetchImpl(`${this.authBase}/AppRegistration/GenerateToken`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({ appName: this.opts.appName, clientId: this.opts.clientId, clientSecret: this.opts.clientSecret }),
    });
    if (!res.ok) throw new Error(`AzamPay token failed: HTTP ${res.status}`);
    const json = (await res.json()) as { data?: { accessToken?: string; expire?: string } };
    const value = json.data?.accessToken;
    if (!value) throw new Error('AzamPay token missing');
    this.token = { value, expires: json.data?.expire ? Date.parse(json.data.expire) : Date.now() + 30 * 60_000 };
    return value;
  }

  async initiatePush(req: PushRequest): Promise<PushResult> {
    if (req.currency !== 'TZS') return { ok: false, error: 'AzamPay mobile money supports TZS only' };
    let token: string;
    try {
      token = await this.getToken();
    } catch (e) {
      // Without a login nothing was sent, so a backup provider may safely take over.
      console.warn(`[azampay] login failed: ${(e as Error).message}`);
      return { ok: false, error: `AzamPay login failed: ${(e as Error).message}`, notSent: true };
    }
    try {
      const amount = (req.amountMicros / 1_000_000n).toString();
      const res = await this.fetchImpl(`${this.checkoutBase}/azampay/mno/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-API-Key': this.opts.apiKey },
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({ accountNumber: req.msisdn.replace(/^\+/, ''), amount, currency: 'TZS', externalId: req.reference, provider: PROVIDER_NAMES[req.walletProvider ?? 'mpesa'] }),
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean; transactionId?: string; message?: string };
      if (!res.ok || json.success === false) {
        console.warn(`[azampay] checkout refused: HTTP ${res.status} ${json.message ?? ''}`);
        return { ok: false, error: json.message ?? `HTTP_${res.status}` };
      }
      return { ok: true, providerRef: json.transactionId };
    } catch (e) {
      // A timeout or network failure must not leave the customer waiting forever.
      const msg = (e as Error).name === 'TimeoutError' ? 'AzamPay did not answer in time' : (e as Error).message;
      console.warn(`[azampay] checkout failed: ${msg}`);
      return { ok: false, error: msg, ...(failedBeforeSending(e) && { notSent: true }) };
    }
  }

  handleCallback(raw: RawCallback): PaymentUpdate {
    const b = raw.body as { utilityref?: string; transactionstatus?: string; reference?: string; amount?: string; message?: string; fspReferenceId?: string };
    if (!b?.utilityref || !b.transactionstatus) throw new Error('Malformed AzamPay callback');
    const ok = b.transactionstatus.toLowerCase() === 'success';
    const [whole = '0', frac = ''] = String(b.amount ?? '0').split('.');
    return {
      reference: b.utilityref,
      status: ok ? 'succeeded' : 'failed',
      providerRef: b.reference ?? b.fspReferenceId,
      amountMicros: BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, '0').slice(0, 6)),
      currency: 'TZS',
      reason: ok ? undefined : b.message,
      eventId: `${b.utilityref}:${b.transactionstatus}:${b.reference ?? ''}`,
    };
  }

  async checkStatus(): Promise<PaymentState> {
    // No status query is used: reconciliation marks stale pending payments for finance review instead.
    return 'pending';
  }
}
