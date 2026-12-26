import { lt } from '@/lib/lt';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ledger, reports } from '@photoasms/services';
import { Badge, Card, LinkButton, Notice, PageTitle, Stat, Table, when } from '@/components/ui';
import { fmt, getCtx, requireCustomer } from '@/lib/server';

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const L = await lt();
  const p = await requireCustomer();
  const t = await getTranslations('dash');
  const ctx = getCtx();
  const accountId = p.accountId!;
  const [account, user, wallet] = await Promise.all([
    ctx.db.account.findUniqueOrThrow({ where: { id: accountId } }),
    ctx.db.user.findUniqueOrThrow({ where: { id: p.userId! } }),
    ledger.walletOf(ctx.db, accountId),
  ]);
  const bal = wallet ? await ledger.walletBalances(ctx.db, wallet.id) : { available: 0n, held: 0n };
  const to = new Date();
  const from = new Date(to.getTime() - 30 * 864e5);
  const [summary, contacts, senders, paid, campaigns] = await Promise.all([
    reports.messageSummary(ctx, p, { from, to }),
    ctx.db.contact.count({ where: { accountId } }),
    ctx.db.senderId.count({ where: { accountId } }),
    ctx.db.payment.count({ where: { accountId, status: 'succeeded' } }),
    ctx.db.campaign.findMany({ where: { accountId }, orderBy: { createdAt: 'desc' }, take: 5 }),
  ]);
  const total = summary.reduce((a, r) => a + r.messages, 0);
  const delivered = summary.filter((r) => r.status === 'delivered').reduce((a, r) => a + r.messages, 0);
  const steps: [boolean, string, string][] = [
    [!!user.phoneVerifiedAt, t('c1'), '/app/settings'],
    [paid > 0, t('c2'), '/app/wallet'],
    [contacts > 0, t('c3'), '/app/contacts'],
    [senders > 0, t('c4'), '/app/sender-ids'],
    [campaigns.length > 0, t('c5'), '/app/send'],
  ];
  const cur = account.walletCurrency;
  return (
    <>
      <PageTitle>{t('welcome')}{user.name ? `, ${user.name}` : ''}</PageTitle>
      <Notice sp={await searchParams} />
      {account.testCreditOnly && <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{t('testCredit')}</p>}
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label={t('balance')} value={<span data-testid="balance">{fmt(bal.available, cur)}</span>} />
        <Stat label={t('held')} value={fmt(bal.held, cur)} />
        <Stat label={t('sent30')} value={total.toLocaleString('en')} />
        <Stat label={t('delivered')} value={total ? `${Math.round((delivered / total) * 100)}%` : '—'} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={t('checklist')}>
          <ul className="space-y-2 text-sm">
            {steps.map(([done, label, href]) => (
              <li key={label} className="flex items-center gap-2">
                <span aria-hidden className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-xs ${done ? 'bg-ok text-white' : 'border border-slate-300'}`}>{done ? '✓' : ''}</span>
                <Link href={href} className={done ? 'text-muted line-through' : 'font-medium text-navy underline'}>{label}</Link>
                <span className="sr-only">{done ? '(done)' : '(to do)'}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={t('recent')} className="lg:col-span-2" actions={<LinkButton href="/app/send">{L('Send SMS', 'Tuma SMS')}</LinkButton>}>
          <Table head={[L('Name', 'Jina'), L('Status', 'Hali'), L('Recipients', 'Wapokeaji'), L('Cost', 'Gharama'), L('Created', 'Iliundwa')]} rows={campaigns.map((c) => [<Link key={c.id} className="text-navy underline" href={`/app/campaigns/${c.id}`}>{c.name}</Link>, <Badge key="s">{c.status}</Badge>, c.totalRecipients.toLocaleString('en'), fmt(c.finalCostMicros || c.estCostMicros, c.currency), when(c.createdAt)])} />
        </Card>
      </div>
    </>
  );
}
