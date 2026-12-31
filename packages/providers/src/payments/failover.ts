import type { PaymentProvider, PaymentState, PaymentUpdate, PushRequest, PushResult, RawCallback } from '../types';

/** Codes of network failures that happen before a request is delivered. */
const NOT_DELIVERED = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);

/** True when a fetch error shows the request never reached the server. A read timeout does not count: it may have arrived. */
export function failedBeforeSending(e: unknown): boolean {
  const cause = (e as { cause?: { code?: string } })?.cause;
  return !!cause?.code && NOT_DELIVERED.has(cause.code);
}

/**
 * Main payment provider with a backup. The backup is used only when the main provider certainly did not receive the
 * request (notSent), so a customer never gets two PIN prompts for one top-up.
 * Callbacks and status checks go to the provider that took the payment, found by its code.
 */
export class FailoverPaymentProvider implements PaymentProvider {
  readonly code: string;
  constructor(private readonly primary: PaymentProvider, private readonly backup: PaymentProvider) {
    this.code = primary.code;
  }

  async initiatePush(req: PushRequest): Promise<PushResult> {
    const first = await this.primary.initiatePush(req);
    if (first.ok) return { ...first, providerCode: first.providerCode ?? this.primary.code };
    if (!first.notSent) return first;
    const second = await this.backup.initiatePush(req);
    if (second.ok) return { ...second, providerCode: second.providerCode ?? this.backup.code };
    return { ok: false, error: `${this.primary.code}: ${first.error}; ${this.backup.code}: ${second.error}`, notSent: second.notSent };
  }

  route(code: string): PaymentProvider | undefined {
    if (code === this.primary.code) return this.primary;
    if (code === this.backup.code) return this.backup;
    return undefined;
  }

  handleCallback(raw: RawCallback): PaymentUpdate | Promise<PaymentUpdate> {
    return this.primary.handleCallback(raw);
  }

  checkStatus(reference: string): Promise<PaymentState> {
    return this.primary.checkStatus(reference);
  }
}
