import Link from 'next/link';
import { NETWORKS } from '@photoasms/core';
import { admin, listAudit, payments } from '@photoasms/services';
import { accountStatusAction, adjustAction, impersonateAction, overrideAction } from '@/app/admin/actions';
import { Badge, Button, Card, Field, Notice, PageTitle, Select, Stat, Table, when } from '@/components/ui';
import { fmt, getCtx, requireStaffPage } from '@/lib/server';

export default async function Customer({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const p = await requireStaffPage();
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
      <PageTitle sub={<>TIN {a.tin ?? '—'} · Reg {a.regNo ?? '—'} · {a.type} · created {when(a.createdAt)}</>}>{a.name} <Badge>{a.status}</Badge></PageTitle>
      <Notice sp={await searchParams} />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Available" value={a.balance ? fmt(a.balance.available, cur) : '—'} />
        <Stat label="Held" value={a.balance ? fmt(a.balance.held, cur) : '—'} />
        <Stat label="Test credit only" value={a.testCreditOnly ? 'Yes' : 'No'} />
        <Stat label="Members" value={a.memberships.length} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Members">
          <Table head={['Name', 'Login', 'Role']} rows={a.memberships.map((m) => [m.user.name ?? '—', m.user.phoneE164 ?? m.user.email ?? '', m.role])} />
          {can('support') && <form action={impersonateAction} className="mt-3"><input type="hidden" name="accountId" value={a.id} /><Button kind="ghost">View as customer (read-only)</Button></form>}
        </Card>
        {can('support') && (
          <Card title="Account status">
            <form action={accountStatusAction} className="space-y-3">
              <input type="hidden" name="id" value={a.id} />
              <Select label="Status" name="status" defaultValue={a.status} options={[['active', 'Active'], ['review', 'Under review'], ['suspended', 'Suspended']]} />
              <Field label="Reason (logged)" name="reason" required />
              <Button kind={a.status === 'active' ? 'danger' : 'navy'}>Update status</Button>
            </form>
            <p className="mt-2 text-xs text-muted">Suspending pauses all running and scheduled campaigns.</p>
          </Card>
        )}
        {can('finance') && (
          <Card title="Manual adjustment">
            <form action={adjustAction} className="space-y-3">
              <input type="hidden" name="accountId" value={a.id} />
              <Select label="Direction" name="direction" options={[['credit', 'Credit (add)'], ['debit', 'Debit (remove)']]} />
              <Field label={`Amount (${cur})`} name="amount" required inputMode="decimal" />
              <Field label="Reason (logged)" name="reason" required />
              <Button kind="navy">Post adjustment</Button>
            </form>
          </Card>
        )}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Price overrides">
          <Table head={['Network', 'Currency', 'Price']} rows={a.rateOverrides.map((o) => [o.network, o.currency, fmt(o.retailMicros, o.currency, 'rate')])} empty="Uses the standard price list." />
          {can('finance') && (
            <form action={overrideAction} className="mt-3 grid gap-2 sm:grid-cols-4">
              <input type="hidden" name="accountId" value={a.id} />
              <Select label="Network" name="network" options={NETWORKS} />
              <Select label="Currency" name="currency" defaultValue={cur} options={['TZS', 'USD']} />
              <Field label="Price per segment (empty = remove)" name="retail" inputMode="decimal" />
              <div className="self-end"><Button kind="ghost">Save</Button></div>
            </form>
          )}
        </Card>
        <Card title="Sender IDs">
          <Table head={['Name', 'Networks']} rows={a.senderIds.map((s) => [s.name, s.networks.map((n) => `${n.network}: ${n.status}`).join(', ')])} empty="None." />
        </Card>
        <Card title="Recent payments">
          <Table head={['Reference', 'Method', 'Amount', 'Status', 'Date']} rows={pays.items.map((x) => [x.reference, x.method, fmt(x.amountMicros, x.currency), <Badge key="b">{x.status}</Badge>, when(x.createdAt)])} />
        </Card>
        <Card title="Recent campaigns">
          <Table head={['Name', 'Status', 'Recipients', 'Created']} rows={campaigns.map((c) => [c.name, <Badge key="b">{c.status}</Badge>, c.totalRecipients, when(c.createdAt)])} />
        </Card>
      </div>
      <Card title="Audit trail" className="mt-4" actions={<Link className="text-sm text-navy underline" href={`/admin/audit?accountId=${a.id}`}>All</Link>}>
        <Table head={['Time', 'Action', 'By']} rows={log.items.map((l) => [when(l.at), l.action, `${l.actorType}${l.actorId ? ` ${l.actorId.slice(-6)}` : ''}`])} />
      </Card>
    </>
  );
}
