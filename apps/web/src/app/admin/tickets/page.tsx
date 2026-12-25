import { support } from '@photoasms/services';
import { ticketAction } from '@/app/admin/actions';
import { Card, Notice, PageTitle, when } from '@/components/ui';
import { getCtx, requireStaffPage } from '@/lib/server';

export default async function Tickets({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; status?: string }> }) {
  const p = await requireStaffPage(['support']);
  const sp = await searchParams;
  const list = await support.listTickets(getCtx(), p, sp.status === 'closed' ? 'closed' : 'open');
  return (
    <>
      <PageTitle sub={<a className="underline" href={sp.status === 'closed' ? '/admin/tickets' : '/admin/tickets?status=closed'}>{sp.status === 'closed' ? 'Show open' : 'Show closed'}</a>}>Support tickets</PageTitle>
      <Notice sp={sp} />
      {!list.length && <p className="text-sm text-muted">No tickets.</p>}
      <div className="grid gap-3">
        {list.map((t) => (
          <Card key={t.id} title={t.subject} actions={t.status === 'open' ? <form action={ticketAction}><input type="hidden" name="id" value={t.id} /><button className="text-sm text-navy underline">Close</button></form> : undefined}>
            <p className="text-xs text-muted">{t.name} · {t.contact}{t.account ? ` · ${t.account.name}` : ''} · {when(t.createdAt)}</p>
            <p className="mt-2 whitespace-pre-wrap text-sm">{t.body}</p>
          </Card>
        ))}
      </div>
    </>
  );
}
