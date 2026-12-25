/**
 * Smoke test: proves sign-up → top-up → send → DLR → report on the mock providers, from seeded data.
 *
 *   pnpm db:migrate && pnpm db:seed && pnpm smoke
 *
 * Part A runs the business services in this process (the same code the web app and worker call).
 * Part B talks to the running services over HTTP (API /health, worker health, web /api/health, and a real
 * API send that the worker delivers). Part B is skipped, and says so, when the services are not running.
 * Exits non-zero if any step fails. Refuses to run in production.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadEnv } from '@photoasms/config';
import { prisma } from '@photoasms/db';
import { LocalStorageProvider, LogEmailProvider, MockPayment, MockProvider, type RawCallback } from '@photoasms/providers';
import { apiKeys, auth, ledger, messaging, MemoryQueue, payments, reports, runJob, type Ctx, type Principal } from '@photoasms/services';

const env = loadEnv();
if (env.NODE_ENV === 'production') throw new Error('The smoke test never runs in production');

const dlrs: RawCallback[] = [];
const payCallbacks: RawCallback[] = [];
const queue = new MemoryQueue();
const ctx: Ctx = {
  db: prisma,
  sms: new MockProvider({ dlrSink: (r) => void dlrs.push(r) }),
  payments: new MockPayment({ callbackSink: (r) => void payCallbacks.push(r) }),
  email: new LogEmailProvider(),
  storage: new LocalStorageProvider(mkdtempSync(path.join(tmpdir(), 'photoasms-smoke-')), env.SESSION_SECRET, env.API_URL),
  queue,
  config: { appUrl: env.APP_URL, apiUrl: env.API_URL, encryptionKey: env.ENCRYPTION_KEY, sessionSecret: env.SESSION_SECRET, nodeEnv: env.NODE_ENV },
};

const results: { step: string; ok: boolean | 'skipped'; detail: string }[] = [];
async function step(name: string, fn: () => Promise<string>) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ step: name, ok: true, detail: `${detail} (${Date.now() - t0} ms)` });
    console.info(`PASS  ${name}: ${detail}`);
  } catch (e) {
    results.push({ step: name, ok: false, detail: (e as Error).message });
    console.error(`FAIL  ${name}: ${(e as Error).message}`);
  }
}
function skip(name: string, why: string) {
  results.push({ step: name, ok: 'skipped', detail: why });
  console.info(`SKIP  ${name}: ${why}`);
}
function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const drain = async () => {
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 5));
    const ran = await queue.drain((n, d) => runJob(ctx, n, d));
    let handled = 0;
    while (dlrs.length) {
      await messaging.handleDeliveryReport(ctx, dlrs.shift()!);
      handled++;
    }
    if (!ran && !handled) return;
  }
};

async function reachable(url: string) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
    return r.ok;
  } catch {
    return false;
  }
}

async function main() {
  console.info('PHOTOASMS smoke test (mock providers)\n');
  let p!: Principal;
  let walletId = '';
  const phone = `+25575${String(Date.now()).slice(-7)}`;

  await step('seeded data present', async () => {
    const [rates, prefixes, admins] = await Promise.all([prisma.rate.count(), prisma.networkPrefix.count(), prisma.platformStaff.count({ where: { role: 'super_admin' } })]);
    assert(rates > 0 && prefixes > 0 && admins > 0, 'run `pnpm db:seed` first');
    return `${rates} rates, ${prefixes} prefixes, ${admins} super admin(s)`;
  });

  await step('sign up with a +255 number and verify the OTP', async () => {
    const s = await auth.signUp(ctx, { identifier: phone, password: 'Smoke2027!' });
    assert(s.devCode, 'no development OTP returned');
    const session = await auth.verifySignUp(ctx, { identifier: phone, code: s.devCode });
    const p0 = await auth.principalFromSession(ctx, session.sessionId);
    const account = await auth.createAccount(ctx, p0.userId!, { name: 'Smoke test shop', type: 'shop', tin: '111-222-333', currency: 'TZS', acceptTerms: true });
    await prisma.session.update({ where: { id: p0.sessionId! }, data: { accountId: account.id } });
    p = await auth.principalFromSession(ctx, session.sessionId);
    walletId = (await prisma.wallet.findUniqueOrThrow({ where: { accountId: account.id } })).id;
    return `${phone} → account ${account.id} (TZS)`;
  });

  let startMicros = 0n;
  await step('top up TZS 10,000 by mobile money (mock) and apply the callback once', async () => {
    startMicros = (await ledger.walletBalances(prisma, walletId)).available; // new accounts may start with test credit
    await payments.startMobileTopUp(ctx, p, { amount: '10000', msisdn: '+255754000555' });
    await new Promise((r) => setTimeout(r, 20));
    assert(payCallbacks.length === 1, 'no payment callback');
    const cb = payCallbacks.shift()!;
    await payments.handlePaymentCallback(ctx, cb);
    await payments.handlePaymentCallback(ctx, cb); // duplicate must not double-credit
    const bal = await ledger.walletBalances(prisma, walletId);
    assert(bal.available - startMicros === 10_000_000_000n, `balance rose by ${bal.available - startMicros} micros, expected 10,000,000,000`);
    return `balance up by exactly TZS 10,000 after a duplicate callback (now TZS ${Number(bal.available) / 1e6})`;
  });

  let campaignId = '';
  let previewMicros = 0n;
  await step('send a 3-recipient campaign (review approved by the seeded admin)', async () => {
    const { campaign, preview } = await messaging.createCampaign(ctx, p, { name: 'Smoke', body: 'Habari! Huu ni ujumbe wa majaribio.', messageType: 'transactional', recipients: { numbers: '0754 600 101\n0688 600 102\n0655 600 103' } });
    campaignId = campaign.id;
    previewMicros = preview.totalMicros;
    if (campaign.status === 'pending_review') {
      const staff = await prisma.platformStaff.findFirstOrThrow({ where: { role: 'super_admin' } });
      await messaging.decideReview(ctx, { userId: staff.userId, accountId: null, role: null, staffRole: 'super_admin' }, campaign.id, 'approve', 'smoke test');
    }
    await drain();
    const c = await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } });
    assert(c.status === 'completed', `campaign status ${c.status}`);
    return `3 recipients, cost preview TZS ${Number(previewMicros) / 1e6}`;
  });

  await step('delivery reports update statuses and settle the wallet', async () => {
    const msgs = await prisma.message.findMany({ where: { campaignId } });
    assert(msgs.length === 3 && msgs.every((m) => m.status === 'delivered'), `statuses: ${msgs.map((m) => m.status).join(', ')}`);
    const bal = await ledger.walletBalances(prisma, walletId);
    assert(bal.held === 0n, 'money still held');
    assert(bal.available === startMicros + 10_000_000_000n - previewMicros, 'final debit differs from the cost preview');
    assert(await ledger.ledgerIsBalanced(prisma), 'ledger out of balance');
    return `3 delivered; final debit equals the preview; ledger balanced`;
  });

  await step('report shows the messages', async () => {
    const day = 86400_000;
    const rows = await reports.messageSummary(ctx, p, { from: new Date(Date.now() - day), to: new Date(Date.now() + day) });
    const delivered = rows.filter((r) => r.status === 'delivered').reduce((a, r) => a + r.messages, 0);
    assert(delivered === 3, `report shows ${delivered} delivered`);
    const csv = await reports.exportMessages(ctx, p, { from: new Date(Date.now() - day), to: new Date(Date.now() + day), format: 'csv' });
    return `summary by network: ${rows.map((r) => `${r.network} ${r.messages}`).join(', ')}; CSV export ${String((csv as { body?: unknown }).body ?? csv).length} bytes`;
  });

  // ---- Part B: the running services.
  const api = env.API_URL.replace(/\/$/, '');
  const web = env.APP_URL.replace(/\/$/, '');
  const worker = `http://localhost:${process.env.WORKER_HEALTH_PORT ?? 4100}`;
  const up = { api: await reachable(`${api}/health`), worker: await reachable(worker), web: await reachable(`${web}/api/health`) };
  for (const [name, ok] of Object.entries(up)) {
    if (ok) results.push({ step: `${name} health`, ok: true, detail: 'OK' });
    else skip(`${name} health`, 'not running');
    if (ok) console.info(`PASS  ${name} health: OK`);
  }
  if (up.api && up.worker) {
    await step('API send with an API key; the worker delivers it', async () => {
      const key = await apiKeys.createApiKey(ctx, p, { name: 'smoke', scopes: ['messages:send', 'messages:read', 'balance:read'] });
      const raw = (key as { raw?: string; key?: string }).raw ?? (key as { key?: string }).key;
      assert(raw, 'no API key returned');
      const res = await fetch(`${api}/v1/messages`, { method: 'POST', headers: { authorization: `Bearer ${raw}`, 'content-type': 'application/json' }, body: JSON.stringify({ to: '+255754600104', body: 'Smoke test via the API', type: 'transactional' }) });
      const body = (await res.json()) as { id?: string; status?: string };
      assert(res.status === 201 && body.id, `POST /v1/messages returned ${res.status}`);
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 500));
        const s = (await (await fetch(`${api}/v1/messages/${body.id}`, { headers: { authorization: `Bearer ${raw}` } })).json()) as { status?: string };
        if (s.status === 'delivered') return `message ${body.id} delivered in about ${(i + 1) / 2} s`;
      }
      throw new Error('not delivered within 20 s (is the worker running?)');
    });
  } else skip('API send delivered by the worker', 'API or worker not running');

  const failed = results.filter((r) => r.ok === false).length;
  const passed = results.filter((r) => r.ok === true).length;
  const skipped = results.filter((r) => r.ok === 'skipped').length;
  console.info(`\nSmoke test: ${passed} passed, ${failed} failed, ${skipped} skipped`);
  if (failed) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
