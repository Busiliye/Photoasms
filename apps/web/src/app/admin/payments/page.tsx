import Link from 'next/link';
import { payments } from '@photoasms/services';
import { bankDecisionAction, reconcileAction, refundAction } from '@/app/admin/actions';
import { Badge, Button, Card, Notice, PageTitle, Table, when } from '@/components/ui';
import { fmt, getCtx, requireStaffPage } from '@/lib/server';

export default async function Payments({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; status?: string; method?: string; cursor?: string }> }) {
  const p = await requireStaffPage(['finance']);
  const sp = await searchParams;
  const ctx = getCtx();
  const [pendingBank, list] = await Promise.all([
    payments.listPayments(ctx, { status: 'pending', method: 'bank_transfer', limit: 50 }),
    payments.listPayments(ctx, { status: sp.status || undefined, method: sp.method || undefined, cursor: sp.cursor, limit: 50 }),
  ]);
  void p;
  return (
    <>
      <PageTitle>Payments</PageTitle>
      <Notice sp={sp} />
      <Card title="Bank transfers waiting for approval" className="mb-4" actions={<form action={reconcileAction}><Button kind="ghost">Run mobile-money reconciliation now</Button></form>}>
        <Table head={['Customer', 'Amount', 'Bank ref', 'Proof', 'Reported', 'Decision']} rows={pendingBank.items.map((x) => [
          <Link key="a" className="text-navy underline" href={`/admin/customers/${x.accountId}`}>{x.account.name}</Link>,
          fmt(x.amountMicros, x.currency),
          x.bankRef ?? '',
          x.proofDocId ? <a key="p" className="text-navy underline" href={`/admin/download/document?id=${x.proofDocId}`}>View</a> : '—',
          when(x.createdAt),
          <form key="d" action={bankDecisionAction} className="flex flex-wrap gap-1">
            <input type="hidden" name="id" value={x.id} />
            <Button name="op" value="approve">Approve</Button>
            <input name="reason" placeholder="Reason if rejecting" aria-label="Rejection reason" className="rounded border border-slate-300 px-2 text-sm" />
            <Button name="op" value="reject" kind="danger">Reject</Button>
          </form>,
        ])} empty="Nothing to approve." />
      </Card>
      <Card title="All payments">
        <form className="mb-3 flex flex-wrap gap-2" action="/admin/payments">
          <select name="status" defaultValue={sp.status ?? ''} aria-label="Status" className="rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">Any status</option>{['pending', 'succeeded', 'failed', 'cancelled', 'refunded'].map((s) => <option key={s}>{s}</option>)}</select>
          <select name="method" defaultValue={sp.method ?? ''} aria-label="Method" className="rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">Any method</option><option value="mobile_money">mobile money</option><option value="bank_transfer">bank transfer</option></select>
          <Button kind="navy">Filter</Button>
        </form>
        <Table head={['Reference', 'Customer', 'Method', 'Amount', 'Refunded', 'Status', 'Note', 'Date', 'Refund']} rows={list.items.map((x) => [
          x.reference,
          x.account.name,
          `${x.method.replace('_', ' ')} · ${x.provider}`,
          fmt(x.amountMicros, x.currency),
          x.refundedMicros ? fmt(x.refundedMicros, x.currency) : '',
          <Badge key="s">{x.status}</Badge>,
          x.failureReason ?? '',
          when(x.createdAt),
          x.status === 'succeeded' ? (
            <form key="r" action={refundAction} className="flex gap-1">
              <input type="hidden" name="id" value={x.id} />
              <input name="amount" placeholder="Amount" aria-label="Refund amount" className="w-20 rounded border border-slate-300 px-2 text-sm" />
              <input name="reason" placeholder="Reason" aria-label="Refund reason" className="w-24 rounded border border-slate-300 px-2 text-sm" />
              <Button kind="ghost">Refund</Button>
            </form>
          ) : '',
        ])} />
        {list.nextCursor && <Link className="mt-3 inline-block text-sm text-navy underline" href={`/admin/payments?${new URLSearchParams({ ...(sp.status ? { status: sp.status } : {}), ...(sp.method ? { method: sp.method } : {}), cursor: list.nextCursor })}`}>More →</Link>}
      </Card>
    </>
  );
}
