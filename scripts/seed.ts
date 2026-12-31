/**
 * Seed data: network prefixes (unverified), placeholder prices, the mock provider and routes, scam patterns,
 * an exchange rate placeholder, and the first super admin. Safe to run more than once.
 *   pnpm db:seed               # base data + staff; outside production also the demo customers below
 *   pnpm db:seed -- --no-demo  # base data + first super admin only
 * Demo data (never in production): support and finance staff, a TZS and a USD demo customer, each with an
 * owner and an agent, contacts in groups, and one completed demo campaign with delivery reports.
 * All demo passwords are printed at the end: CHANGE THEM BEFORE PRODUCTION.
 */
import { DEFAULT_TZ_PREFIXES, NETWORKS, type NetworkCode } from '@photoasms/core';
import { loadEnv } from '@photoasms/config';
import { prisma } from '@photoasms/db';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LocalStorageProvider, LogEmailProvider, MockPayment, MockProvider, type RawCallback } from '@photoasms/providers';
import { auth, contacts, MemoryQueue, createContext, messaging, payments, runJob, SYSTEM, type Ctx, type Principal } from '@photoasms/services';

const env = loadEnv();
const ctx = createContext({ env, queue: new MemoryQueue() });

// Placeholder retail prices per SMS segment (excluding VAT). Replace them in Admin → Pricing before launch.
const TZS: Record<NetworkCode, [number, string][]> = Object.fromEntries(NETWORKS.map((n) => [n, [[0, '25'], [10_000, '22'], [100_000, '19']]])) as never;
const USD: Record<NetworkCode, [number, string][]> = Object.fromEntries(NETWORKS.map((n) => [n, [[0, '0.0120'], [10_000, '0.0105'], [100_000, '0.0090']]])) as never;
const UPSTREAM_TZS = '16'; // placeholder cost per segment
const UPSTREAM_USD = '0.0065';

const SCAM_PATTERNS = [
  { pattern: 'pesa imetumwa kimakosa', action: 'block', note: 'Wrong-transfer reversal scam' },
  { pattern: 'nimekutumia pesa kimakosa', action: 'block', note: 'Wrong-transfer reversal scam' },
  { pattern: 'tuma kwa namba hii', action: 'review', note: 'Asks to send money to a number' },
  { pattern: 'umeshinda zawadi', action: 'review', note: 'Prize scam' },
  { pattern: 'you have won', action: 'review', note: 'Prize scam' },
  { pattern: 'akaunti yako imefungwa', action: 'review', note: 'Account blocked phishing' },
  { pattern: 'your account has been blocked', action: 'review', note: 'Account blocked phishing' },
  { pattern: 'reversal', action: 'review', note: 'Mobile money reversal' },
  { pattern: '(m-?pesa|airtel money|mixx|halopesa).{0,40}(pin|nenosiri)', action: 'block', kind: 'regex', note: 'Asks for a mobile money PIN' },
] as const;

