import { lt } from '@/lib/lt';
import { NETWORKS } from '@photoasms/core';
import { senderIds } from '@photoasms/services';
import { requestSenderAction } from '@/app/app/actions';
import { Badge, Button, Card, Field, Notice, PageTitle, Table, TextArea, when } from '@/components/ui';
import { getCtx, requireCustomer } from '@/lib/server';

export const metadata = { title: 'Sender IDs' };

export default async function SenderIds({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const L = await lt();
  const p = await requireCustomer();
  const ctx = getCtx();
  const list = await senderIds.listSenderIds(ctx, p);
  const account = await ctx.db.account.findUniqueOrThrow({ where: { id: p.accountId! }, select: { tin: true, regNo: true } });
  return (
    <>
      <PageTitle sub={L('A sender ID is the name people see instead of a number. Each network approves it separately. Until then we use the default sender.', 'Jina la mtumaji ni jina wanaloliona watu badala ya namba. Kila mtandao huliidhinisha peke yake. Hadi hapo tunatumia jina la kawaida.')}>{L('Sender IDs', 'Majina ya Mtumaji')}</PageTitle>
      <Notice sp={await searchParams} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L('Your sender IDs', 'Majina yako ya mtumaji')}>
          <Table head={[L('Name', 'Jina'), L('Networks', 'Mitandao'), L('Requested', 'Liliombwa')]} rows={list.map((s) => [
            <span key="n" className="font-mono font-semibold">{s.name}</span>,
            <div key="w" className="flex flex-wrap gap-1">{s.networks.map((n) => <span key={n.id} title={n.reason ?? undefined}>{n.network}: <Badge>{n.status}</Badge></span>)}</div>,
            when(s.createdAt),
          ])} empty={L('No sender IDs yet.', 'Bado hakuna majina ya mtumaji.')} />
          {list.flatMap((s) => s.networks.filter((n) => n.status === 'rejected' && n.reason).map((n) => <p key={n.id} className="mt-2 text-sm text-bad">{s.name} on {n.network}: {n.reason}</p>))}
        </Card>
        <Card title={L('Request a sender ID', 'Omba jina la mtumaji')}>
          {!account.tin && !account.regNo && <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{L('Add your TIN or registration number in Settings first.', 'Kwanza ongeza TIN au namba ya usajili kwenye Mipangilio.')}</p>}
          <form action={requestSenderAction} className="space-y-3">
            <Field label={L('Sender ID (3–11 letters or numbers)', 'Jina la mtumaji (herufi au namba 3–11)')} name="name" required placeholder="MYSHOP" />
            <Field label={L('What will you send?', 'Utatuma nini?')} name="purpose" required placeholder="Order confirmations and offers to our customers" />
            <TextArea label={L('Sample message', 'Mfano wa ujumbe')} name="sampleText" required rows={3} />
            <fieldset className="text-sm"><legend className="mb-1 font-medium">{L('Networks (leave empty for all)', 'Mitandao (acha wazi kwa yote)')}</legend>{NETWORKS.map((n) => <label key={n} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" name="networks" value={n} /> {n}</label>)}</fieldset>
            <label className="block text-sm"><span className="mb-1 block font-medium">{L('Authorisation letter and business registration (PDF, JPG or PNG, up to 5 MB each)', 'Barua ya idhini na usajili wa biashara (PDF, JPG au PNG, hadi MB 5 kila moja)')}</span><input type="file" name="documents" accept=".pdf,.jpg,.jpeg,.png" multiple required /></label>
            <Button>{L('Send request', 'Tuma ombi')}</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
