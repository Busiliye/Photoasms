import { reports } from '@photoasms/services';
import { Button, Card, PageTitle, Table } from '@/components/ui';
import { fmt, getCtx, requireStaffPage } from '@/lib/server';

export default async function Finance({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const p = await requireStaffPage(['finance', 'support']);
  const sp = await searchParams;
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const toS = sp.to || today;
  const fromS = sp.from || `${toS.slice(0, 8)}01`;
  const r = await reports.platformFinance(getCtx(), p, { from: new Date(`${fromS}T00:00:00+03:00`), to: new Date(`${toS}T23:59:59.999+03:00`) });
  return (
    <>
      <PageTitle sub="Revenue is captured message charges. Cost is what upstream providers charge us per route.">Finance</PageTitle>
      <form className="mb-4 flex flex-wrap items-end gap-2" action="/admin/finance">
        <label className="text-sm"><span className="mb-1 block font-medium">From</span><input type="date" name="from" defaultValue={fromS} className="rounded-lg border border-slate-300 px-3 py-2" /></label>
        <label className="text-sm"><span className="mb-1 block font-medium">To</span><input type="date" name="to" defaultValue={toS} className="rounded-lg border border-slate-300 px-3 py-2" /></label>
        <Button kind="navy">Show</Button>
      </form>
      <Card title="By wallet currency (never mixed)">
        <Table head={['Currency', 'Revenue', 'Cost', 'Margin', 'Messages', 'Net top-ups']} rows={r.byCurrency.map((c) => [c.currency, fmt(c.revenueMicros, c.currency), fmt(c.costMicros, c.currency), fmt(c.marginMicros, c.currency), c.messages.toLocaleString('en'), fmt(c.topupsMicros, c.currency)])} />
      </Card>
      <Card title="Combined view in TZS (reporting only)" className="mt-4">
        {r.combined ? (
          <Table head={['Revenue', 'Cost', 'Margin', 'Rate used']} rows={[[fmt(r.combined.revenueMicros, 'TZS'), fmt(r.combined.costMicros, 'TZS'), fmt(r.combined.marginMicros, 'TZS'), `1 USD = ${(Number(r.combined.rate) / 1e6).toLocaleString('en')} TZS (${r.combined.rateDate.toISOString().slice(0, 10)})`]]} />
        ) : null}
        <p className="mt-2 text-xs text-muted">{r.note}</p>
      </Card>
    </>
  );
}
