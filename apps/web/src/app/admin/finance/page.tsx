import { lt, lx } from '@/lib/lt';
import { reports } from '@photoasms/services';
import { Button, Card, PageTitle, Table } from '@/components/ui';
import { fmt, getCtx, requireStaffPage } from '@/lib/server';

export default async function Finance({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const p = await requireStaffPage(['finance', 'support']);
  const L = await lt();
  const X = await lx();
  const sp = await searchParams;
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const toS = sp.to || today;
  const fromS = sp.from || `${toS.slice(0, 8)}01`;
  const r = await reports.platformFinance(getCtx(), p, { from: new Date(`${fromS}T00:00:00+03:00`), to: new Date(`${toS}T23:59:59.999+03:00`) });
  return (
    <>
      <PageTitle sub={L('Revenue is captured message charges. Cost is what upstream providers charge us per route.', 'Mapato ni gharama za jumbe zilizokatwa. Gharama ni kile watoa huduma wanachotutoza kwa kila njia.')}>{L('Finance', 'Fedha')}</PageTitle>
      <form className="mb-4 flex flex-wrap items-end gap-2" action="/admin/finance">
        <label className="text-sm"><span className="mb-1 block font-medium">{L('From', 'Kuanzia')}</span><input type="date" name="from" defaultValue={fromS} className="rounded-lg border border-slate-300 px-3 py-2" /></label>
        <label className="text-sm"><span className="mb-1 block font-medium">{L('To', 'Hadi')}</span><input type="date" name="to" defaultValue={toS} className="rounded-lg border border-slate-300 px-3 py-2" /></label>
        <Button kind="navy">{L('Show', 'Onyesha')}</Button>
      </form>
      <Card title={L('By wallet currency (never mixed)', 'Kwa sarafu ya pochi (hazichanganywi)')}>
        <Table head={[L('Currency', 'Sarafu'), L('Revenue', 'Mapato'), L('Cost', 'Gharama'), L('Margin', 'Faida'), L('Messages', 'Jumbe'), L('Net top-ups', 'Salio halisi lililoongezwa')]} rows={r.byCurrency.map((c) => [c.currency, fmt(c.revenueMicros, c.currency), fmt(c.costMicros, c.currency), fmt(c.marginMicros, c.currency), c.messages.toLocaleString('en'), fmt(c.topupsMicros, c.currency)])} />
      </Card>
      <Card title={L('Combined view in TZS (reporting only)', 'Mwonekano wa pamoja kwa TZS (kwa ripoti tu)')} className="mt-4">
        {r.combined ? (
          <Table head={[L('Revenue', 'Mapato'), L('Cost', 'Gharama'), L('Margin', 'Faida'), L('Rate used', 'Kiwango kilichotumika')]} rows={[[fmt(r.combined.revenueMicros, 'TZS'), fmt(r.combined.costMicros, 'TZS'), fmt(r.combined.marginMicros, 'TZS'), `1 USD = ${(Number(r.combined.rate) / 1e6).toLocaleString('en')} TZS (${r.combined.rateDate.toISOString().slice(0, 10)})`]]} />
        ) : null}
        <p className="mt-2 text-xs text-muted">{X(r.note)}</p>
      </Card>
    </>
  );
}
