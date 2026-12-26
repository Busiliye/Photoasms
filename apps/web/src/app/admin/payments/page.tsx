import { lt, ls } from '@/lib/lt';
import Link from 'next/link';
import { payments } from '@photoasms/services';
import { bankDecisionAction, reconcileAction, refundAction } from '@/app/admin/actions';
import { Badge, Button, Card, Notice, PageTitle, Table, when } from '@/components/ui';
import { fmt, getCtx, requireStaffPage } from '@/lib/server';

export default async function Payments({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; status?: string; method?: string; cursor?: string }> }) {
  const p = await requireStaffPage(['finance']);
  const L = await lt();
  const S = await ls();
  const sp = await searchParams;
  const ctx = getCtx();
  const [pendingBank, list] = await Promise.all([
    payments.listPayments(ctx, { status: 'pending', method: 'bank_transfer', limit: 50 }),
    payments.listPayments(ctx, { status: sp.status || undefined, method: sp.method || undefined, cursor: sp.cursor, limit: 50 }),
  ]);
  void p;
  return (
    <>
      <PageTitle>{L('Payments', 'Malipo')}</PageTitle>
      <Notice sp={sp} />
      <Card title={L('Bank transfers waiting for approval', 'Uhamisho wa benki unaosubiri idhini')} className="mb-4" actions={<form action={reconcileAction}><Button kind="ghost">{L('Run mobile-money reconciliation now', 'Linganisha malipo ya pesa kwa simu sasa')}</Button></form>}>
        <Table head={[L('Customer', 'Mteja'), L('Amount', 'Kiasi'), L('Bank ref', 'Kumbukumbu ya benki'), L('Proof', 'Uthibitisho'), L('Reported', 'Imeripotiwa'), L('Decision', 'Uamuzi')]} rows={pendingBank.items.map((x) => [
          <Link key="a" className="text-navy underline" href={`/admin/customers/${x.accountId}`}>{x.account.name}</Link>,
          fmt(x.amountMicros, x.currency),
          x.bankRef ?? '',
          x.proofDocId ? <a key="p" className="text-navy underline" href={`/admin/download/document?id=${x.proofDocId}`}>{L('View', 'Tazama')}</a> : '—',
          when(x.createdAt),
          <form key="d" action={bankDecisionAction} className="flex flex-wrap gap-1">
            <input type="hidden" name="id" value={x.id} />
            <Button name="op" value="approve">{L('Approve', 'Idhinisha')}</Button>
            <input name="reason" placeholder={L('Reason if rejecting', 'Sababu ukikataa')} aria-label={L('Rejection reason', 'Sababu ya kukataa')} className="rounded border border-slate-300 px-2 text-sm" />
            <Button name="op" value="reject" kind="danger">{L('Reject', 'Kataa')}</Button>
          </form>,
        ])} empty={L('Nothing to approve.', 'Hakuna cha kuidhinisha.')} />
      </Card>
      <Card title={L('All payments', 'Malipo yote')}>
        <form className="mb-3 flex flex-wrap gap-2" action="/admin/payments">
          <select name="status" defaultValue={sp.status ?? ''} aria-label={L('Status', 'Hali')} className="rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">{L('Any status', 'Hali yoyote')}</option>{['pending', 'succeeded', 'failed', 'cancelled', 'refunded'].map((s) => <option key={s} value={s}>{S(s)}</option>)}</select>
          <select name="method" defaultValue={sp.method ?? ''} aria-label={L('Method', 'Njia')} className="rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">{L('Any method', 'Njia yoyote')}</option><option value="mobile_money">{S('mobile_money')}</option><option value="bank_transfer">{S('bank_transfer')}</option></select>
          <Button kind="navy">{L('Filter', 'Chuja')}</Button>
        </form>
        <Table head={[L('Reference', 'Kumbukumbu'), L('Customer', 'Mteja'), L('Method', 'Njia'), L('Amount', 'Kiasi'), L('Refunded', 'Imerejeshwa'), L('Status', 'Hali'), L('Note', 'Maelezo'), L('Date', 'Tarehe'), L('Refund', 'Rejesha')]} rows={list.items.map((x) => [
          x.reference,
          x.account.name,
          `${S(x.method)} · ${x.provider}`,
          fmt(x.amountMicros, x.currency),
          x.refundedMicros ? fmt(x.refundedMicros, x.currency) : '',
          <Badge key="s">{x.status}</Badge>,
          x.failureReason ?? '',
          when(x.createdAt),
          x.status === 'succeeded' ? (
            <form key="r" action={refundAction} className="flex gap-1">
              <input type="hidden" name="id" value={x.id} />
              <input name="amount" placeholder={L('Amount', 'Kiasi')} aria-label={L('Refund amount', 'Kiasi cha kurejesha')} className="w-20 rounded border border-slate-300 px-2 text-sm" />
              <input name="reason" placeholder={L('Reason', 'Sababu')} aria-label={L('Refund reason', 'Sababu ya kurejesha')} className="w-24 rounded border border-slate-300 px-2 text-sm" />
              <Button kind="ghost">{L('Refund', 'Rejesha')}</Button>
            </form>
          ) : '',
        ])} />
        {list.nextCursor && <Link className="mt-3 inline-block text-sm text-navy underline" href={`/admin/payments?${new URLSearchParams({ ...(sp.status ? { status: sp.status } : {}), ...(sp.method ? { method: sp.method } : {}), cursor: list.nextCursor })}`}>{L('More', 'Zaidi')} →</Link>}
      </Card>
    </>
  );
}
