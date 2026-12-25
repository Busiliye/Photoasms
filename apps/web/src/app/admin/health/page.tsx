import { ops } from '@photoasms/services';
import { Card, PageTitle, Stat, Table, when } from '@/components/ui';
import { getCtx, queueInspector, requireStaffPage } from '@/lib/server';

export const dynamic = 'force-dynamic';

const yes = (ok: boolean, good = 'OK', bad = 'Problem') => <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${ok ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>{ok ? good : bad}</span>;

export default async function HealthPage() {
  await requireStaffPage();
  const s = await ops.healthSnapshot(getCtx(), queueInspector());
  const failedTotal = s.queues.stats.reduce((a, q) => a + q.failed, 0);
  return (
    <>
      <PageTitle sub={`Checked ${when(new Date(s.at))}. Reload the page to check again.`}>System health</PageTitle>
      <div className="mb-4 grid gap-3 sm:grid-cols-5">
        <Stat label="Database" value={<span className="flex items-center gap-2">{yes(s.database.ok)} <span className="text-sm text-muted">{s.database.latencyMs} ms</span></span>} />
        <Stat label="Job queue (Redis)" value={yes(s.queues.ok)} />
        <Stat label="Failed jobs (kept 7 days)" value={failedTotal.toLocaleString('en')} />
        <Stat label="Stuck queued messages" value={s.messages.stuckQueued.toLocaleString('en')} />
        <Stat label="Ledger drift" value={yes(s.ledger.walletsWithDrift === 0, 'None', `${s.ledger.walletsWithDrift} wallets`)} />
      </div>
      {s.database.error && <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800">Database: {s.database.error}</p>}
      {s.queues.error && <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800">Queue: {s.queues.error}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Queues">
          <Table head={['Queue', 'Waiting', 'Delayed', 'Running', 'Failed']} rows={s.queues.stats.map((q) => [q.name, String(q.waiting), String(q.delayed), String(q.active), String(q.failed)])} empty="Queue counts unavailable." />
          <p className="mt-2 text-xs text-muted">Delayed jobs include sends spread out by the send-rate limit and retries waiting for their backoff.</p>
        </Card>
        <Card title="SMS providers">
          <Table head={['Provider', 'Active', 'Last check', 'Balance', 'Checked']} rows={s.providers.map((p) => [p.name, p.active ? 'yes' : 'no', yes(p.healthy, 'Healthy', 'Unreachable'), p.balance ?? '—', p.lastCheckedAt ? when(new Date(p.lastCheckedAt)) : 'never'])} empty="No providers configured." />
          <p className="mt-2 text-xs text-muted">The worker checks the active provider every 30 minutes and alerts staff when the balance is low.</p>
        </Card>
        <Card title="Messages in the last 24 hours">
          <Table head={['Status', 'Messages']} rows={Object.entries(s.messages.last24h).map(([k, v]) => [k, v.toLocaleString('en')])} empty="No messages in the last 24 hours." />
        </Card>
        <Card title="Payments">
          <p className="text-sm">Mobile money payments pending for more than 30 minutes: <strong>{s.payments.pendingOver30min}</strong></p>
          <p className="mt-2 text-xs text-muted">The worker reconciles pending payments with the payment provider every 5 minutes.</p>
        </Card>
      </div>
      <Card title="Most recent failed jobs" className="mt-4">
        <Table head={['When', 'Queue', 'Job', 'Attempts', 'Reason']} rows={s.failedJobs.map((j) => [j.at ? when(new Date(j.at)) : '—', j.queue, j.name, String(j.attemptsMade), <span key={j.id} className="break-all text-xs">{j.failedReason ?? ''}</span>])} empty="No failed jobs." />
      </Card>
    </>
  );
}
