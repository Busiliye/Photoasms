import { lt } from '@/lib/lt';
import Link from 'next/link';
import { messaging } from '@photoasms/services';
import { Badge, Button, Card, PageTitle, Table, when } from '@/components/ui';
import { fmt, getCtx, requireCustomer } from '@/lib/server';

export const metadata = { title: 'Messages' };
const STATUSES = ['', 'queued', 'sent', 'delivered', 'failed', 'rejected', 'expired', 'cancelled'];

export default async function Messages({ searchParams }: { searchParams: Promise<{ id?: string; status?: string; to?: string; campaignId?: string; cursor?: string }> }) {
  const L = await lt();
  const p = await requireCustomer();
  const sp = await searchParams;
  const ctx = getCtx();
  const detail = sp.id ? await messaging.getMessage(ctx, p, sp.id).catch(() => null) : null;
  const r = await messaging.listMessages(ctx, p, { status: sp.status || undefined, to: sp.to || undefined, campaignId: sp.campaignId || undefined, cursor: sp.cursor, limit: 50 });
  const q = (extra: Record<string, string>) => `/app/messages?${new URLSearchParams({ ...(sp.status ? { status: sp.status } : {}), ...(sp.to ? { to: sp.to } : {}), ...(sp.campaignId ? { campaignId: sp.campaignId } : {}), ...extra })}`;
  return (
    <>
      <PageTitle>{L('Messages', 'Jumbe')}</PageTitle>
      {detail && (
        <Card title={`${L('Message to', 'Ujumbe kwa')} ${detail.toE164}`} className="mb-4">
          <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{detail.body}</p>
          <p className="mt-2 text-sm">{L('Status', 'Hali')} <Badge>{detail.status}</Badge> · {detail.network ?? 'unknown network'} · {detail.segments} segment(s) · {fmt(detail.priceMicros, detail.currency)} · sender {detail.senderName}</p>
          <Table head={[L('Time', 'Muda'), L('Event', 'Tukio'), L('Detail', 'Maelezo')]} rows={detail.events.map((e) => [when(e.at), e.status, e.detail ?? ''])} empty={L('No events yet.', 'Bado hakuna matukio.')} />
        </Card>
      )}
      <Card>
        <form className="mb-3 grid gap-2 sm:grid-cols-4" action="/app/messages">
          <input name="to" defaultValue={sp.to} placeholder={L('Phone number', 'Namba ya simu')} className="rounded-lg border border-slate-300 px-3 py-2" aria-label={L('Phone number', 'Namba ya simu')} />
          <select name="status" defaultValue={sp.status ?? ''} className="rounded-lg border border-slate-300 bg-white px-3 py-2" aria-label={L('Status', 'Hali')}>{STATUSES.map((s) => <option key={s} value={s}>{s || 'Any status'}</option>)}</select>
          {sp.campaignId && <input type="hidden" name="campaignId" value={sp.campaignId} />}
          <Button kind="navy">{L('Filter', 'Chuja')}</Button>
        </form>
        <Table head={[L('To', 'Kwa'), L('Network', 'Mtandao'), L('Status', 'Hali'), L('Segments', 'Sehemu'), L('Price', 'Bei'), L('Sent', 'Zimetumwa')]} rows={r.items.map((m) => [<Link key={m.id} href={q({ id: m.id })} className="font-mono text-navy underline">{m.toE164}</Link>, m.network ?? '—', <Badge key="b">{m.status}</Badge>, m.segments, fmt(m.priceMicros, m.currency), when(m.submittedAt ?? m.createdAt)])} empty={L('No messages match.', 'Hakuna jumbe zinazolingana.')} />
        {r.nextCursor && <Link className="mt-3 inline-block text-sm text-navy underline" href={q({ cursor: r.nextCursor })}>{L('More →', 'Zaidi →')}</Link>}
      </Card>
    </>
  );
}
