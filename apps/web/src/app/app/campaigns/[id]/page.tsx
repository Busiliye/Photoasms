import Link from 'next/link';
import { messaging } from '@photoasms/services';
import { campaignControlAction } from '@/app/app/actions';
import { Badge, Button, Card, Notice, PageTitle, Stat, Table, when } from '@/components/ui';
import { fmt, getCtx, requireCustomer } from '@/lib/server';

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const p = await requireCustomer();
  const { id } = await params;
  const ctx = getCtx();
  const { campaign: c, stats } = await messaging.getCampaign(ctx, p, id);
  const recent = await messaging.listMessages(ctx, p, { campaignId: id, limit: 20 });
  const count = (s: string) => stats.filter((x) => x.status === s).reduce((a, x) => a + x.count, 0);
  const canPause = ['queued', 'sending', 'scheduled', 'waiting_quiet_hours'].includes(c.status);
  const canResume = c.status === 'paused';
  const canCancel = !['completed', 'cancelled', 'failed'].includes(c.status);
  const control = (op: string, label: string, kind: 'ghost' | 'danger' = 'ghost') => (
    <form action={campaignControlAction}>
      <input type="hidden" name="id" value={c.id} />
      <input type="hidden" name="op" value={op} />
      <Button kind={kind}>{label}</Button>
    </form>
  );
  return (
    <>
      <PageTitle sub={<>Created {when(c.createdAt)} · {c.messageType} · sender {c.senderName ?? 'default'}</>}>{c.name} <Badge>{c.status}</Badge></PageTitle>
      <Notice sp={await searchParams} />
      <div className="mb-4 grid gap-3 sm:grid-cols-5">
        <Stat label="Recipients" value={c.totalRecipients.toLocaleString('en')} />
        <Stat label="Sent" value={(count('sent') + count('delivered') + count('failed')).toLocaleString('en')} />
        <Stat label="Delivered" value={count('delivered').toLocaleString('en')} />
        <Stat label="Failed" value={(count('failed') + count('rejected') + count('expired')).toLocaleString('en')} />
        <Stat label={c.finalCostMicros ? 'Final cost' : 'Estimated cost'} value={fmt(c.finalCostMicros || c.estCostMicros, c.currency)} />
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {canPause && control('pause', 'Pause')}
        {canResume && control('resume', 'Resume')}
        {canCancel && control('cancel', 'Cancel and refund unsent', 'danger')}
        <a className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold" href={`/app/download/messages?campaignId=${c.id}&format=csv`}>Export CSV</a>
        <a className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold" href={`/app/download/messages?campaignId=${c.id}&format=xlsx`}>Export Excel</a>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Message">
          <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{c.body}</p>
          <p className="mt-2 text-xs text-muted">{c.encoding} · {c.segments} segment(s) each{c.scheduledAt ? ` · scheduled ${when(c.scheduledAt)}` : ''}</p>
        </Card>
        <Card title="By network">
          <Table head={['Network', 'Status', 'Messages', 'Cost']} rows={stats.map((s) => [s.network ?? 'UNKNOWN', <Badge key="b">{s.status}</Badge>, s.count.toLocaleString('en'), fmt(s.priceMicros, c.currency)])} empty="Messages are being prepared." />
        </Card>
      </div>
      <Card title="Latest messages" className="mt-4">
        <Table head={['To', 'Network', 'Status', 'Error', 'Updated']} rows={recent.items.map((m) => [<Link key={m.id} href={`/app/messages?id=${m.id}`} className="font-mono text-navy underline">{m.toE164}</Link>, m.network ?? '—', <Badge key="b">{m.status}</Badge>, m.errorCode ?? '', when(m.finalAt ?? m.submittedAt ?? m.createdAt)])} />
        <Link className="mt-3 inline-block text-sm text-navy underline" href={`/app/messages?campaignId=${c.id}`}>All messages →</Link>
      </Card>
    </>
  );
}
