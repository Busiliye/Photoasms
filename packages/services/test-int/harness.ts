import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { prisma } from '@photoasms/db';
import { DEFAULT_TZ_PREFIXES, NETWORKS } from '@photoasms/core';
import { LocalStorageProvider, LogEmailProvider, MockPayment, MockProvider, type RawCallback } from '@photoasms/providers';
import { auth, MemoryQueue, runJob, payments, messaging, type Ctx, type Principal } from '../src';

export const db = prisma;

export async function resetDb() {
  const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
}

export interface Harness {
  ctx: Ctx;
  queue: MemoryQueue;
  sms: MockProvider;
  pay: MockPayment;
  dlrs: RawCallback[];
  payCallbacks: RawCallback[];
  setNow(d: Date | null): void;
  /** Runs queued jobs (and delivers pending mock DLRs) until nothing is left. */
  drain(opts?: { dlr?: boolean }): Promise<void>;
}

export function makeHarness(opts: { deliveryRates?: Record<string, number> } = {}): Harness {
  const dlrs: RawCallback[] = [];
  const payCallbacks: RawCallback[] = [];
  const sms = new MockProvider({ dlrSink: (r) => void dlrs.push(r), deliveryRates: opts.deliveryRates, costMicros: undefined });
  const pay = new MockPayment({ callbackSink: (r) => void payCallbacks.push(r) });
  const queue = new MemoryQueue();
  let fixedNow: Date | null = null;
  const dir = mkdtempSync(path.join(tmpdir(), 'photoasms-test-'));
  const ctx: Ctx = {
    db,
    sms,
    payments: pay,
    email: new LogEmailProvider(),
    storage: new LocalStorageProvider(dir, 'test-secret', 'http://localhost:4000'),
    queue,
    config: { appUrl: 'https://photoasms.test', apiUrl: 'http://localhost:4000', encryptionKey: 'a'.repeat(64), sessionSecret: 's'.repeat(40), nodeEnv: 'test' },
    now: () => fixedNow ?? new Date(),
  };
  const h: Harness = {
    ctx,
    queue,
    sms,
    pay,
    dlrs,
    payCallbacks,
    setNow: (d) => {
      fixedNow = d;
    },
    async drain(o = { dlr: true }) {
      for (let round = 0; round < 50; round++) {
        await new Promise((r) => setTimeout(r, 0)); // let mock callbacks fire
        const ran = await queue.drain((name, data) => runJob(ctx, name, data));
        let handled = 0;
        if (o.dlr !== false) {
          while (dlrs.length) {
            await messaging.handleDeliveryReport(ctx, dlrs.shift()!);
            handled++;
          }
        }
        if (!ran && !handled) return;
      }
    },
  };
  return h;
}

/** Rates (TZS 20 / USD 0.008 per segment, a cheaper tier above 10,000 segments), prefixes, provider and routes. */
export async function seedBasics(ctx: Ctx) {
  await db.networkPrefix.createMany({ data: DEFAULT_TZ_PREFIXES.map((p) => ({ prefix: p.prefix, network: p.network, verified: false })) });
  for (const n of NETWORKS) {
    await db.rate.create({ data: { network: n, currency: 'TZS', minSegments: 0, retailMicros: 20_000_000n } });
    await db.rate.create({ data: { network: n, currency: 'TZS', minSegments: 10_000, retailMicros: 17_000_000n } });
    await db.rate.create({ data: { network: n, currency: 'USD', minSegments: 0, retailMicros: 8_000n } });
  }
  const provider = await db.provider.create({ data: { code: ctx.sms.code, name: 'Mock', adapter: 'mock' } });
  for (const n of NETWORKS) {
    await db.route.create({ data: { network: n, providerId: provider.id, priority: 1, costMicros: 12_000_000n, currency: 'TZS' } });
    await db.route.create({ data: { network: n, providerId: provider.id, priority: 1, costMicros: 5_000n, currency: 'USD' } });
  }
}

let counter = 0;
/** Signs up a verified owner with an account (and optional mock top-up). Returns a ready Principal. */
export async function newCustomer(h: Harness, opts: { currency?: 'TZS' | 'USD'; phone?: string; topUp?: string; name?: string; old?: boolean } = {}) {
  counter++;
  const phone = opts.phone ?? `+25575${3000000 + counter * 13}`;
  const s = await auth.signUp(h.ctx, { identifier: phone, password: 'Passw0rd!x' });
  const session = await auth.verifySignUp(h.ctx, { identifier: phone, code: s.devCode! });
  const p0 = await auth.principalFromSession(h.ctx, session.sessionId);
  const account = await auth.createAccount(h.ctx, p0.userId!, { name: opts.name ?? `Biashara ${counter}`, type: 'shop', tin: '123-456-789', currency: opts.currency ?? 'TZS', acceptTerms: true });
  if (opts.old) await db.account.update({ where: { id: account.id }, data: { createdAt: new Date(Date.now() - 60 * 86400_000) } });
  await db.session.update({ where: { id: p0.sessionId! }, data: { accountId: account.id } });
  const p = await auth.principalFromSession(h.ctx, session.sessionId);
  if (opts.topUp) await topUp(h, p, opts.topUp);
  return { p, account, phone, sessionId: session.sessionId };
}

export async function topUp(h: Harness, p: Principal, amount: string) {
  await payments.startMobileTopUp(h.ctx, p, { amount, msisdn: '+255754000111' });
  await new Promise((r) => setTimeout(r, 5));
  while (h.payCallbacks.length) await payments.handlePaymentCallback(h.ctx, h.payCallbacks.shift()!);
}

/** Lets campaigns skip the new-account review queue (review is tested on its own). */
export async function skipReview(accountId: string) {
  await db.setting.upsert({ where: { key: 'reviewFirstCampaigns' }, create: { key: 'reviewFirstCampaigns', value: 0 }, update: { value: 0 } });
  void accountId;
}

export async function balance(accountId: string) {
  const { ledger } = await import('../src');
  const w = await db.wallet.findUniqueOrThrow({ where: { accountId } });
  return ledger.walletBalances(db, w.id);
}

export const TZS = (n: number) => BigInt(Math.round(n * 1_000_000));
