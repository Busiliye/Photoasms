import { NETWORKS } from '@photoasms/core';
import { senderIds } from '@photoasms/services';
import { requestSenderAction } from '@/app/app/actions';
import { Badge, Button, Card, Field, Notice, PageTitle, Table, TextArea, when } from '@/components/ui';
import { getCtx, requireCustomer } from '@/lib/server';

export const metadata = { title: 'Sender IDs' };

export default async function SenderIds({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const p = await requireCustomer();
  const ctx = getCtx();
  const list = await senderIds.listSenderIds(ctx, p);
  const account = await ctx.db.account.findUniqueOrThrow({ where: { id: p.accountId! }, select: { tin: true, regNo: true } });
  return (
    <>
      <PageTitle sub="A sender ID is the name people see instead of a number. Each network approves it separately. Until then we use the default sender.">Sender IDs</PageTitle>
      <Notice sp={await searchParams} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Your sender IDs">
          <Table head={['Name', 'Networks', 'Requested']} rows={list.map((s) => [
            <span key="n" className="font-mono font-semibold">{s.name}</span>,
            <div key="w" className="flex flex-wrap gap-1">{s.networks.map((n) => <span key={n.id} title={n.reason ?? undefined}>{n.network}: <Badge>{n.status}</Badge></span>)}</div>,
            when(s.createdAt),
          ])} empty="No sender IDs yet." />
          {list.flatMap((s) => s.networks.filter((n) => n.status === 'rejected' && n.reason).map((n) => <p key={n.id} className="mt-2 text-sm text-bad">{s.name} on {n.network}: {n.reason}</p>))}
        </Card>
        <Card title="Request a sender ID">
          {!account.tin && !account.regNo && <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Add your TIN or registration number in Settings first.</p>}
          <form action={requestSenderAction} className="space-y-3">
            <Field label="Sender ID (3–11 letters or numbers)" name="name" required placeholder="MYSHOP" />
            <Field label="What will you send?" name="purpose" required placeholder="Order confirmations and offers to our customers" />
            <TextArea label="Sample message" name="sampleText" required rows={3} />
            <fieldset className="text-sm"><legend className="mb-1 font-medium">Networks (leave empty for all)</legend>{NETWORKS.map((n) => <label key={n} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" name="networks" value={n} /> {n}</label>)}</fieldset>
            <label className="block text-sm"><span className="mb-1 block font-medium">Authorisation letter and business registration (PDF, JPG or PNG, up to 5 MB each)</span><input type="file" name="documents" accept=".pdf,.jpg,.jpeg,.png" multiple required /></label>
            <Button>Send request</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
