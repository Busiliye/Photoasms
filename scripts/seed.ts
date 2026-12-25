/**
 * Seed data: network prefixes (unverified), placeholder prices, the mock provider and routes, scam patterns,
 * an exchange rate placeholder, and the first super admin. Safe to run more than once.
 *   pnpm db:seed            # base data + admin
 *   pnpm db:seed -- --demo  # also a demo customer with contacts (development only)
 */
import { DEFAULT_TZ_PREFIXES, NETWORKS, type NetworkCode } from '@photoasms/core';
import { loadEnv } from '@photoasms/config';
import { prisma } from '@photoasms/db';
import { auth, contacts, MemoryQueue, createContext, payments, SYSTEM } from '@photoasms/services';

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
  for (const code of ['mock', 'africastalking']) {
    const provider = await prisma.provider.upsert({ where: { code }, create: { code, name: code === 'mock' ? 'Mock provider (testing)' : "Africa's Talking", adapter: code, active: code === (env.SMS_PROVIDER ?? 'mock') }, update: {} });
    for (const n of NETWORKS) {
      await prisma.route.upsert({ where: { network_providerId_currency: { network: n, providerId: provider.id, currency: 'TZS' } }, create: { network: n, providerId: provider.id, priority: 1, currency: 'TZS', costMicros: BigInt(Number(UPSTREAM_TZS) * 1e6) }, update: {} });
      await prisma.route.upsert({ where: { network_providerId_currency: { network: n, providerId: provider.id, currency: 'USD' } }, create: { network: n, providerId: provider.id, priority: 1, currency: 'USD', costMicros: BigInt(Math.round(Number(UPSTREAM_USD) * 1e6)) }, update: {} });
    }
  }
  if (!(await prisma.blockedPattern.count())) for (const p of SCAM_PATTERNS) await prisma.blockedPattern.create({ data: { pattern: p.pattern, kind: 'kind' in p ? p.kind : 'word', action: p.action, note: p.note } });
  if (!(await prisma.exchangeRate.count())) await prisma.exchangeRate.create({ data: { base: 'USD', quote: 'TZS', rateMicros: 2_650_000_000n, effectiveDate: new Date() } });

  const email = process.env.SEED_ADMIN_EMAIL ?? (env.NODE_ENV === 'production' ? undefined : 'admin@photoasms.local');
  const password = process.env.SEED_ADMIN_PASSWORD ?? (env.NODE_ENV === 'production' ? undefined : 'ChangeMe2027');
  if (!email || !password) throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to create the first super admin');
  await auth.createStaff(ctx, SYSTEM, { email, name: 'Super admin', role: 'super_admin', password });
  console.info(`Super admin: ${email} (set up 2FA at first login)`);

  if (process.argv.includes('--demo')) {
    if (env.NODE_ENV === 'production') throw new Error('No demo data in production');
    const phone = '+255754000123';
    let user = await prisma.user.findUnique({ where: { phoneE164: phone } });
    if (!user) {
      const s = await auth.signUp(ctx, { identifier: phone, password: 'Demo1234' });
      await auth.verifySignUp(ctx, { identifier: phone, code: s.devCode! });
      user = await prisma.user.findUniqueOrThrow({ where: { phoneE164: phone } });
      const acc = await auth.createAccount(ctx, user.id, { name: 'Duka la Demo', type: 'shop', tin: '100-200-300', currency: 'TZS', acceptTerms: true });
      const p = { userId: user.id, accountId: acc.id, role: 'owner' as const, staffRole: null };
      const g = await contacts.createGroup(ctx, p, 'Wateja wa kawaida');
      const names = ['Amina', 'Baraka', 'Chausiku', 'Daudi', 'Esther', 'Faraji', 'Grace', 'Hamisi'];
      const pre = ['75', '68', '65', '62', '73', '76', '69', '71'];
      for (let i = 0; i < names.length; i++) await contacts.createContact(ctx, p, { phone: `0${pre[i]}${String(5100000 + i * 37)}`, firstName: names[i], groupIds: [g.id] });
      void payments;
      await prisma.ledgerTransaction.create({ data: { kind: 'adjustment', idempotencyKey: `demo-credit:${acc.id}`, memo: 'Demo credit', entries: { create: [{ ledgerAccount: 'customer_available', amountMicros: 50_000_000_000n, currency: 'TZS', walletId: (await prisma.wallet.findUniqueOrThrow({ where: { accountId: acc.id } })).id }, { ledgerAccount: 'adjustments', amountMicros: -50_000_000_000n, currency: 'TZS' }] } } });
      await prisma.account.update({ where: { id: acc.id }, data: { testCreditOnly: false } });
      console.info(`Demo customer: ${phone} / Demo1234 (TZS 50,000 demo credit)`);
    }
  }
  console.info('Seed complete. Prices and prefixes are placeholders: review them in the admin console.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
