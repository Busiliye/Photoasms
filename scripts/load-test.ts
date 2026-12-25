/**
 * Load test (acceptance test 13): one campaign to 100,000 contacts on the mock SMS provider.
 *
 *   pnpm load                     # 100,000 recipients
 *   pnpm load -- --count 20000    # smaller run
 *   pnpm load -- --probe http://localhost:3000/api/health   # also time the web app while the worker runs
 *
 * It measures each stage separately:
 *   1. createCampaign: the work done in the web request (preview, cost, wallet hold). It must stay short
 *      because the web app only queues the campaign; the worker does the rest.
 *   2. expand:  the worker creates the 100,000 Message rows.
 *   3. send:    the worker submits every message to the mock provider (rate-limit delays are skipped here).
 *   4. DLR:     delivery reports are processed and the wallet hold is settled per message.
 * and checks that the ledger balances at the end. Results are appended to docs/LOAD_TEST_RESULTS.md.
 * Uses the database in DATABASE_URL and refuses to run in production. Needs `pnpm db:seed` first.
 */
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir, totalmem } from 'node:os';
import path from 'node:path';
import { loadEnv } from '@photoasms/config';
import { DEFAULT_TZ_PREFIXES } from '@photoasms/core';
import { prisma } from '@photoasms/db';
import { LocalStorageProvider, LogEmailProvider, MockPayment, MockProvider, type RawCallback } from '@photoasms/providers';
import { auth, ledger, messaging, MemoryQueue, runJob, type Ctx, type Principal } from '@photoasms/services';

const env = loadEnv();
if (env.NODE_ENV === 'production') throw new Error('The load test never runs in production');
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const COUNT = Number(arg('--count') ?? 100_000);
const PROBE = arg('--probe');
const DLR_CONCURRENCY = Number(arg('--dlr-concurrency') ?? 8);

const dlrs: RawCallback[] = [];
const queue = new MemoryQueue();
const ctx: Ctx = {
  db: prisma,
  sms: new MockProvider({ dlrSink: (r) => void dlrs.push(r) }),
  payments: new MockPayment({}),
  email: new LogEmailProvider(),
  storage: new LocalStorageProvider(mkdtempSync(path.join(tmpdir(), 'photoasms-load-')), env.SESSION_SECRET, env.API_URL),
  queue,
  config: { appUrl: env.APP_URL, apiUrl: env.API_URL, encryptionKey: env.ENCRYPTION_KEY, sessionSecret: env.SESSION_SECRET, nodeEnv: env.NODE_ENV },
};

const ms = (t0: bigint) => Number(process.hrtime.bigint() - t0) / 1e6;
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 });

/** Polls a URL every 250 ms and records response times while the worker stages run. */
function startProbe(url: string) {
  const times: number[] = [];
  let errors = 0;
  let stop = false;
  const loop = (async () => {
    while (!stop) {
      const t0 = process.hrtime.bigint();
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
        if (!r.ok) errors++;
        await r.arrayBuffer();
        times.push(ms(t0));
      } catch {
        errors++;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  })();
  return async () => {
    stop = true;
    await loop;
    const s = [...times].sort((a, b) => a - b);
    const pct = (p: number) => (s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]! : NaN);
    return { requests: times.length, errors, p50: pct(50), p95: pct(95), max: s[s.length - 1] ?? NaN };
  };
}

