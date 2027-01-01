import { lt } from '@/lib/lt';
import Link from 'next/link';
import { formatBirthday } from '@photoasms/core';
import { contacts } from '@photoasms/services';
import { birthdayAction, createContactAction, customFieldAction, deleteContactsAction, groupAction, importAction, suppressAction } from '@/app/app/actions';
import { Button, Card, Field, Notice, PageTitle, Table, when } from '@/components/ui';
import { getCtx, requireCustomer } from '@/lib/server';

export const metadata = { title: 'Contacts' };

export default async function Contacts({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; q?: string; group?: string; cursor?: string; tab?: string }> }) {
  const L = await lt();
  const p = await requireCustomer();
  const sp = await searchParams;
  const ctx = getCtx();
  const [list, groups, fields, supp, imports] = await Promise.all([
    contacts.listContacts(ctx, p, { search: sp.q || undefined, groupId: sp.group || undefined, cursor: sp.cursor, limit: 50 }),
    contacts.listGroups(ctx, p),
    contacts.listCustomFields(ctx, p),
    contacts.listSuppressions(ctx, p, { limit: 20 }),
    ctx.db.contactImport.findMany({ where: { accountId: p.accountId! }, orderBy: { createdAt: 'desc' }, take: 5 }),
  ]);
  const tab = sp.tab ?? 'list';
  const tabs: [string, string][] = [['list', L('Contacts', 'Anwani')], ['import', L('Import', 'Ingiza')], ['groups', L('Groups & fields', 'Makundi na sehemu')], ['optout', L('Opt-outs', 'Waliojiondoa')]];
  return (
    <>
      <PageTitle sub={L('Contacts are private to your account. Only message people who agreed to hear from you.', 'Anwani ni siri ya akaunti yako. Tuma jumbe kwa watu waliokubali kupokea tu.')}>{L('Contacts', 'Anwani')}</PageTitle>
      <Notice sp={sp} />
      <nav className="mb-4 flex flex-wrap gap-2" aria-label={L('Contacts sections', 'Sehemu za anwani')}>
        {tabs.map(([k, l]) => <Link key={k} href={`/app/contacts?tab=${k}`} aria-current={tab === k ? 'page' : undefined} className={`rounded-full px-3 py-1 text-sm font-medium ${tab === k ? 'bg-navy text-white' : 'border border-slate-300 bg-white'}`}>{l}</Link>)}
      </nav>

      {tab === 'list' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title={L('All contacts', 'Anwani zote')} className="lg:col-span-2" actions={<a className="text-sm text-navy underline" href={`/app/download/contacts${sp.group ? `?groupId=${sp.group}` : ''}`}>{L('Export CSV', 'Pakua CSV')}</a>}>
            <form className="mb-3 flex flex-wrap gap-2" action="/app/contacts">
              <input name="q" defaultValue={sp.q} placeholder={L('Search name or number', 'Tafuta jina au namba')} aria-label={L('Search', 'Tafuta')} className="flex-1 rounded-lg border border-slate-300 px-3 py-2" />
              <select name="group" defaultValue={sp.group ?? ''} aria-label={L('Group', 'Kundi')} className="rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">{L('All groups', 'Makundi yote')}</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
              <Button kind="navy">{L('Search', 'Tafuta')}</Button>
            </form>
            <form action={deleteContactsAction}>
              <Table head={['', L('Number', 'Namba'), L('Name', 'Jina'), L('Network', 'Mtandao'), L('Birthday', 'Kuzaliwa'), L('Opt-out', 'Kujiondoa'), L('Added', 'Imeongezwa')]} rows={list.items.map((c) => [
                <input key="c" type="checkbox" name="ids" value={c.id} aria-label={`Select ${c.phoneE164}`} />,
                <span key="n" className="font-mono">{c.phoneE164}</span>,
                [c.firstName, c.lastName].filter(Boolean).join(' ') || '—',
                c.network ?? '—',
                formatBirthday(c) || '—',
                c.optedOutAt ? 'Opted out' : '',
                when(c.createdAt),
              ])} empty={L('No contacts yet. Add one or import a file.', 'Bado hakuna anwani. Ongeza moja au ingiza faili.')} />
              {list.items.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button kind="danger">{L('Delete selected', 'Futa waliochaguliwa')}</Button>
                  {groups.length > 0 && (
                    <>
                      <input type="hidden" name="op" value="add" />
                      <select name="groupId" aria-label={L('Group to add to', 'Kundi la kuweka')} className="rounded-lg border border-slate-300 bg-white px-3 py-2">{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
                      <Button kind="ghost" formAction={groupAction}>{L('Add selected to group', 'Weka waliochaguliwa kwenye kundi')}</Button>
                    </>
                  )}
                </div>
              )}
            </form>
            {list.nextCursor && <Link className="mt-3 inline-block text-sm text-navy underline" href={`/app/contacts?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.group ? { group: sp.group } : {}), cursor: list.nextCursor })}`}>{L('More →', 'Zaidi →')}</Link>}
          </Card>
          <div className="space-y-4">
          <Card title={L('Add a contact', 'Ongeza anwani')}>
            <form action={createContactAction} className="space-y-3">
              <Field label={L('Phone number', 'Namba ya simu')} name="phone" required placeholder="0754 123 456" inputMode="tel" />
              <Field label={L('First name', 'Jina la kwanza')} name="firstName" />
              <Field label={L('Last name', 'Jina la mwisho')} name="lastName" />
              <Field label={L('Birthday (day/month, optional)', 'Siku ya kuzaliwa (siku/mwezi, si lazima)')} name="birthday" placeholder="25/12" />
              {groups.length > 0 && <fieldset className="text-sm"><legend className="mb-1 font-medium">{L('Groups', 'Makundi')}</legend>{groups.map((g) => <label key={g.id} className="mr-3"><input type="checkbox" name="groupIds" value={g.id} /> {g.name}</label>)}</fieldset>}
              <Field label={L('How did they agree to receive messages?', 'Walikubali vipi kupokea jumbe?')} name="purpose" placeholder="Customer signed up in our shop" />
              <Button>{L('Add contact', 'Ongeza anwani')}</Button>
            </form>
            {list.items.some((c) => c.optedOutAt) && <p className="mt-3 text-xs text-muted">{L('Opted-out contacts are never messaged.', 'Anwani zilizojiondoa hazitumiwi jumbe kamwe.')}</p>}
          </Card>
          <Card title={L('Birthday for a saved contact', 'Siku ya kuzaliwa ya anwani iliyopo')}>
            <form action={birthdayAction} className="space-y-3">
              <Field label={L('Number of the saved contact', 'Namba ya anwani iliyopo')} name="phone" required placeholder="0754 123 456" inputMode="tel" />
              <Field label={L('Day and month', 'Siku na mwezi')} name="birthday" placeholder="25/12" hint={L('We keep only the day and month, never the year. Leave empty to remove it.', 'Tunahifadhi siku na mwezi tu, si mwaka. Acha wazi ili kuiondoa.')} />
              <Button kind="ghost">{L('Save birthday', 'Hifadhi siku ya kuzaliwa')}</Button>
            </form>
          </Card>
          </div>
        </div>
      )}

      {tab === 'import' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={L('Import from CSV or Excel', 'Ingiza kutoka CSV au Excel')}>
            <form action={importAction} className="space-y-3">
              <label className="block text-sm"><span className="mb-1 block font-medium">{L('File (.csv or .xlsx, up to 10 MB)', 'Faili (.csv au .xlsx, hadi MB 10)')}</span><input type="file" name="file" accept=".csv,.xlsx" required /></label>
              <p className="text-xs text-muted">{L('We detect the phone, name and birthday columns. Type a column header below only if detection picks the wrong one.', 'Tunatambua safu za simu, majina na siku ya kuzaliwa. Andika kichwa cha safu hapa chini ikiwa utambuzi umekosea tu.')}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={L('Phone column', 'Safu ya simu')} name="phoneCol" placeholder="auto" />
                <Field label={L('First name column', 'Safu ya jina la kwanza')} name="firstCol" placeholder="auto" />
                <Field label={L('Last name column', 'Safu ya jina la mwisho')} name="lastCol" placeholder="auto" />
                <Field label={L('Birthday column (day/month)', 'Safu ya kuzaliwa (siku/mwezi)')} name="birthdayCol" placeholder="auto" />
              </div>
              <label className="block text-sm"><span className="mb-1 block font-medium">{L('Add to group', 'Weka kwenye kundi')}</span><select name="groupId" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">{L('None', 'Hakuna')}</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
              <Field label={L('How did these people agree to receive messages?', 'Watu hawa walikubali vipi kupokea jumbe?')} name="purpose" required placeholder="Members who gave their number at registration" />
              <Button>{L('Start import', 'Anza kuingiza')}</Button>
            </form>
          </Card>
          <Card title={L('Recent imports', 'Uingizaji wa karibuni')}>
            <Table head={[L('File', 'Faili'), L('Status', 'Hali'), L('Rows', 'Mistari'), L('Valid', 'Halali'), L('Started', 'Ilianza')]} rows={imports.map((i) => [<Link key={i.id} className="text-navy underline" href={`/app/contacts/imports/${i.id}`}>{i.filename}</Link>, i.status, i.totalRows, i.validRows, when(i.createdAt)])} empty={L('No imports yet.', 'Bado hakuna uingizaji.')} />
          </Card>
        </div>
      )}

      {tab === 'groups' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={L('Groups', 'Makundi')}>
            <form action={groupAction} className="mb-3 flex gap-2">
              <input type="hidden" name="op" value="create" />
              <input name="name" required placeholder={L('New group name', 'Jina la kundi jipya')} aria-label={L('New group name', 'Jina la kundi jipya')} className="flex-1 rounded-lg border border-slate-300 px-3 py-2" />
              <Button>{L('Create', 'Unda')}</Button>
            </form>
            <Table head={[L('Name', 'Jina'), L('Members', 'Wanatimu'), '']} rows={groups.map((g) => [
              g.name,
              g.members.toLocaleString('en'),
              <form key="d" action={groupAction}><input type="hidden" name="op" value="delete" /><input type="hidden" name="id" value={g.id} /><button className="text-sm text-bad underline">{L('Delete group', 'Futa kundi')}</button></form>,
            ])} empty={L('No groups yet.', 'Bado hakuna makundi.')} />
          </Card>
          <Card title={L('Custom fields', 'Sehemu maalum')}>
            <p className="mb-2 text-sm text-muted">Use custom fields in messages, for example {'{branch}'}.</p>
            <form action={customFieldAction} className="mb-3 flex gap-2">
              <input name="label" required placeholder={L('Field label, e.g. Branch', 'Jina la sehemu, mf. Tawi')} aria-label={L('Field label', 'Jina la sehemu')} className="flex-1 rounded-lg border border-slate-300 px-3 py-2" />
              <Button>{L('Add field', 'Ongeza sehemu')}</Button>
            </form>
            <Table head={[L('Label', 'Jina'), L('Merge tag', 'Alama ya kuunganisha')]} rows={fields.map((f) => [f.label, <code key="k">{`{${f.key}}`}</code>])} empty={L('No custom fields.', 'Hakuna sehemu maalum.')} />
          </Card>
        </div>
      )}

      {tab === 'optout' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={L('Add numbers to your opt-out list', 'Ongeza namba kwenye orodha ya waliojiondoa')}>
            <form action={suppressAction} className="space-y-3">
              <textarea name="numbers" rows={5} required aria-label={L('Numbers to opt out', 'Namba za kujiondoa')} className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" placeholder="0754 123 456" />
              <Button>{L('Add to opt-out list', 'Ongeza kwenye orodha ya waliojiondoa')}</Button>
            </form>
          </Card>
          <Card title={L('Opted-out numbers', 'Namba zilizojiondoa')}>
            <Table head={[L('Number', 'Namba'), L('Reason', 'Sababu'), L('Source', 'Chanzo'), L('Date', 'Tarehe')]} rows={supp.items.map((s) => [<span key="n" className="font-mono">{s.phoneE164}</span>, s.reason, s.source, when(s.createdAt)])} empty={L('No opt-outs.', 'Hakuna waliojiondoa.')} />
          </Card>
        </div>
      )}
    </>
  );
}