async function main() {
  for (const p of DEFAULT_TZ_PREFIXES) await prisma.networkPrefix.upsert({ where: { prefix: p.prefix }, create: { prefix: p.prefix, network: p.network, verified: false, note: 'Seed value: verify with the networks before production' }, update: {} });
  for (const n of NETWORKS) {
    for (const [minSegments, v] of TZS[n]) await prisma.rate.upsert({ where: { network_currency_minSegments: { network: n, currency: 'TZS', minSegments } }, create: { network: n, currency: 'TZS', minSegments, retailMicros: BigInt(Math.round(Number(v) * 1e6)) }, update: {} });
    for (const [minSegments, v] of USD[n]) await prisma.rate.upsert({ where: { network_currency_minSegments: { network: n, currency: 'USD', minSegments } }, create: { network: n, currency: 'USD', minSegments, retailMicros: BigInt(Math.round(Number(v) * 1e6)) }, update: {} });
  }
  for (const code of ['mock', 'africastalking', 'nextsms']) {
    const provider = await prisma.provider.upsert({ where: { code }, create: { code, name: code === 'mock' ? 'Mock provider (testing)' : code === 'nextsms' ? 'NextSMS' : "Africa's Talking", adapter: code, active: code === (env.SMS_PROVIDER ?? 'mock') }, update: {} });
    for (const n of NETWORKS) {
      await prisma.route.upsert({ where: { network_providerId_currency: { network: n, providerId: provider.id, currency: 'TZS' } }, create: { network: n, providerId: provider.id, priority: 1, currency: 'TZS', costMicros: BigInt(Number(UPSTREAM_TZS) * 1e6) }, update: {} });
      await prisma.route.upsert({ where: { network_providerId_currency: { network: n, providerId: provider.id, currency: 'USD' } }, create: { network: n, providerId: provider.id, priority: 1, currency: 'USD', costMicros: BigInt(Math.round(Number(UPSTREAM_USD) * 1e6)) }, update: {} });
    }
  }
  if (!(await prisma.blockedPattern.count())) for (const p of SCAM_PATTERNS) await prisma.blockedPattern.create({ data: { pattern: p.pattern, kind: 'kind' in p ? p.kind : 'word', action: p.action, note: p.note } });
  if (!(await prisma.exchangeRate.count())) await prisma.exchangeRate.create({ data: { base: 'USD', quote: 'TZS', rateMicros: 2_650_000_000n, effectiveDate: new Date() } });

  const email = process.env.SEED_ADMIN_EMAIL ?? (env.NODE_ENV === 'production' ? undefined : 'admin@photoasms.local');
  const password = process.env.SEED_ADMIN_PASSWORD ?? (env.NODE_ENV === 'production' ? undefined : 'ChangeMe2027');
  const haveAdmin = (await prisma.platformStaff.count({ where: { role: 'super_admin' } })) > 0;
  // Once a super admin exists in production, the first-run password is no longer needed and can be deleted from .env.
  if (env.NODE_ENV === 'production' && haveAdmin && !password) console.info('Super admin already exists; SEED_ADMIN_PASSWORD not needed.');
  else {
    if (!email || !password) throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to create the first super admin');
    await auth.createStaff(ctx, SYSTEM, { email, name: 'Super admin', role: 'super_admin', password });
    console.info(`Super admin: ${email} (set up 2FA at first login)`);
  }

  const wantDemo = env.NODE_ENV !== 'production' && !process.argv.includes('--no-demo');
  if (process.argv.includes('--demo') && env.NODE_ENV === 'production') throw new Error('No demo data in production');
  if (wantDemo) await seedDemo(password ?? 'ChangeMe2027');
  console.info('Seed complete. Prices and prefixes are placeholders: review them in the admin console.');
}

const DEMO_PASSWORD = 'Demo1234';

