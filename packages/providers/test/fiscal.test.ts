import { describe, expect, it } from 'vitest';
import { MockFiscalReceipt } from '../src';

describe('fiscal receipt adapter (mock)', () => {
  const base = { reference: 'RCT-000001', issuedAt: new Date('2027-01-05T08:00:00Z'), customer: { name: 'Duka la Demo', tin: '100-200-300' }, currency: 'TZS' as const };
  it('returns a stable fiscal number when totals add up', async () => {
    const f = new MockFiscalReceipt();
    const r = await f.issue({ ...base, items: [{ description: 'SMS credit', quantity: 1, unitPriceMicros: 10_000_000_000n, vatRateBp: 1800 }], totalMicros: 11_800_000_000n, vatMicros: 1_800_000_000n });
    expect(r.ok).toBe(true);
    expect(r.fiscalNumber).toMatch(/^MOCK-[0-9A-F]{10}$/);
    expect((await f.issue({ ...base, items: [{ description: 'SMS credit', quantity: 1, unitPriceMicros: 10_000_000_000n, vatRateBp: 1800 }], totalMicros: 11_800_000_000n, vatMicros: 1_800_000_000n })).fiscalNumber).toBe(r.fiscalNumber);
  });
  it('refuses a receipt whose items do not match the total', async () => {
    const r = await new MockFiscalReceipt().issue({ ...base, items: [{ description: 'SMS credit', quantity: 2, unitPriceMicros: 1_000_000n, vatRateBp: 1800 }], totalMicros: 5_000_000n, vatMicros: 0n });
    expect(r.ok).toBe(false);
  });
});
