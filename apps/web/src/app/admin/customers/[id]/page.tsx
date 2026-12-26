import { lt, ls } from '@/lib/lt';
import Link from 'next/link';
import { NETWORKS } from '@photoasms/core';
import { admin, listAudit, payments } from '@photoasms/services';
import { accountStatusAction, adjustAction, impersonateAction, overrideAction } from '@/app/admin/actions';
import { Badge, Button, Card, Field, Notice, PageTitle, Select, Stat, Table, when } from '@/components/ui';
import { fmt, getCtx, requireStaffPage } from '@/lib/server';

export default async function Customer({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const p = await requireStaffPage();
  const L = await lt();
  const S = await ls();
  const { id } = await params;
  const ctx = getCtx();
  const a = await admin.getAccountAdmin(ctx, p, id);
  const [pays, campaigns, log] = await Promise.all([
    payments.listPayments(ctx, { accountId: id, limit: 10 }),
    ctx.db.campaign.findMany({ where: { accountId: id }, orderBy: { createdAt: 'desc' }, take: 10 }),
    listAudit(ctx, { accountId: id, limit: 15 }),
  ]);
  const cur = a.walletCurrency;
  const role = p.staffRole!;
  const can = (r: string) => role === 'super_admin' || role === r;
  return (
    <>
      <PageTitle sub={<>TIN {a.tin ?? '—'} · {L('Reg', 'Usajili')} {a.regNo ?? '—'} · {a.type} · {L('created', 'iliundwa')} {when(a.createdAt)}</>}>{a.name} <Badge>{a.status}</Badge></PageTitle>
      <Notice sp={await searchParams} />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label={L('Available', 'Linalopatikana')} value={a.balance ? fmt(a.balance.available, cur) : '—'} />
        <Stat label={L('Held', 'Lililozuiliwa')} value={a.balance ? fmt(a.balance.held, cur) : '—'} />
        <Stat label={L('Test credit only', 'Salio la majaribio tu')} value={a.testCreditOnly ? L('Yes', 'Ndiyo') : L('No', 'Hapana')} />
        <Stat label={L('Members', 'Wanachama')} value={a.memberships.length} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={L('Members', 'Wanachama')}>
          <Table head={[L('Name', 'Jina'), L('Login', 'Kuingia'), L('Role', 'Wadhifa')]} rows={a.memberships.map((m) => [m.user.name ?? '—', m.user.phoneE164 ?? m.user.email ?? '', S(m.role)])} />
          {can('support') && <form action={impersonateAction} className="mt-3"><input type="hidden" name="accountId" value={a.id} /><Button kind="ghost">{L('View as customer (read-only)', 'Tazama kama mteja (kusoma tu)')}</Button></form>}
        </Card>
        {can('support') && (
          <Card title={L('Account status', 'Hali ya akaunti')}>
            <form action={accountStatusAction} className="space-y-3">
              <input type="hidden" name="id" value={a.id} />
              <Select label={L('Status', 'Hali')} name="status" defaultValue={a.status} options={[['active', L('Active', 'Hai')], ['review', L('Under review', 'Inakaguliwa')], ['suspended', L('Suspended', 'Imesimamishwa')]]} />
              <Field label={L('Reason (logged)', 'Sababu (inarekodiwa)')} name="reason" required />
              <Button kind={a.status === 'active' ? 'danger' : 'navy'}>{L('Update status', 'Sasisha hali')}</Button>
            </form>
            <p className="mt-2 text-xs text-muted">{L('Suspending pauses all running and scheduled campaigns.', 'Kusimamisha kunasitisha kampeni zote zinazoendelea na zilizopangwa.')}</p>
          </Card>
        )}
        {can('finance') && (
          <Card title={L('Manual adjustment', 'Marekebisho ya mkono')}>
            <form action={adjustAction} className="space-y-3">
              <input type="hidden" name="accountId" value={a.id} />
              <Select label={L('Direction', 'Mwelekeo')} name="direction" options={[['credit', L('Credit (add)', 'Ongeza')], ['debit', L('Debit (remove)', 'Punguza')]]} />
              <Field label={`${L('Amount', 'Kiasi')} (${cur})`} name="amount" required inputMode="decimal" />
              <Field label={L('Reason (logged)', 'Sababu (inarekodiwa)')} name="reason" required />
              <Button kind="navy">{L('Post adjustment', 'Weka marekebisho')}</Button>
            </form>
          </Card>
        )}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title={L('Price overrides', 'Bei maalum')}>
          <Table head={[L('Network', 'Mtandao'), L('Currency', 'Sarafu'), L('Price', 'Bei')]} rows={a.rateOverrides.map((o) => [o.network, o.currency, fmt(o.retailMicros, o.currency, 'rate')])} empty={L('Uses the standard price list.', 'Inatumia orodha ya bei ya kawaida.')} />
          {can('finance') && (
            <form action={overrideAction} className="mt-3 grid gap-2 sm:grid-cols-4">
              <input type="hidden" name="accountId" value={a.id} />
              <Select label={L('Network', 'Mtandao')} name="network" options={NETWORKS} />
              <Select label={L('Currency', 'Sarafu')} name="currency" defaultValue={cur} options={['TZS', 'USD']} />
              <Field label={L('Price per segment (empty = remove)', 'Bei kwa kipande (tupu = ondoa)')} name="retail" inputMode="decimal" />
              <div className="self-end"><Button kind="ghost">{L('Save', 'Hifadhi')}</Button></div>
            </form>
          )}
        </Card>
        <Card title={L('Sender IDs', 'Majina ya mtumaji')}>
          <Table head={[L('Name', 'Jina'), L('Networks', 'Mitandao')]} rows={a.senderIds.map((s) => [s.name, s.networks.map((n) => `${n.network}: ${S(n.status)}`).join(', ')])} empty={L('None.', 'Hakuna.')} />
        </Card>
        <Card title={L('Recent payments', 'Malipo ya karibuni')}>
          <Table head={[L('Reference', 'Kumbukumbu'), L('Method', 'Njia'), L('Amount', 'Kiasi'), L('Status', 'Hali'), L('Date', 'Tarehe')]} rows={pays.items.map((x) => [x.reference, S(x.method), fmt(x.amountMicros, x.currency), <Badge key="b">{x.status}</Badge>, when(x.createdAt)])} />
        </Card>
        <Card title={L('Recent campaigns', 'Kampeni za karibuni')}>
          <Table head={[L('Name', 'Jina'), L('Status', 'Hali'), L('Recipients', 'Wapokeaji'), L('Created', 'Iliundwa')]} rows={campaigns.map((c) => [c.name, <Badge key="b">{c.status}</Badge>, c.totalRecipients, when(c.createdAt)])} />
        </Card>
      </div>
      <Card title={L('Audit trail', 'Kumbukumbu za ukaguzi')} className="mt-4" actions={<Link className="text-sm text-navy underline" href={`/admin/audit?accountId=${a.id}`}>{L('All', 'Zote')}</Link>}>
        <Table head={[L('Time', 'Muda'), L('Action', 'Kitendo'), L('By', 'Na')]} rows={log.items.map((l) => [when(l.at), l.action, `${l.actorType}${l.actorId ? ` ${l.actorId.slice(-6)}` : ''}`])} />
      </Card>
    </>
  );
}
