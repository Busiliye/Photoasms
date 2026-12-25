import { messaging } from '@photoasms/services';
import { reviewDecisionAction } from '@/app/admin/actions';
import { Button, Card, Notice, PageTitle, when } from '@/components/ui';
import { fmt, getCtx, requireStaffPage } from '@/lib/server';

export default async function Review({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireStaffPage(['support']);
  const items = await messaging.reviewQueue(getCtx());
  return (
    <>
      <PageTitle sub="New accounts' first campaigns and messages that match review patterns wait here. Rejecting cancels and refunds.">Review queue</PageTitle>
      <Notice sp={await searchParams} />
      {!items.length && <p className="text-sm text-muted">Nothing to review.</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {items.map((i) => (
          <Card key={i.id} title={`${i.campaign.account.name} · ${i.campaign.name}`}>
            <p className="text-xs text-muted">Account created {when(i.campaign.account.createdAt)} · {i.reason}</p>
            <p className="mt-2 whitespace-pre-wrap rounded bg-slate-50 p-2 text-sm">{i.campaign.body}</p>
            <p className="mt-2 text-sm">{i.campaign.totalRecipients.toLocaleString('en')} recipients · {i.campaign.messageType} · sender {i.campaign.senderName ?? 'default'} · {fmt(i.campaign.estCostMicros, i.campaign.currency)}</p>
            <form action={reviewDecisionAction} className="mt-3 flex flex-wrap items-center gap-2">
              <input type="hidden" name="campaignId" value={i.campaignId} />
              <Button name="decision" value="approve">Approve</Button>
              <input name="reason" placeholder="Reason" aria-label="Reason" className="rounded border border-slate-300 px-2 py-1 text-sm" />
              <Button name="decision" value="reject" kind="danger">Reject and refund</Button>
            </form>
          </Card>
        ))}
      </div>
    </>
  );
}
