import { lt } from '@/lib/lt';
import { reports } from '@photoasms/services';
import { Button, Card, PageTitle, Table } from '@/components/ui';
import { fmt, getCtx, requireCustomer } from '@/lib/server';

export const metadata = { title: 'Reports' };

export default async function Reports({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const L = await lt();
  const p = await requireCustomer();
  const sp = await searchParams;
  const ctx = getCtx();
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const toS = sp.to || today;
  const fromS = sp.from || new Date(new Date(`${toS}T00:00:00+03:00`).getTime() - 29 * 864e5 + 3 * 3600_000).toISOString().slice(0, 10);
  const range = { from: new Date(`${fromS}T00:00:00+03:00`), to: new Date(`${toS}T23:59:59.999+03:00`) };
  const [spend, summary] = await Promise.all([reports.spendOverTime(ctx, p, range), reports.messageSummary(ctx, p, range)]);
  const max = spend.days.reduce((m, d) => (d.micros > m ? d.micros : m), 0n);
  const total = spend.days.reduce((a, d) => a + d.micros, 0n);
  const byStatus = new Map<string, number>();
  const byNetwork = new Map<string, { messages: number; segments: number; delivered: number }>();
  for (const r of summary) {
    byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + r.messages);
    const n = byNetwork.get(r.network) ?? { messages: 0, segments: 0, delivered: 0 };
    n.messages += r.messages;
    n.segments += r.segments;
    if (r.status === 'delivered') n.delivered += r.messages;
    byNetwork.set(r.network, n);
  }
  const qs = `from=${fromS}&to=${toS}`;
  return (
    <>
      <PageTitle>{L('Reports', 'Ripoti')}</PageTitle>
      <form className="mb-4 flex flex-wrap items-end gap-2" action="/app/reports">
        <label className="text-sm"><span className="mb-1 block font-medium">{L('From', 'Kuanzia')}</span><input type="date" name="from" defaultValue={fromS} className="rounded-lg border border-slate-300 px-3 py-2" /></label>
        <label className="text-sm"><span className="mb-1 block font-medium">{L('To', 'Kwa')}</span><input type="date" name="to" defaultValue={toS} className="rounded-lg border border-slate-300 px-3 py-2" /></label>
        <Button kind="navy">{L('Show', 'Onyesha')}</Button>
        <span className="ml-auto flex flex-wrap gap-3 text-sm">
          <a className="text-navy underline" href={`/app/download/messages?${qs}&format=csv`}>{L('Messages CSV', 'Jumbe CSV')}</a>
          <a className="text-navy underline" href={`/app/download/messages?${qs}&format=xlsx`}>{L('Messages Excel', 'Jumbe Excel')}</a>
          <a className="text-navy underline" href={`/app/download/transactions?${qs}&format=xlsx`}>{L('Transactions Excel', 'Miamala Excel')}</a>
        </span>
      </form>
      <Card title={`${L('Spend per day', 'Matumizi kwa siku')} · ${L('total', 'jumla')} ${fmt(total, spend.currency)}`}>
        {spend.days.length ? (
          <div className="flex h-40 items-end gap-1 overflow-x-auto" role="img" aria-label={`${L('Daily spend from', 'Matumizi ya kila siku kuanzia')} ${fromS} ${L('to', 'hadi')} ${toS}`}>
            {spend.days.map((d) => (
              <div key={d.day} className="flex min-w-6 flex-1 flex-col items-center justify-end" title={`${d.day}: ${fmt(d.micros, spend.currency)}`}>
                <div className="w-full rounded-t bg-navy" style={{ height: `${max ? Math.max(4, Number((d.micros * 100n) / max)) : 0}%` }} />
                <span className="mt-1 text-[10px] text-muted">{d.day.slice(5)}</span>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-muted">{L('No spend in this period.', 'Hakuna matumizi katika kipindi hiki.')}</p>}
      </Card>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title={L('Messages by status', 'Jumbe kwa hali')}>
          <Table head={[L('Status', 'Hali'), L('Messages', 'Jumbe')]} rows={[...byStatus.entries()].map(([s, n]) => [s, n.toLocaleString('en')])} empty={L('No messages in this period.', 'Hakuna jumbe katika kipindi hiki.')} />
        </Card>
        <Card title={L('By network', 'Kwa mtandao')}>
          <Table head={[L('Network', 'Mtandao'), L('Messages', 'Jumbe'), L('Segments', 'Sehemu'), L('Delivery rate', 'Kiwango cha kufika')]} rows={[...byNetwork.entries()].map(([k, v]) => [k, v.messages.toLocaleString('en'), v.segments.toLocaleString('en'), v.messages ? `${Math.round((v.delivered / v.messages) * 100)}%` : '—'])} empty={L('No messages in this period.', 'Hakuna jumbe katika kipindi hiki.')} />
        </Card>
      </div>
    </>
  );
}