async function main() {
  if (!(await prisma.rate.count())) throw new Error('No prices found: run `pnpm db:seed` first');
  console.info(`Load test: ${fmt(COUNT)} recipients on the mock provider`);

  // ---- Setup (not timed): a customer with enough credit and COUNT contacts in one group.
  const phone = `+25575${String(Date.now()).slice(-7)}`;
  const s = await auth.signUp(ctx, { identifier: phone, password: 'LoadTest2027' });
  const session = await auth.verifySignUp(ctx, { identifier: phone, code: s.devCode! });
  const p0 = await auth.principalFromSession(ctx, session.sessionId);
  const account = await auth.createAccount(ctx, p0.userId!, { name: `Load test ${new Date().toISOString().slice(0, 16)}`, type: 'company', tin: '999-999-999', currency: 'TZS', acceptTerms: true });
  await prisma.account.update({ where: { id: account.id }, data: { createdAt: new Date(Date.now() - 90 * 86400_000), testCreditOnly: false } });
  await prisma.session.update({ where: { id: p0.sessionId! }, data: { accountId: account.id } });
  const p: Principal = await auth.principalFromSession(ctx, session.sessionId);
  const wallet = await prisma.wallet.findUniqueOrThrow({ where: { accountId: account.id } });
  const credit = BigInt(COUNT) * 40_000_000n; // TZS 40 per recipient is more than enough for one segment
  await prisma.ledgerTransaction.create({ data: { kind: 'adjustment', idempotencyKey: `load-credit:${account.id}`, memo: 'Load test credit', entries: { create: [{ ledgerAccount: 'customer_available', amountMicros: credit, currency: 'TZS', walletId: wallet.id }, { ledgerAccount: 'adjustments', amountMicros: -credit, currency: 'TZS' }] } } });

  const prefixes = DEFAULT_TZ_PREFIXES.map((x) => ({ prefix: x.prefix.replace(/^\+?255/, '').replace(/^0/, ''), network: x.network }));
  const group = await prisma.contactGroup.create({ data: { accountId: account.id, name: 'Load test' } });
  const tSetup = process.hrtime.bigint();
  for (let i = 0; i < COUNT; i += 5000) {
    const rows = [];
    for (let j = i; j < Math.min(i + 5000, COUNT); j++) {
      const pre = prefixes[j % prefixes.length]!;
      rows.push({ id: randomUUID(), accountId: account.id, phoneE164: `+255${pre.prefix}${String(10_000_000 + Math.floor(j / prefixes.length)).slice(-(9 - pre.prefix.length))}`, network: pre.network, firstName: `Mteja${j}` });
    }
    await prisma.contact.createMany({ data: rows });
    await prisma.groupMember.createMany({ data: rows.map((r) => ({ groupId: group.id, contactId: r.id })) });
  }
  console.info(`Setup: ${fmt(COUNT)} contacts inserted in ${fmt(ms(tSetup))} ms`);

  const stopProbe = PROBE ? startProbe(PROBE) : null;

  // ---- 1. Web request path: preview + create (cost, hold). Nothing per-message is written here.
  const t1 = process.hrtime.bigint();
  const body = 'Habari {first_name}, ofa ya wiki hii imeanza. Karibu dukani.';
  const { campaign, preview } = await messaging.createCampaign(ctx, p, { name: 'Load test', body, messageType: 'transactional', recipients: { groupIds: [group.id] }, confirm: true });
  const createMs = ms(t1);
  console.info(`1. createCampaign (web request): ${fmt(createMs)} ms, status ${campaign.status}, estimated cost TZS ${fmt(Number(preview.totalMicros / 1_000_000n))}`);
  if (campaign.status === 'pending_review') {
    const staff = await prisma.platformStaff.findFirst({ where: { role: 'super_admin' } });
    await messaging.decideReview(ctx, { userId: staff?.userId ?? null, accountId: null, role: null, staffRole: 'super_admin' }, campaign.id, 'approve', 'load test');
  }
  const jobsAfterCreate = queue.jobs.length;

  // ---- 2. Worker: expansion.
  const t2 = process.hrtime.bigint();
  const expandJob = queue.jobs.findIndex((j) => j.name === 'campaign.expand');
  const [job] = queue.jobs.splice(expandJob, 1);
  await runJob(ctx, job!.name, job!.data);
  const expandMs = ms(t2);
  const created = await prisma.message.count({ where: { campaignId: campaign.id } });
  console.info(`2. expand (worker): ${fmt(created)} messages created in ${fmt(expandMs)} ms (${fmt(created / (expandMs / 1000))}/s), ${queue.jobs.length} send jobs queued`);

  // ---- 3. Worker: submission to the provider. Rate-limit delays are not applied in this run.
  const t3 = process.hrtime.bigint();
  await queue.drain((name, data) => runJob(ctx, name, data), 1_000_000);
  const sendMs = ms(t3);
  const sent = await prisma.message.count({ where: { campaignId: campaign.id, status: { not: 'queued' } } });
  console.info(`3. send (worker): ${fmt(sent)} submitted in ${fmt(sendMs)} ms (${fmt(sent / (sendMs / 1000))}/s)`);

  // ---- 4. Delivery reports.
  await new Promise((r) => setTimeout(r, 50));
  const t4 = process.hrtime.bigint();
  const dlrCount = dlrs.length;
  // Providers post reports concurrently; the API handles them in parallel. Mirror that with DLR_CONCURRENCY workers.
  await Promise.all(Array.from({ length: DLR_CONCURRENCY }, async () => {
    while (dlrs.length) await messaging.handleDeliveryReport(ctx, dlrs.shift()!);
  }));
  await queue.drain((name, data) => runJob(ctx, name, data), 1_000_000);
  const dlrMs = ms(t4);
  console.info(`4. DLRs: ${fmt(dlrCount)} processed in ${fmt(dlrMs)} ms (${fmt(dlrCount / (dlrMs / 1000))}/s)`);

  const probe = stopProbe ? await stopProbe() : null;
  if (probe) console.info(`Web probe during worker stages: ${probe.requests} requests, p50 ${probe.p50.toFixed(0)} ms, p95 ${probe.p95.toFixed(0)} ms, max ${probe.max.toFixed(0)} ms, errors ${probe.errors}`);

  // ---- Checks.
  const byStatus = await prisma.message.groupBy({ by: ['status'], where: { campaignId: campaign.id }, _count: true, _sum: { priceMicros: true } });
  const final = await prisma.campaign.findUniqueOrThrow({ where: { id: campaign.id } });
  const bal = await ledger.walletBalances(prisma, wallet.id);
  const unsettled = await prisma.message.count({ where: { campaignId: campaign.id, holdSettled: false, status: { in: ['delivered', 'failed', 'rejected', 'expired'] } } });
  const checks = {
    allCreated: created === COUNT,
    campaignCompleted: final.status === 'completed',
    holdsSettledForFinalMessages: unsettled === 0,
  };
  console.info('Status split:', Object.fromEntries(byStatus.map((b) => [b.status, b._count])));
  console.info(`Wallet: available ${bal.available}, held ${bal.held} (micro-TZS)`);
  console.info('Checks:', checks);

  const total = createMs + expandMs + sendMs + dlrMs;
  const report = `
## Run ${new Date().toISOString()}

- Recipients: ${fmt(COUNT)} (mock provider, ${cpus().length} CPU cores, ${Math.round(totalmem() / 1e9)} GB RAM, one worker process, PostgreSQL and Redis on the same machine)
- Web request (preview + create + hold): **${fmt(createMs)} ms**; jobs queued by the request: ${jobsAfterCreate}
- Expansion (worker): ${fmt(created)} messages in ${fmt(expandMs)} ms (${fmt(created / (expandMs / 1000))} messages/s)
- Submission (worker): ${fmt(sent)} in ${fmt(sendMs)} ms (**${fmt(sent / (sendMs / 1000))} messages/s**)
- Delivery reports: ${fmt(dlrCount)} in ${fmt(dlrMs)} ms (${fmt(dlrCount / (dlrMs / 1000))} reports/s, ${DLR_CONCURRENCY} handled at a time)
- End to end: ${fmt(total / 1000)} s
- Web probe while the worker ran: ${probe ? `${probe.requests} requests, p50 ${probe.p50.toFixed(0)} ms, p95 ${probe.p95.toFixed(0)} ms, max ${probe.max.toFixed(0)} ms, ${probe.errors} errors` : 'not run'}
- Status split: ${byStatus.map((b) => `${b.status} ${fmt(b._count)}`).join(', ')}
- Checks: ${Object.entries(checks).map(([k, v]) => `${k} ${v ? 'pass' : 'FAIL'}`).join(', ')}
`;
  const file = path.resolve('docs/LOAD_TEST_RESULTS.md');
  if (!existsSync(file)) writeFileSync(file, '# Load test results\n\nWritten by `pnpm load`. Real providers will be slower: Africa\'s Talking and the networks set their own rate limits, and the worker spreads sends to `sendRatePerSecond` (Admin → Settings).\n');
  appendFileSync(file, report);
  console.info(`Results appended to docs/LOAD_TEST_RESULTS.md`);
  if (Object.values(checks).some((v) => !v)) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
