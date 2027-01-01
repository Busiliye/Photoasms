import Link from 'next/link';
import { lt } from '@/lib/lt';
import { automations, contacts, messaging, senderIds } from '@photoasms/services';
import { automationControlAction, saveAutomationAction } from '@/app/app/actions';
import { Badge, Card, LinkButton, Notice, PageTitle, when } from '@/components/ui';
import { getCtx, requireCustomer } from '@/lib/server';
import { AutomationForm, type AutomationValues } from './AutomationForm';
import { WEEKDAYS } from './weekdays';

export const metadata = { title: 'Automatic messages' };

const NEW: AutomationValues = { name: '', kind: 'birthday', frequency: 'monthly', weekday: 1, dayOfMonth: 1, sendTime: '09:00', body: '', senderName: '', messageType: 'promotional', locale: 'en', groupIds: [] };

export default async function Automations({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; edit?: string }> }) {
  const L = await lt();
  const p = await requireCustomer();
  const sp = await searchParams;
  const ctx = getCtx();
  const canEdit = p.role !== 'agent';
  const [list, groups, templates, approved, birthdays, account] = await Promise.all([
    automations.listAutomations(ctx, p),
    contacts.listGroups(ctx, p),
    messaging.listTemplates(ctx, p),
    senderIds.approvedSenders(ctx, p.accountId!),
    automations.birthdayCount(ctx, p),
    ctx.db.account.findUniqueOrThrow({ where: { id: p.accountId! }, select: { locale: true } }),
  ]);
  const editing = list.find((a) => a.id === sp.edit);
  const initial: AutomationValues = editing
    ? { id: editing.id, name: editing.name, kind: editing.kind, frequency: editing.frequency, weekday: editing.weekday ?? 1, dayOfMonth: editing.dayOfMonth ?? 1, sendTime: editing.sendTime, body: editing.body, senderName: editing.senderName ?? '', messageType: editing.messageType, locale: editing.locale === 'sw' ? 'sw' : 'en', groupIds: editing.groupIds }
    : { ...NEW, locale: account.locale === 'sw' ? 'sw' : 'en' };
  const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? L('deleted group', 'kundi lililofutwa');
  const schedule = (a: (typeof list)[number]) => {
    const wd = WEEKDAYS[(a.weekday ?? 1) - 1]!;
    const day = a.kind === 'birthday' ? L('On each birthday', 'Kila siku ya kuzaliwa') : a.frequency === 'daily' ? L('Every day', 'Kila siku') : a.frequency === 'weekly' ? L(`Every ${wd[0]}`, `Kila ${wd[1]}`) : L(`Day ${a.dayOfMonth} of every month`, `Tarehe ${a.dayOfMonth} ya kila mwezi`);
    return `${day}, ${a.sendTime}`;
  };
  return (
    <>
      <PageTitle sub={L('Set them up once. PHOTOASMS sends birthday wishes and reminders for you.', 'Weka mara moja. PHOTOASMS inakutumia salamu za kuzaliwa na vikumbusho.')}>{L('Automatic messages', 'Jumbe za kujirudia')}</PageTitle>
      <Notice sp={sp} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L('Your automatic messages', 'Jumbe zako za kujirudia')}>
          {list.length === 0 && <p className="text-sm text-muted">{L('Nothing set up yet.', 'Bado hakuna kilichowekwa.')}</p>}
          <ul className="space-y-3">
            {list.map((a) => (
              <li key={a.id} className="rounded-lg border border-line p-3 text-sm" data-testid="automation">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-navy">{a.name}</span><Badge>{a.active ? 'active' : 'paused'}</Badge></div>
                <p>{schedule(a)}</p>
                {a.groupIds.length > 0 && <p className="text-muted">{L('Groups', 'Makundi')}: {a.groupIds.map(groupName).join(', ')}</p>}
                <p className="my-2 whitespace-pre-wrap break-words rounded-md bg-slate-50 p-2">{a.body}</p>
                {a.active && a.nextRunAt && <p className="text-xs text-muted">{L('Next', 'Ijayo')}: {when(a.nextRunAt)}</p>}
                {a.runs.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs">
                    {a.runs.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center gap-2">
                        <span>{when(r.dueAt)}</span><Badge>{r.status}</Badge>
                        {r.campaignId && <Link className="text-navy underline" href={`/app/campaigns/${r.campaignId}`}>{r.recipients} {L('people', 'watu')}</Link>}
                        {r.detail && <span className="text-bad">{r.detail}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-4">
                    <Link className="text-navy underline" href={`/app/automations?edit=${a.id}#form`}>{L('Edit', 'Hariri')}</Link>
                    <form action={automationControlAction}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="op" value={a.active ? 'pause' : 'resume'} /><button className="text-navy underline">{a.active ? L('Pause', 'Sitisha') : L('Resume', 'Endelea')}</button></form>
                    <form action={automationControlAction}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="op" value="delete" /><button className="text-bad underline">{L('Delete', 'Futa')}</button></form>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
        {canEdit && (
          <div id="form">
            <Card title={editing ? L('Edit automatic message', 'Hariri ujumbe wa kujirudia') : L('New automatic message', 'Ujumbe mpya wa kujirudia')} actions={editing && <Link className="text-sm text-navy underline" href="/app/automations">{L('Cancel', 'Ghairi')}</Link>}>
              <p className="mb-3 text-sm text-muted">{L(`${birthdays.toLocaleString('en')} of your contacts have a birthday saved.`, `Anwani zako ${birthdays.toLocaleString('en')} zina siku ya kuzaliwa.`)} <Link className="text-navy underline" href="/app/contacts">{L('Add birthdays', 'Ongeza siku za kuzaliwa')}</Link></p>
              <AutomationForm key={editing?.id ?? `new-${list.length}`} initial={initial} groups={groups.map((g) => ({ id: g.id, name: g.name, count: g.members }))} senders={[...approved.keys()].sort()} templates={templates.map((t) => ({ id: t.id, name: t.name, body: t.body }))} action={saveAutomationAction} />
            </Card>
          </div>
        )}
      </div>
      {!canEdit && <div className="mt-4"><LinkButton href="/app/send" kind="ghost">{L('Send a message now', 'Tuma ujumbe sasa')}</LinkButton></div>}
    </>
  );
}
