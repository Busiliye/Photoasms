import Link from 'next/link';
import { contacts } from '@photoasms/services';
import { createContactAction, customFieldAction, deleteContactsAction, groupAction, importAction, suppressAction } from '@/app/app/actions';
import { Button, Card, Field, Notice, PageTitle, Table, when } from '@/components/ui';
import { getCtx, requireCustomer } from '@/lib/server';

export const metadata = { title: 'Contacts' };

export default async function Contacts({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; q?: string; group?: string; cursor?: string; tab?: string }> }) {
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
  const tabs: [string, string][] = [['list', 'Contacts'], ['import', 'Import'], ['groups', 'Groups & fields'], ['optout', 'Opt-outs']];
  return (
    <>
      <PageTitle sub="Contacts are private to your account. Only message people who agreed to hear from you.">Contacts</PageTitle>
      <Notice sp={sp} />
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Contacts sections">
        {tabs.map(([k, l]) => <Link key={k} href={`/app/contacts?tab=${k}`} aria-current={tab === k ? 'page' : undefined} className={`rounded-full px-3 py-1 text-sm font-medium ${tab === k ? 'bg-navy text-white' : 'border border-slate-300 bg-white'}`}>{l}</Link>)}
      </nav>

      {tab === 'list' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="All contacts" className="lg:col-span-2" actions={<a className="text-sm text-navy underline" href={`/app/download/contacts${sp.group ? `?groupId=${sp.group}` : ''}`}>Export CSV</a>}>
            <form className="mb-3 flex flex-wrap gap-2" action="/app/contacts">
              <input name="q" defaultValue={sp.q} placeholder="Search name or number" aria-label="Search" className="flex-1 rounded-lg border border-slate-300 px-3 py-2" />
              <select name="group" defaultValue={sp.group ?? ''} aria-label="Group" className="rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">All groups</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
              <Button kind="navy">Search</Button>
            </form>
            <form action={deleteContactsAction}>
              <Table head={['', 'Number', 'Name', 'Network', 'Opt-out', 'Added']} rows={list.items.map((c) => [
                <input key="c" type="checkbox" name="ids" value={c.id} aria-label={`Select ${c.phoneE164}`} />,
                <span key="n" className="font-mono">{c.phoneE164}</span>,
                [c.firstName, c.lastName].filter(Boolean).join(' ') || '—',
                c.network ?? '—',
                c.optedOutAt ? 'Opted out' : '',
                when(c.createdAt),
              ])} empty="No contacts yet. Add one or import a file." />
              {list.items.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button kind="danger">Delete selected</Button>
                  {groups.length > 0 && (
                    <>
                      <input type="hidden" name="op" value="add" />
                      <select name="groupId" aria-label="Group to add to" className="rounded-lg border border-slate-300 bg-white px-3 py-2">{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
                      <Button kind="ghost" formAction={groupAction}>Add selected to group</Button>
                    </>
                  )}
                </div>
              )}
            </form>
            {list.nextCursor && <Link className="mt-3 inline-block text-sm text-navy underline" href={`/app/contacts?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.group ? { group: sp.group } : {}), cursor: list.nextCursor })}`}>More →</Link>}
          </Card>
          <Card title="Add a contact">
            <form action={createContactAction} className="space-y-3">
              <Field label="Phone number" name="phone" required placeholder="0754 123 456" inputMode="tel" />
              <Field label="First name" name="firstName" />
              <Field label="Last name" name="lastName" />
              {groups.length > 0 && <fieldset className="text-sm"><legend className="mb-1 font-medium">Groups</legend>{groups.map((g) => <label key={g.id} className="mr-3"><input type="checkbox" name="groupIds" value={g.id} /> {g.name}</label>)}</fieldset>}
              <Field label="How did they agree to receive messages?" name="purpose" placeholder="Customer signed up in our shop" />
              <Button>Add contact</Button>
            </form>
            {list.items.some((c) => c.optedOutAt) && <p className="mt-3 text-xs text-muted">Opted-out contacts are never messaged.</p>}
          </Card>
        </div>
      )}

      {tab === 'import' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Import from CSV or Excel">
            <form action={importAction} className="space-y-3">
              <label className="block text-sm"><span className="mb-1 block font-medium">File (.csv or .xlsx, up to 10 MB)</span><input type="file" name="file" accept=".csv,.xlsx" required /></label>
              <p className="text-xs text-muted">We detect the phone, first name and last name columns. Type a column header below only if detection picks the wrong one.</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Phone column" name="phoneCol" placeholder="auto" />
                <Field label="First name column" name="firstCol" placeholder="auto" />
                <Field label="Last name column" name="lastCol" placeholder="auto" />
              </div>
              <label className="block text-sm"><span className="mb-1 block font-medium">Add to group</span><select name="groupId" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">None</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
              <Field label="How did these people agree to receive messages?" name="purpose" required placeholder="Members who gave their number at registration" />
              <Button>Start import</Button>
            </form>
          </Card>
          <Card title="Recent imports">
            <Table head={['File', 'Status', 'Rows', 'Valid', 'Started']} rows={imports.map((i) => [<Link key={i.id} className="text-navy underline" href={`/app/contacts/imports/${i.id}`}>{i.filename}</Link>, i.status, i.totalRows, i.validRows, when(i.createdAt)])} empty="No imports yet." />
          </Card>
        </div>
      )}

      {tab === 'groups' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Groups">
            <form action={groupAction} className="mb-3 flex gap-2">
              <input type="hidden" name="op" value="create" />
              <input name="name" required placeholder="New group name" aria-label="New group name" className="flex-1 rounded-lg border border-slate-300 px-3 py-2" />
              <Button>Create</Button>
            </form>
            <Table head={['Name', 'Members', '']} rows={groups.map((g) => [
              g.name,
              g.members.toLocaleString('en'),
              <form key="d" action={groupAction}><input type="hidden" name="op" value="delete" /><input type="hidden" name="id" value={g.id} /><button className="text-sm text-bad underline">Delete group</button></form>,
            ])} empty="No groups yet." />
          </Card>
          <Card title="Custom fields">
            <p className="mb-2 text-sm text-muted">Use custom fields in messages, for example {'{branch}'}.</p>
            <form action={customFieldAction} className="mb-3 flex gap-2">
              <input name="label" required placeholder="Field label, e.g. Branch" aria-label="Field label" className="flex-1 rounded-lg border border-slate-300 px-3 py-2" />
              <Button>Add field</Button>
            </form>
            <Table head={['Label', 'Merge tag']} rows={fields.map((f) => [f.label, <code key="k">{`{${f.key}}`}</code>])} empty="No custom fields." />
          </Card>
        </div>
      )}

      {tab === 'optout' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Add numbers to your opt-out list">
            <form action={suppressAction} className="space-y-3">
              <textarea name="numbers" rows={5} required aria-label="Numbers to opt out" className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" placeholder="0754 123 456" />
              <Button>Add to opt-out list</Button>
            </form>
          </Card>
          <Card title="Opted-out numbers">
            <Table head={['Number', 'Reason', 'Source', 'Date']} rows={supp.items.map((s) => [<span key="n" className="font-mono">{s.phoneE164}</span>, s.reason, s.source, when(s.createdAt)])} empty="No opt-outs." />
          </Card>
        </div>
      )}
    </>
  );
}
