import { lt } from '@/lib/lt';
import { senderIds } from '@photoasms/services';
import { senderDecisionAction } from '@/app/admin/actions';
import { Badge, Button, Card, Notice, PageTitle, when } from '@/components/ui';
import { getCtx, requireStaffPage } from '@/lib/server';

export default async function Senders({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const p = await requireStaffPage(['support']);
  const L = await lt();
  const q = await senderIds.senderQueue(getCtx(), p);
  return (
    <>
      <PageTitle sub={L("Each network decides separately. Mark 'submitted' when you have sent the request to the network, then approve or reject when they answer.", 'Kila mtandao huamua peke yake. Weka "imewasilishwa" ukishatuma ombi kwa mtandao, kisha idhinisha au kataa wakijibu.')}>{L('Sender ID queue', 'Foleni ya majina ya mtumaji')}</PageTitle>
      <Notice sp={await searchParams} />
      {!q.length && <p className="text-sm text-muted">{L('No sender IDs waiting.', 'Hakuna majina ya mtumaji yanayosubiri.')}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {q.map((r) => (
          <Card key={r.id} title={<>{r.senderId.name} · {r.network} <Badge>{r.status}</Badge></>}>
            <p className="text-sm"><strong>{r.senderId.account.name}</strong> · TIN {r.senderId.account.tin ?? '—'} · {L('Reg', 'Usajili')} {r.senderId.account.regNo ?? '—'}</p>
            <p className="mt-1 text-sm">{L('Purpose', 'Madhumuni')}: {r.senderId.purpose}</p>
            <p className="mt-1 rounded bg-slate-50 p-2 text-sm">{r.senderId.sampleText}</p>
            <p className="mt-1 text-xs text-muted">{L('Requested', 'Iliombwa')} {when(r.senderId.createdAt)}</p>
            <ul className="mt-2 text-sm">{r.senderId.documents.map((d) => <li key={d.id}><a className="text-navy underline" href={`/admin/download/document?id=${d.id}`}>{d.filename}</a> ({Math.round(d.sizeBytes / 1024)} KB)</li>)}</ul>
            <form action={senderDecisionAction} className="mt-3 flex flex-wrap items-center gap-2">
              <input type="hidden" name="senderIdId" value={r.senderIdId} />
              <input type="hidden" name="network" value={r.network} />
              {r.status === 'pending' && <Button name="status" value="submitted" kind="ghost">{L('Mark submitted', 'Weka imewasilishwa')}</Button>}
              <Button name="status" value="approved">{L('Approve', 'Idhinisha')}</Button>
              <input name="reason" placeholder={L('Reason (needed to reject)', 'Sababu (inahitajika kukataa)')} aria-label={L('Reason', 'Sababu')} className="rounded border border-slate-300 px-2 py-1 text-sm" />
              <Button name="status" value="rejected" kind="danger">{L('Reject', 'Kataa')}</Button>
            </form>
          </Card>
        ))}
      </div>
    </>
  );
}
