import { lt, ls } from '@/lib/lt';
import { ops } from '@photoasms/services';
import { Card, PageTitle, Stat, Table, when } from '@/components/ui';
import { getCtx, queueInspector, requireStaffPage } from '@/lib/server';

export const dynamic = 'force-dynamic';

const yes = (ok: boolean, good: string, bad: string) => <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${ok ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>{ok ? good : bad}</span>;

export default async function HealthPage() {
  await requireStaffPage();
  const L = await lt();
  const S = await ls();
  const s = await ops.healthSnapshot(getCtx(), queueInspector());
  const ok = L('OK', 'Sawa');
  const bad = L('Problem', 'Tatizo');
  const failedTotal = s.queues.stats.reduce((a, q) => a + q.failed, 0);
  return (
    <>
      <PageTitle sub={`${L('Checked', 'Imekaguliwa')} ${when(new Date(s.at))}. ${L('Reload the page to check again.', 'Pakia ukurasa upya kukagua tena.')}`}>{L('System health', 'Afya ya mfumo')}</PageTitle>
      <div className="mb-4 grid gap-3 sm:grid-cols-5">
        <Stat label={L('Database', 'Hifadhidata')} value={<span className="flex items-center gap-2">{yes(s.database.ok, ok, bad)} <span className="text-sm text-muted">{s.database.latencyMs} ms</span></span>} />
        <Stat label={L('Job queue (Redis)', 'Foleni ya kazi (Redis)')} value={yes(s.queues.ok, ok, bad)} />
        <Stat label={L('Failed jobs (kept 7 days)', 'Kazi zilizoshindwa (huhifadhiwa siku 7)')} value={failedTotal.toLocaleString('en')} />
        <Stat label={L('Stuck queued messages', 'Jumbe zilizokwama kwenye foleni')} value={s.messages.stuckQueued.toLocaleString('en')} />
        <Stat label={L('Ledger drift', 'Tofauti ya leja')} value={yes(s.ledger.walletsWithDrift === 0, L('None', 'Hakuna'), `${s.ledger.walletsWithDrift} ${L('wallets', 'pochi')}`)} />
      </div>
      {s.database.error && <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800">{L('Database', 'Hifadhidata')}: {s.database.error}</p>}
      {s.queues.error && <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800">{L('Queue', 'Foleni')}: {s.queues.error}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L('Queues', 'Foleni')}>
          <Table head={[L('Queue', 'Foleni'), L('Waiting', 'Zinasubiri'), L('Delayed', 'Zimecheleweshwa'), L('Running', 'Zinaendelea'), L('Failed', 'Zimeshindwa')]} rows={s.queues.stats.map((q) => [q.name, String(q.waiting), String(q.delayed), String(q.active), String(q.failed)])} empty={L('Queue counts unavailable.', 'Idadi za foleni hazipatikani.')} />
          <p className="mt-2 text-xs text-muted">{L('Delayed jobs include sends spread out by the send-rate limit and retries waiting for their backoff.', 'Kazi zilizocheleweshwa ni pamoja na utumaji uliogawanywa kwa kikomo cha kasi na majaribio mapya yanayosubiri muda wake.')}</p>
        </Card>
        <Card title={L('SMS providers', 'Watoa huduma wa SMS')}>
          <Table head={[L('Provider', 'Mtoa huduma'), L('Active', 'Hai'), L('Last check', 'Ukaguzi wa mwisho'), L('Balance', 'Salio'), L('Checked', 'Imekaguliwa')]} rows={s.providers.map((p) => [p.name, p.active ? L('yes', 'ndiyo') : L('no', 'hapana'), yes(p.healthy, L('Healthy', 'Inafanya kazi'), L('Unreachable', 'Haipatikani')), p.balance ?? '—', p.lastCheckedAt ? when(new Date(p.lastCheckedAt)) : L('never', 'bado')])} empty={L('No providers configured.', 'Hakuna watoa huduma waliowekwa.')} />
          <p className="mt-2 text-xs text-muted">{L('The worker checks the active provider every 30 minutes and alerts staff when the balance is low.', 'Mfumo hukagua mtoa huduma aliye hai kila dakika 30 na huwajulisha wafanyakazi salio likiwa dogo.')}</p>
        </Card>
        <Card title={L('Messages in the last 24 hours', 'Jumbe za saa 24 zilizopita')}>
          <Table head={[L('Status', 'Hali'), L('Messages', 'Jumbe')]} rows={Object.entries(s.messages.last24h).map(([k, v]) => [S(k), v.toLocaleString('en')])} empty={L('No messages in the last 24 hours.', 'Hakuna jumbe katika saa 24 zilizopita.')} />
        </Card>
        <Card title={L('Payments', 'Malipo')}>
          <p className="text-sm">{L('Mobile money payments pending for more than 30 minutes', 'Malipo ya pesa kwa simu yanayosubiri zaidi ya dakika 30')}: <strong>{s.payments.pendingOver30min}</strong></p>
          <p className="mt-2 text-xs text-muted">{L('The worker reconciles pending payments with the payment provider every 5 minutes.', 'Mfumo hulinganisha malipo yanayosubiri na mtoa huduma wa malipo kila dakika 5.')}</p>
        </Card>
      </div>
      <Card title={L('Most recent failed jobs', 'Kazi zilizoshindwa karibuni')} className="mt-4">
        <Table head={[L('When', 'Lini'), L('Queue', 'Foleni'), L('Job', 'Kazi'), L('Attempts', 'Majaribio'), L('Reason', 'Sababu')]} rows={s.failedJobs.map((j) => [j.at ? when(new Date(j.at)) : '—', j.queue, j.name, String(j.attemptsMade), <span key={j.id} className="break-all text-xs">{j.failedReason ?? ''}</span>])} empty={L('No failed jobs.', 'Hakuna kazi zilizoshindwa.')} />
      </Card>
    </>
  );
}
