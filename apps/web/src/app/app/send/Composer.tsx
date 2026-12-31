'use client';
import Link from 'next/link';
import { startTransition, useActionState, useMemo, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { calculateSegments } from '@photoasms/core';
import { composeAction, type PreviewState } from './actions';

const ERRORS: Record<string, string> = {
  no_recipients: 'Add at least one valid recipient.',
  too_many_segments: 'The message is too long. Shorten it or remove special characters.',
  unpriced_networks: 'Some recipients are on a network without a price. Contact support.',
  blocked_content: 'The message contains blocked content and cannot be sent.',
  account_suspended: 'Your account is suspended.',
  test_credit_own_number_only: 'Test credit can only send to your own verified number. Top up to send to others.',
  insufficient_balance: 'Your balance is too low for this send. Top up first.',
};
const WARNINGS: Record<string, string> = {
  default_sender_fallback: 'Your sender ID is not approved on some networks; the default sender will be used there.',
  quiet_hours_wait: 'Promotional messages are not sent between 20:00 and 08:00. This send will start when quiet hours end.',
  duplicate_recent: 'Some recipients got a similar message recently.',
  content_review: 'This message will be checked by our team before sending.',
  suppressed_removed: 'Some numbers have opted out and were removed.',
};

const ERRORS_SW: Record<string, string> = {
  no_recipients: 'Ongeza angalau mpokeaji mmoja halali.',
  too_many_segments: 'Ujumbe ni mrefu mno. Ufupishe au ondoa alama maalum.',
  unpriced_networks: 'Baadhi ya wapokeaji wako kwenye mtandao usio na bei. Wasiliana na msaada.',
  blocked_content: 'Ujumbe una maudhui yaliyozuiwa na hauwezi kutumwa.',
  account_suspended: 'Akaunti yako imesimamishwa.',
  test_credit_own_number_only: 'Salio la majaribio linatuma kwa namba yako iliyothibitishwa tu. Ongeza salio ili kutuma kwa wengine.',
  insufficient_balance: 'Salio lako halitoshi kwa utumaji huu. Ongeza salio kwanza.',
};
const WARNINGS_SW: Record<string, string> = {
  default_sender_fallback: 'Jina lako la mtumaji halijaidhinishwa kwenye baadhi ya mitandao; jina la kawaida litatumika huko.',
  quiet_hours_wait: 'Jumbe za matangazo hazitumwi kati ya saa 2:00 usiku na saa 2:00 asubuhi. Utumaji huu utaanza muda huo ukiisha.',
  duplicate_recent: 'Baadhi ya wapokeaji walipokea ujumbe unaofanana hivi karibuni.',
  content_review: 'Ujumbe huu utakaguliwa na timu yetu kabla ya kutumwa.',
  suppressed_removed: 'Baadhi ya namba zimejiondoa na zimeondolewa.',
};

export function Composer({ senders, groups, templates, defaultLocale }: { senders: string[]; groups: { id: string; name: string; count: number }[]; templates: { id: string; name: string; body: string }[]; defaultLocale: string }) {
  const t = useTranslations('send');
  const sw = useLocale() === 'sw';
  const L = (en: string, swText: string) => (sw ? swText : en);
  const [state, action, pending] = useActionState<PreviewState, FormData>(composeAction, {});
  const [body, setBody] = useState('');
  const [type, setType] = useState('transactional');
  // React resets uncontrolled fields after a form action, so every field is controlled to survive "Check cost".
  const [name, setName] = useState('');
  const [numbers, setNumbers] = useState('');
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [sender, setSender] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [locale, setLocale] = useState(defaultLocale);
  const [addOptOut, setAddOptOut] = useState(true);
  const seg = useMemo(() => calculateSegments(body), [body]);
  const pv = state.preview;
  // Submit through onSubmit instead of <form action>: React resets a form after an action runs, which left the
  // controlled fields (such as the group checkboxes) showing one value while the form sent another.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const fd = new FormData(e.currentTarget, submitter);
    startTransition(() => action(fd));
  };

  if (state.sent) {
    return (
      <div className="rounded-xl border border-green-200 bg-green-50 p-5" role="status">
        <p className="font-semibold text-ok">{L('Campaign created', 'Kampeni imeundwa')} ({state.sent.status.replaceAll('_', ' ')}).</p>
        <p className="mt-2"><Link className="font-semibold text-navy underline" href={`/app/campaigns/${state.sent.campaignId}`}>{L('View progress', 'Angalia maendeleo')}</Link> · <Link className="underline" href="/app/send">{L('Send another', 'Tuma nyingine')}</Link></p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4 rounded-xl border border-line bg-white p-4 lg:col-span-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">{L('Campaign name (optional)', 'Jina la kampeni (si lazima)')}</span>
          <input name="name" value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <fieldset className="text-sm">
          <legend className="mb-1 font-medium">{t('to')}</legend>
          <textarea name="numbers" rows={4} value={numbers} onChange={(e) => setNumbers(e.target.value)} placeholder="0754 123 456&#10;0688 222 333" aria-label={t('numbers')} className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
          <span className="text-xs text-muted">{t('numbers')}</span>
          {groups.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-3">
              {groups.map((g) => (
                <label key={g.id} className="flex items-center gap-1"><input type="checkbox" name="groupIds" value={g.id} checked={groupIds.includes(g.id)} onChange={(e) => setGroupIds((v) => (e.target.checked ? [...v, g.id] : v.filter((x) => x !== g.id)))} /> {g.name} ({g.count})</label>
              ))}
            </div>
          )}
        </fieldset>
        {templates.length > 0 && (
          <label className="block text-sm">
            <span className="mb-1 block font-medium">{t('template')}</span>
            <select className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2" defaultValue="" onChange={(e) => { const tp = templates.find((x) => x.id === e.target.value); if (tp) setBody(tp.body); }}>
              <option value="">—</option>
              {templates.map((tp) => <option key={tp.id} value={tp.id}>{tp.name}</option>)}
            </select>
          </label>
        )}
        <label className="block text-sm">
          <span className="mb-1 block font-medium">{t('message')}</span>
          <textarea name="body" required rows={5} value={body} onChange={(e) => setBody(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <p className="text-xs text-muted" aria-live="polite" data-testid="segment-counter">
          {seg.characters} {t('chars')} · {seg.segments} {t('segments')} · {t('encoding')} {seg.encoding} · {seg.remainingInSegment} {L('left in this segment', 'zimebaki kwenye kipande hiki')}
          {seg.nonGsmChars.length > 0 && <> · {L('Special characters', 'Herufi maalum')}: <span className="font-mono">{seg.nonGsmChars.join(' ')}</span></>}
        </p>
        <p className="text-xs text-muted">{t('mergeHint')}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium">{t('type')}</span>
            <select name="messageType" value={type} onChange={(e) => setType(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="transactional">{t('transactional')}</option>
              <option value="promotional">{t('promotional')}</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">{t('sender')}</span>
            <select name="senderName" value={sender} onChange={(e) => setSender(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="">{t('defaultSender')}</option>
              {senders.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">{t('schedule')}</span>
            <input type="datetime-local" name="scheduledAt" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">{L('Opt-out language', 'Lugha ya kujiondoa')}</span>
            <select name="locale" value={locale} onChange={(e) => setLocale(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              <option value="en">English</option>
              <option value="sw">Kiswahili</option>
            </select>
          </label>
        </div>
        {type === 'promotional' && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="addOptOut" checked={addOptOut} onChange={(e) => setAddOptOut(e.target.checked)} /> {t('optout')}</label>}
        <div className="flex flex-wrap gap-2">
          <button name="intent" value="preview" disabled={pending} className="min-h-10 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{t('preview')}</button>
          <button name="intent" value="test" disabled={pending} className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold disabled:opacity-60">{t('testSend')}</button>
        </div>
      </div>

      <aside className="space-y-3 rounded-xl border border-line bg-white p-4" aria-live="polite">
        <h2 className="font-semibold text-navy">{L('Cost and checks', 'Gharama na ukaguzi')}</h2>
        {pending && <p className="text-sm text-muted">{L('Checking…', 'Inakagua…')}</p>}
        {state.error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-bad">{state.error}</p>}
        {state.testSent && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-ok">{L('Test message queued to your phone.', 'Ujumbe wa jaribio umepangwa kwenda simu yako.')}</p>}
        {!pv && !pending && <p className="text-sm text-muted">Write your message and press “{t('preview')}”.</p>}
        {pv && (
          <>
            <dl className="grid grid-cols-2 gap-1 text-sm">
              <dt className="text-muted">{L('Recipients', 'Wapokeaji')}</dt><dd data-testid="pv-recipients">{pv.totalRecipients.toLocaleString('en')}</dd>
              <dt className="text-muted">{L('Segments each', 'Sehemu kwa kila mmoja')}</dt><dd>{pv.segments} ({pv.encoding})</dd>
              <dt className="text-muted">{L('Total segments', 'Jumla ya sehemu')}</dt><dd>{pv.totalSegments.toLocaleString('en')}</dd>
              <dt className="text-muted">{L('Total cost', 'Jumla ya gharama')}</dt><dd className="font-bold text-navy" data-testid="pv-total">{pv.total}</dd>
              <dt className="text-muted">{L('Available', 'Salio')}</dt><dd>{pv.available}</dd>
            </dl>
            {pv.byNetwork.length > 0 && (
              <table className="w-full text-xs">
                <thead><tr className="text-left text-muted"><th>{L('Network', 'Mtandao')}</th><th>{L('Recipients', 'Wapokeaji')}</th><th>{L('Cost', 'Gharama')}</th></tr></thead>
                <tbody>{pv.byNetwork.map((n) => <tr key={n.network}><td>{n.network}</td><td>{n.recipients}</td><td>{n.cost}</td></tr>)}</tbody>
              </table>
            )}
            {(pv.invalid.length > 0 || pv.duplicates > 0 || pv.suppressed > 0) && (
              <p className="text-xs text-muted">{pv.invalid.length} invalid, {pv.duplicates} duplicates, {pv.suppressed} opted out removed.{pv.invalid.length > 0 && <> Invalid: {pv.invalid.slice(0, 5).map((i) => i.input).join(', ')}</>}</p>
            )}
            {pv.errors.map((e) => <p key={e} role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-bad">{(sw ? ERRORS_SW[e] : ERRORS[e]) ?? e}</p>)}
            {pv.warnings.map((w) => <p key={w} className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{(sw ? WARNINGS_SW[w] : WARNINGS[w]) ?? w}{w === 'quiet_hours_wait' && pv.quietHoursUntil ? ` (${new Date(pv.quietHoursUntil).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam' })})` : ''}</p>)}
            {pv.errors.length === 0 && (
              <button name="intent" value={pv.needsConfirmation ? 'confirm' : 'send'} disabled={pending} className="min-h-10 w-full rounded-lg bg-cta px-4 py-2 font-semibold text-white hover:bg-cta-hover disabled:opacity-60">
                {pv.needsConfirmation ? `${t('confirm')} (${pv.total})` : t('send')}
              </button>
            )}
          </>
        )}
      </aside>
    </form>
  );
}
