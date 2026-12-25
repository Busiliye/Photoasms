import { contentAction } from '@/app/admin/actions';
import { Button, Card, Field, Notice, PageTitle, Select, Table, TextArea, when } from '@/components/ui';
import { getCtx, requireStaffPage } from '@/lib/server';

export default async function Content({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireStaffPage(['support']);
  const ctx = getCtx();
  const [patterns, platform] = await Promise.all([ctx.db.blockedPattern.findMany({ orderBy: { createdAt: 'desc' } }), ctx.db.suppression.findMany({ where: { accountId: null }, orderBy: { createdAt: 'desc' }, take: 50 })]);
  return (
    <>
      <PageTitle>Content rules and platform opt-outs</PageTitle>
      <Notice sp={await searchParams} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Blocked and review patterns">
          <Table head={['Pattern', 'Kind', 'Action', 'Note', '']} rows={patterns.map((x) => [<code key="p">{x.pattern}</code>, x.kind, x.action, x.note ?? '', <form key="d" action={contentAction}><input type="hidden" name="op" value="delete" /><input type="hidden" name="id" value={x.id} /><button className="text-sm text-bad underline">Delete</button></form>])} />
          <form action={contentAction} className="mt-3 grid items-end gap-2 sm:grid-cols-2">
            <input type="hidden" name="op" value="add" />
            <Field label="Word or regular expression" name="pattern" required />
            <Select label="Kind" name="kind" options={['word', 'regex']} />
            <Select label="Action" name="action" options={[['review', 'Send to review'], ['block', 'Block']]} />
            <Field label="Note" name="note" />
            <Button>Add pattern</Button>
          </form>
        </Card>
        <Card title="Platform-wide opt-outs">
          <p className="mb-2 text-xs text-muted">Numbers here are never messaged by any customer (for example after a STOP reply we could not link to an account, or a legal request).</p>
          <form action={contentAction} className="space-y-2">
            <input type="hidden" name="op" value="suppress" />
            <TextArea label="Numbers" name="numbers" rows={3} required />
            <Field label="Reason" name="reason" required />
            <Button>Add</Button>
          </form>
          <Table head={['Number', 'Reason', 'Date']} rows={platform.map((s) => [<span key="n" className="font-mono">{s.phoneE164}</span>, s.reason, when(s.createdAt)])} empty="None." />
        </Card>
      </div>
    </>
  );
}