/** Demo staff, customers, contacts and one finished campaign. Idempotent: skipped if the demo owner exists. */
async function seedDemo(adminPassword: string) {
  const logins: string[] = [];
  for (const [email, name, role] of [['support@photoasms.local', 'Support (demo)', 'support'], ['finance@photoasms.local', 'Finance (demo)', 'finance']] as const) {
    await auth.createStaff(ctx, SYSTEM, { email, name, role, password: adminPassword });
    logins.push(`  ${role.padEnd(12)} ${email} / ${adminPassword} (staff: set up 2FA at first login)`);
  }
  const finance = await prisma.user.findUniqueOrThrow({ where: { email: 'finance@photoasms.local' } });
  const financeP: Principal = { userId: finance.id, accountId: null, role: null, staffRole: 'finance' };

  // A context with in-process mocks so the demo campaign finishes during seeding.
  const dlrs: RawCallback[] = [];
  const queue = new MemoryQueue();
  const demoCtx: Ctx = { ...ctx, queue, sms: new MockProvider({ dlrSink: (r) => void dlrs.push(r) }), payments: new MockPayment({}), email: new LogEmailProvider(), storage: new LocalStorageProvider(mkdtempSync(path.join(tmpdir(), 'photoasms-seed-')), env.SESSION_SECRET, env.API_URL) };

  const customers = [
    { currency: 'TZS' as const, name: 'Duka la Demo', type: 'shop', owner: '+255754000123', agent: '+255754000124', group: 'Wateja wa kawaida', topUp: '50000' },
    { currency: 'USD' as const, name: 'Demo Safaris Ltd', type: 'company', owner: '+255754000223', agent: '+255754000224', group: 'Tour guests', topUp: '100' },
  ];
  for (const c of customers) {
    if (await prisma.user.findUnique({ where: { phoneE164: c.owner } })) {
      logins.push(`  ${c.currency} owner    ${c.owner} / ${DEMO_PASSWORD} (already seeded)`, `  ${c.currency} agent    ${c.agent} / ${DEMO_PASSWORD}`);
      continue;
    }
    const s = await auth.signUp(demoCtx, { identifier: c.owner, password: DEMO_PASSWORD });
    const session = await auth.verifySignUp(demoCtx, { identifier: c.owner, code: s.devCode! });
    const owner = await prisma.user.findUniqueOrThrow({ where: { phoneE164: c.owner } });
    const acc = await auth.createAccount(demoCtx, owner.id, { name: c.name, type: c.type, tin: c.currency === 'TZS' ? '100-200-300' : '400-500-600', currency: c.currency, acceptTerms: true });
    // Older than the new-account window, so the demo campaign is not held by the new-account limits.
    await prisma.account.update({ where: { id: acc.id }, data: { createdAt: new Date(Date.now() - 60 * 86400_000), testCreditOnly: false } });
    await prisma.session.update({ where: { id: (await auth.principalFromSession(demoCtx, session.sessionId)).sessionId! }, data: { accountId: acc.id } });
    const p = await auth.principalFromSession(demoCtx, session.sessionId);

    const a = await auth.signUp(demoCtx, { identifier: c.agent, password: DEMO_PASSWORD });
    await auth.verifySignUp(demoCtx, { identifier: c.agent, code: a.devCode! });
    const agent = await prisma.user.findUniqueOrThrow({ where: { phoneE164: c.agent } });
    await prisma.membership.create({ data: { userId: agent.id, accountId: acc.id, role: 'agent' } });

    // Top-up: TZS by mock mobile money, USD by a bank transfer approved by the finance user.
    if (c.currency === 'TZS') {
      const payCallbacks: RawCallback[] = [];
      const payCtx: Ctx = { ...demoCtx, payments: new MockPayment({ callbackSink: (r) => void payCallbacks.push(r) }) };
      await payments.startMobileTopUp(payCtx, p, { amount: c.topUp, msisdn: c.owner });
      await new Promise((r) => setTimeout(r, 20));
      for (const cb of payCallbacks) await payments.handlePaymentCallback(payCtx, cb);
    } else {
      const bank = await payments.requestBankTransfer(demoCtx, p, { amount: c.topUp, bankRef: 'DEMO-TT-0001' });
      await payments.approveBankTransfer(demoCtx, financeP, (bank as { id: string }).id);
    }

    const g = await contacts.createGroup(demoCtx, p, c.group);
    const names = c.currency === 'TZS' ? ['Amina', 'Baraka', 'Chausiku', 'Daudi', 'Esther', 'Faraji', 'Grace', 'Hamisi'] : ['Anna', 'Ben', 'Clara', 'David', 'Eva', 'Felix'];
    const pre = ['75', '68', '65', '62', '73', '76', '69', '71'];
    for (let i = 0; i < names.length; i++) await contacts.createContact(demoCtx, p, { phone: `0${pre[i]}${String((c.currency === 'TZS' ? 5_100_000 : 6_200_000) + i * 37)}`, firstName: names[i], groupIds: [g.id] });

    const body = c.currency === 'TZS' ? 'Habari {first_name}, karibu Duka la Demo. Bidhaa mpya zimefika leo!' : 'Hello {first_name}, your safari pickup is confirmed for 07:00 tomorrow.';
    const { campaign } = await messaging.createCampaign(demoCtx, p, { name: c.currency === 'TZS' ? 'Bidhaa mpya (demo)' : 'Pickup reminder (demo)', body, messageType: 'transactional', recipients: { groupIds: [g.id] }, confirm: true });
    if (campaign.status === 'pending_review') {
      const support = await prisma.user.findUniqueOrThrow({ where: { email: 'support@photoasms.local' } });
      await messaging.decideReview(demoCtx, { userId: support.id, accountId: null, role: null, staffRole: 'support' }, campaign.id, 'approve', 'demo data');
    }
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 5));
      const ran = await queue.drain((n, d) => runJob(demoCtx, n, d));
      let handled = 0;
      while (dlrs.length) {
        await messaging.handleDeliveryReport(demoCtx, dlrs.shift()!);
        handled++;
      }
      if (!ran && !handled) break;
    }
    const done = await prisma.campaign.findUniqueOrThrow({ where: { id: campaign.id } });
    logins.push(`  ${c.currency} owner    ${c.owner} / ${DEMO_PASSWORD} (${c.name}; demo campaign ${done.status})`, `  ${c.currency} agent    ${c.agent} / ${DEMO_PASSWORD}`);
  }
  console.info(['', 'Demo logins (CHANGE BEFORE PRODUCTION):', ...logins, ''].join('\n'));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
