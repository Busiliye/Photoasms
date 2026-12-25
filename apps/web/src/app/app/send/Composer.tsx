'use client';
import Link from 'next/link';
import { useActionState, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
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

export function Composer({ senders, groups, templates, defaultLocale }: { senders: string[]; groups: { id: string; name: string; count: number }[]; templates: { id: string; name: string; body: string }[]; defaultLocale: string }) {
  const t = useTranslations('send');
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

  if (state.sent) {
    return (
      <div className="rounded-xl border border-green-200 bg-green-50 p-5" role="status">
        <p className="font-semibold text-ok">Campaign created ({state.sent.status.replaceAll('_', ' ')}).</p>
        <p className="mt-2"><Link className="font-semibold text-navy underline" href={`/app/campaigns/${state.sent.campaignId}`}>View progress</Link> · <Link className="underline" href="/app/send">Send another</Link></p>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4 rounded-xl border border-line bg-white p-4 lg:col-span-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Campaign name (optional)</span>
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
          {seg.characters} {t('chars')} · {seg.segments} {t('segments')} · {t('encoding')} {seg.encoding} · {seg.remainingInSegment} left in this segment
          {seg.nonGsmChars.length > 0 && <> · Special characters: <span className="font-mono">{seg.nonGsmChars.join(' ')}</span></>}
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
            <span className="mb-1 block font-medium">Opt-out language</span>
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
        <h2 className="font-semibold text-navy">Cost and checks</h2>
        {pending && <p className="text-sm text-muted">Checking…</p>}
        {state.error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-bad">{state.error}</p>}
        {state.testSent && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-ok">Test message queued to your phone.</p>}
        {!pv && !pending && <p className="text-sm text-muted">Write your message and press “{t('preview')}”.</p>}
        {pv && (
          <>
            <dl className="grid grid-cols-2 gap-1 text-sm">
              <dt className="text-muted">Recipients</dt><dd data-testid="pv-recipients">{pv.totalRecipients.toLocaleString('en')}</dd>
              <dt className="text-muted">Segments each</dt><dd>{pv.segments} ({pv.encoding})</dd>
              <dt className="text-muted">Total segments</dt><dd>{pv.totalSegments.toLocaleString('en')}</dd>
              <dt className="text-muted">Total cost</dt><dd className="font-bold text-navy" data-testid="pv-total">{pv.total}</dd>
              <dt className="text-muted">Available</dt><dd>{pv.available}</dd>
            </dl>
            {pv.byNetwork.length > 0 && (
              <table className="w-full text-xs">
                <thead><tr className="text-left text-muted"><th>Network</th><th>Recipients</th><th>Cost</th></tr></thead>
                <tbody>{pv.byNetwork.map((n) => <tr key={n.network}><td>{n.network}</td><td>{n.recipients}</td><td>{n.cost}</td></tr>)}</tbody>
              </table>
            )}
            {(pv.invalid.length > 0 || pv.duplicates > 0 || pv.suppressed > 0) && (
              <p className="text-xs text-muted">{pv.invalid.length} invalid, {pv.duplicates} duplicates, {pv.suppressed} opted out removed.{pv.invalid.length > 0 && <> Invalid: {pv.invalid.slice(0, 5).map((i) => i.input).join(', ')}</>}</p>
            )}
            {pv.errors.map((e) => <p key={e} role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-bad">{ERRORS[e] ?? e}</p>)}
            {pv.warnings.map((w) => <p key={w} className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{WARNINGS[w] ?? w}{w === 'quiet_hours_wait' && pv.quietHoursUntil ? ` (${new Date(pv.quietHoursUntil).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam' })})` : ''}</p>)}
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
