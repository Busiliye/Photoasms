import Link from 'next/link';
import { lt, ls, lx } from '@/lib/lt';
import { reports } from '@photoasms/services';
import { Card, Notice, PageTitle, Stat, Table, when } from '@/components/ui';
import { fmt, getCtx, queueDepth, requireStaffPage } from '@/lib/server';

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const p = await requireStaffPage();
  const L = await lt();
  const S = await ls();
  const X = await lx();
  const d = await reports.adminDashboard(getCtx(), p, () => queueDepth().catch(() => ({})));
  return (
    <>
      <PageTitle sub={L('Today, Tanzania time', 'Leo, saa za Tanzania')}>{L('Platform overview', 'Muhtasari wa jukwaa')}</PageTitle>
      <Notice sp={await searchParams} />
      <div className="mb-4 grid gap-3 sm:grid-cols-5">
        <Stat label={L('Messages today', 'Jumbe za leo')} value={d.messagesToday.toLocaleString('en')} />
        <Stat label={L('Bank transfers to approve', 'Uhamisho wa benki wa kuidhinisha')} value={<Link className="underline" href="/admin/payments?status=pending&method=bank_transfer">{d.pendingBank}</Link>} />
        <Stat label={L('Sender IDs waiting', 'Majina ya mtumaji yanayosubiri')} value={<Link className="underline" href="/admin/senders">{d.pendingSenders}</Link>} />
        <Stat label={L('Campaigns in review', 'Kampeni zinazokaguliwa')} value={<Link className="underline" href="/admin/review">{d.pendingReview}</Link>} />
        <Stat label={L('Open tickets', 'Tiketi zilizo wazi')} value={<Link className="underline" href="/admin/tickets">{d.openTickets}</Link>} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={L('Messages by status (today)', 'Jumbe kwa hali (leo)')}>
          <Table head={[L('Status', 'Hali'), L('Count', 'Idadi')]} rows={d.byStatus.map((s) => [S(s.status), s.count.toLocaleString('en')])} empty={L('No messages today.', 'Hakuna jumbe leo.')} />
        </Card>
        <Card title={L('Providers', 'Watoa huduma')}>
          <Table head={[L('Provider', 'Mtoa huduma'), L('Healthy', 'Inafanya kazi'), L('Balance', 'Salio'), L('Checked', 'Imekaguliwa')]} rows={d.providers.map((x) => [x.name, x.healthy ? L('yes', 'ndiyo') : L('NO', 'HAPANA'), x.lastBalanceMicros != null ? fmt(x.lastBalanceMicros, x.lastBalanceCurrency ?? 'TZS') : '—', when(x.lastCheckedAt)])} />
        </Card>
        <Card title={L('Queues (waiting jobs)', 'Foleni (kazi zinazosubiri)')}>
          {d.queues ? <Table head={[L('Queue', 'Foleni'), L('Waiting', 'Zinasubiri')]} rows={Object.entries(d.queues).map(([k, v]) => [k, String(v)])} /> : <p className="text-sm text-muted">{L('Queue depth unavailable.', 'Idadi ya foleni haipatikani.')}</p>}
        </Card>
      </div>
      {d.finance && (
        <Card title={L('Revenue today', 'Mapato ya leo')} className="mt-4">
          <Table head={[L('Currency', 'Sarafu'), L('Revenue', 'Mapato'), L('Upstream cost', 'Gharama kwa watoa huduma'), L('Margin', 'Faida'), L('Messages', 'Jumbe'), L('Top-ups', 'Salio lililoongezwa')]} rows={d.finance.byCurrency.map((c) => [c.currency, fmt(c.revenueMicros, c.currency), fmt(c.costMicros, c.currency), fmt(c.marginMicros, c.currency), c.messages.toLocaleString('en'), fmt(c.topupsMicros, c.currency)])} />
          <p className="mt-2 text-xs text-muted">{X(d.finance.note)}</p>
        </Card>
      )}
    </>
  );
}
