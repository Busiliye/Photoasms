import Link from 'next/link';
import { reports } from '@photoasms/services';
import { Card, Notice, PageTitle, Stat, Table, when } from '@/components/ui';
import { fmt, getCtx, queueDepth, requireStaffPage } from '@/lib/server';

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const p = await requireStaffPage();
  const d = await reports.adminDashboard(getCtx(), p, () => queueDepth().catch(() => ({})));
  return (
    <>
      <PageTitle sub="Today, Tanzania time">Platform overview</PageTitle>
      <Notice sp={await searchParams} />
      <div className="mb-4 grid gap-3 sm:grid-cols-5">
        <Stat label="Messages today" value={d.messagesToday.toLocaleString('en')} />
        <Stat label="Bank transfers to approve" value={<Link className="underline" href="/admin/payments?status=pending&method=bank_transfer">{d.pendingBank}</Link>} />
        <Stat label="Sender IDs waiting" value={<Link className="underline" href="/admin/senders">{d.pendingSenders}</Link>} />
        <Stat label="Campaigns in review" value={<Link className="underline" href="/admin/review">{d.pendingReview}</Link>} />
        <Stat label="Open tickets" value={<Link className="underline" href="/admin/tickets">{d.openTickets}</Link>} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Messages by status (today)">
          <Table head={['Status', 'Count']} rows={d.byStatus.map((s) => [s.status, s.count.toLocaleString('en')])} empty="No messages today." />
        </Card>
        <Card title="Providers">
          <Table head={['Provider', 'Healthy', 'Balance', 'Checked']} rows={d.providers.map((x) => [x.name, x.healthy ? 'yes' : 'NO', x.lastBalanceMicros != null ? fmt(x.lastBalanceMicros, x.lastBalanceCurrency ?? 'TZS') : '—', when(x.lastCheckedAt)])} />
        </Card>
        <Card title="Queues (waiting jobs)">
          {d.queues ? <Table head={['Queue', 'Waiting']} rows={Object.entries(d.queues).map(([k, v]) => [k, String(v)])} /> : <p className="text-sm text-muted">Queue depth unavailable.</p>}
        </Card>
      </div>
      {d.finance && (
        <Card title="Revenue today" className="mt-4">
          <Table head={['Currency', 'Revenue', 'Upstream cost', 'Margin', 'Messages', 'Top-ups']} rows={d.finance.byCurrency.map((c) => [c.currency, fmt(c.revenueMicros, c.currency), fmt(c.costMicros, c.currency), fmt(c.marginMicros, c.currency), c.messages.toLocaleString('en'), fmt(c.topupsMicros, c.currency)])} />
          <p className="mt-2 text-xs text-muted">{d.finance.note}</p>
        </Card>
      )}
    </>
  );
}
