import { createHash } from 'node:crypto';
import type { FiscalReceiptProvider, FiscalReceiptRequest, FiscalReceiptResult } from '../types';

/** Test double for TRA fiscal receipts: a deterministic fake number, never sent anywhere. */
export class MockFiscalReceipt implements FiscalReceiptProvider {
  readonly code = 'mock';
  readonly issued: FiscalReceiptRequest[] = [];
  async issue(req: FiscalReceiptRequest): Promise<FiscalReceiptResult> {
    const sum = req.items.reduce((a, i) => a + i.unitPriceMicros * BigInt(i.quantity), 0n);
    if (sum !== req.totalMicros - req.vatMicros) return { ok: false, error: 'item total does not match the receipt total' };
    this.issued.push(req);
    const code = createHash('sha256').update(req.reference).digest('hex').slice(0, 10).toUpperCase();
    return { ok: true, fiscalNumber: `MOCK-${code}`, verificationUrl: undefined };
  }
}
