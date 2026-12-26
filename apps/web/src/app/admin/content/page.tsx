import { lt } from '@/lib/lt';
import { contentAction } from '@/app/admin/actions';
import { Button, Card, Field, Notice, PageTitle, Select, Table, TextArea, when } from '@/components/ui';
import { getCtx, requireStaffPage } from '@/lib/server';

export default async function Content({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireStaffPage(['support']);
  const L = await lt();
  const ctx = getCtx();
  const [patterns, platform] = await Promise.all([ctx.db.blockedPattern.findMany({ orderBy: { createdAt: 'desc' } }), ctx.db.suppression.findMany({ where: { accountId: null }, orderBy: { createdAt: 'desc' }, take: 50 })]);
  return (
    <>
      <PageTitle>{L('Content rules and platform opt-outs', 'Kanuni za maudhui na waliojiondoa kwenye jukwaa')}</PageTitle>
      <Notice sp={await searchParams} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L('Blocked and review patterns', 'Mipangilio iliyozuiwa na ya ukaguzi')}>
          <Table head={[L('Pattern', 'Mpangilio'), L('Kind', 'Aina'), L('Action', 'Kitendo'), L('Note', 'Maelezo'), '']} rows={patterns.map((x) => [<code key="p">{x.pattern}</code>, x.kind, x.action === 'block' ? L('block', 'zuia') : L('review', 'kagua'), x.note ?? '', <form key="d" action={contentAction}><input type="hidden" name="op" value="delete" /><input type="hidden" name="id" value={x.id} /><button className="text-sm text-bad underline">{L('Delete', 'Futa')}</button></form>])} />
          <form action={contentAction} className="mt-3 grid items-end gap-2 sm:grid-cols-2">
            <input type="hidden" name="op" value="add" />
            <Field label={L('Word or regular expression', 'Neno au mpangilio (regex)')} name="pattern" required />
            <Select label={L('Kind', 'Aina')} name="kind" options={[['word', L('word', 'neno')], ['regex', 'regex']]} />
            <Select label={L('Action', 'Kitendo')} name="action" options={[['review', L('Send to review', 'Peleka kwenye ukaguzi')], ['block', L('Block', 'Zuia')]]} />
            <Field label={L('Note', 'Maelezo')} name="note" />
            <Button>{L('Add pattern', 'Ongeza mpangilio')}</Button>
          </form>
        </Card>
        <Card title={L('Platform-wide opt-outs', 'Waliojiondoa kwenye jukwaa zima')}>
          <p className="mb-2 text-xs text-muted">{L('Numbers here are never messaged by any customer (for example after a STOP reply we could not link to an account, or a legal request).', 'Namba hizi hazitumiwi ujumbe na mteja yeyote (kwa mfano baada ya jibu la STOP tusiloweza kuunganisha na akaunti, au ombi la kisheria).')}</p>
          <form action={contentAction} className="space-y-2">
            <input type="hidden" name="op" value="suppress" />
            <TextArea label={L('Numbers', 'Namba')} name="numbers" rows={3} required />
            <Field label={L('Reason', 'Sababu')} name="reason" required />
            <Button>{L('Add', 'Ongeza')}</Button>
          </form>
          <Table head={[L('Number', 'Namba'), L('Reason', 'Sababu'), L('Date', 'Tarehe')]} rows={platform.map((s) => [<span key="n" className="font-mono">{s.phoneE164}</span>, s.reason, when(s.createdAt)])} empty={L('None.', 'Hakuna.')} />
        </Card>
      </div>
    </>
  );
}
