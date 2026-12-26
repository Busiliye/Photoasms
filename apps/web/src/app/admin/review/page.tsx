import { lt, ls } from '@/lib/lt';
import { messaging } from '@photoasms/services';
import { reviewDecisionAction } from '@/app/admin/actions';
import { Button, Card, Notice, PageTitle, when } from '@/components/ui';
import { fmt, getCtx, requireStaffPage } from '@/lib/server';

export default async function Review({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireStaffPage(['support']);
  const L = await lt();
  const S = await ls();
  const items = await messaging.reviewQueue(getCtx());
  return (
    <>
      <PageTitle sub={L("New accounts' first campaigns and messages that match review patterns wait here. Rejecting cancels and refunds.", 'Kampeni za kwanza za akaunti mpya na jumbe zinazolingana na mipangilio ya ukaguzi husubiri hapa. Kukataa kunaghairi na kurejesha pesa.')}>{L('Review queue', 'Foleni ya ukaguzi')}</PageTitle>
      <Notice sp={await searchParams} />
      {!items.length && <p className="text-sm text-muted">{L('Nothing to review.', 'Hakuna cha kukagua.')}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {items.map((i) => (
          <Card key={i.id} title={`${i.campaign.account.name} · ${i.campaign.name}`}>
            <p className="text-xs text-muted">{L('Account created', 'Akaunti iliundwa')} {when(i.campaign.account.createdAt)} · {i.reason}</p>
            <p className="mt-2 whitespace-pre-wrap rounded bg-slate-50 p-2 text-sm">{i.campaign.body}</p>
            <p className="mt-2 text-sm">{i.campaign.totalRecipients.toLocaleString('en')} {L('recipients', 'wapokeaji')} · {S(i.campaign.messageType)} · {L('sender', 'mtumaji')} {i.campaign.senderName ?? L('default', 'chaguo-msingi')} · {fmt(i.campaign.estCostMicros, i.campaign.currency)}</p>
            <form action={reviewDecisionAction} className="mt-3 flex flex-wrap items-center gap-2">
              <input type="hidden" name="campaignId" value={i.campaignId} />
              <Button name="decision" value="approve">{L('Approve', 'Idhinisha')}</Button>
              <input name="reason" placeholder={L('Reason', 'Sababu')} aria-label={L('Reason', 'Sababu')} className="rounded border border-slate-300 px-2 py-1 text-sm" />
              <Button name="decision" value="reject" kind="danger">{L('Reject and refund', 'Kataa na urejeshe pesa')}</Button>
            </form>
          </Card>
        ))}
      </div>
    </>
  );
}
