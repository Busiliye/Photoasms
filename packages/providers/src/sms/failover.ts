import type { DeliveryUpdate, InboundSms, OutboundSms, ProviderBalance, RawCallback, SmsProvider, SubmitResult } from '../types';

/**
 * Main route with a backup. Each message goes to the primary first. Messages the primary could not take
 * because of a temporary fault on its side (outage, timeout, 5xx, our credit ran out) are sent through the
 * backup in the same job, so customers are not delayed. Every accepted result carries the code of the
 * provider that took it, so delivery reports are matched to the right provider.
 * Refusals about the recipient (invalid number, DND) are not retried on the backup.
 */
export class FailoverSmsProvider implements SmsProvider {
  readonly code: string;
  constructor(private readonly primary: SmsProvider, private readonly backup: SmsProvider) {
    if (primary.code === backup.code) throw new Error('The backup SMS provider must differ from the main one');
    this.code = primary.code;
  }

  route(code: string): SmsProvider | undefined {
    if (code === this.primary.code) return this.primary;
    if (code === this.backup.code) return this.backup;
    return undefined;
  }

  async send(batch: OutboundSms[]): Promise<SubmitResult[]> {
    const first = await this.primary.send(batch);
    const byId = new Map(first.map((r) => [r.messageId, r.ok ? { ...r, providerCode: this.primary.code } : r]));
    const retry = batch.filter((m) => {
      const r = byId.get(m.messageId);
      return !r || (!r.ok && r.temporary && r.providerError !== false);
    });
    if (retry.length) {
      const second = await this.backup.send(retry).catch(() => [] as SubmitResult[]);
      for (const r of second) if (r.ok) byId.set(r.messageId, { ...r, providerCode: this.backup.code });
    }
    return batch.map((m) => byId.get(m.messageId) ?? { messageId: m.messageId, ok: false, temporary: true, errorCode: 'NO_RESULT', providerError: true });
  }

  getStatus(providerMessageId: string): Promise<DeliveryUpdate | null> {
    return this.primary.getStatus(providerMessageId);
  }
  parseDeliveryReport(raw: RawCallback): DeliveryUpdate[] {
    return this.primary.parseDeliveryReport(raw);
  }
  parseInbound(raw: RawCallback): InboundSms[] {
    return this.primary.parseInbound(raw);
  }
  getBalance(): Promise<ProviderBalance | null> {
    return this.primary.getBalance();
  }
}
