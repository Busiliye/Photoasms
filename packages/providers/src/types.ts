import type { Currency, NetworkCode } from '@photoasms/core';

export interface RawCallback {
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  query?: Record<string, unknown>;
}

// ---------------- SMS ----------------
export interface OutboundSms {
  /** Our message id; providers echo it back where supported. */
  messageId: string;
  to: string; // E.164
  from: string; // sender id
  body: string;
  network: NetworkCode | null;
}

export type SubmitResult =
  | { messageId: string; ok: true; providerMessageId: string; costMicros?: bigint; costCurrency?: Currency; /** Set by a failover wrapper: the provider that actually took the message. */ providerCode?: string }
  | { messageId: string; ok: false; temporary: boolean; errorCode: string; providerError?: boolean };

export type DeliveryState = 'sent' | 'delivered' | 'failed' | 'rejected' | 'expired';

export interface DeliveryUpdate {
  providerMessageId: string;
  status: DeliveryState;
  errorCode?: string;
  /** true when the failure is the provider's or route's fault (refundable under D3). */
  providerFault?: boolean;
  at?: Date;
}

export interface InboundSms {
  from: string;
  to: string;
  body: string;
  providerMessageId?: string;
  at?: Date;
}

export interface ProviderBalance {
  amountMicros: bigint;
  currency: string;
}

export interface SmsProvider {
  readonly code: string;
  send(batch: OutboundSms[]): Promise<SubmitResult[]>;
  getStatus(providerMessageId: string): Promise<DeliveryUpdate | null>;
  parseDeliveryReport(raw: RawCallback): DeliveryUpdate[];
  parseInbound(raw: RawCallback): InboundSms[];
  getBalance(): Promise<ProviderBalance | null>;
  /** For a wrapper over several providers: the member with this code (used for its callbacks). */
  route?(code: string): SmsProvider | undefined;
}

// ---------------- Payments ----------------
export interface PushRequest {
  amountMicros: bigint;
  currency: Currency;
  msisdn: string; // E.164
  reference: string; // our unique payment reference
  walletProvider?: 'mpesa' | 'airtel' | 'mixx' | 'halopesa';
}

/**
 * providerCode: which provider took the payment (set by the failover wrapper).
 * notSent: the request certainly never reached the provider (for example the connection or login failed), so trying
 * another provider cannot make the customer pay twice. Leave it unset whenever the request may have been delivered.
 */
export type PushResult = { ok: true; providerRef?: string; providerCode?: string } | { ok: false; error: string; notSent?: boolean };
export type PaymentState = 'pending' | 'succeeded' | 'failed' | 'cancelled';

export interface PaymentUpdate {
  reference: string;
  status: PaymentState;
  providerRef?: string;
  amountMicros?: bigint;
  currency?: Currency;
  reason?: string;
  /** stable id of this provider event, for dedupe */
  eventId: string;
}

export interface PaymentProvider {
  readonly code: string;
  initiatePush(req: PushRequest): Promise<PushResult>;
  /** May ask the provider to confirm the result before answering. */
  handleCallback(raw: RawCallback): PaymentUpdate | Promise<PaymentUpdate>;
  checkStatus(reference: string): Promise<PaymentState>;
  /** For a wrapper around several providers: the provider with this code, to handle its callbacks and status checks. */
  route?(code: string): PaymentProvider | undefined;
  refund?(reference: string, amountMicros: bigint): Promise<{ ok: boolean; error?: string }>;
}

// ---------------- Email ----------------
export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}
export interface EmailProvider {
  readonly code: string;
  sendRaw(msg: EmailMessage): Promise<void>;
}

// ---------------- Storage ----------------
export interface StorageProvider {
  readonly code: string;
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  getSignedUrl(key: string, ttlSeconds: number): Promise<string>;
  delete(key: string): Promise<void>;
}

// ---------------- Fiscal receipts (TRA) ----------------
/**
 * Tanzania Revenue Authority fiscal receipts (EFD/VFD, reported to EFDMS). See COMPLIANCE.md: whether PHOTOASMS
 * must issue them, and how, is for your tax adviser to confirm. Only a mock exists; the real integration is in ROADMAP.md.
 */
export interface FiscalReceiptRequest {
  /** Our receipt or invoice number (unique). */
  reference: string;
  issuedAt: Date;
  customer: { name: string; tin?: string | null; vrn?: string | null; phone?: string | null };
  items: { description: string; quantity: number; unitPriceMicros: bigint; vatRateBp: number }[];
  currency: 'TZS' | 'USD';
  totalMicros: bigint;
  vatMicros: bigint;
}
export interface FiscalReceiptResult {
  ok: boolean;
  /** Receipt number / verification code assigned by the fiscal system, printed on the document. */
  fiscalNumber?: string;
  verificationUrl?: string;
  error?: string;
}
export interface FiscalReceiptProvider {
  readonly code: string;
  issue(req: FiscalReceiptRequest): Promise<FiscalReceiptResult>;
}
