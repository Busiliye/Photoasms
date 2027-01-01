'use client';
import { useState, useTransition, type FormEvent } from 'react';
import { useLocale } from 'next-intl';
import { calculateSegments, hasUnfilledBlanks } from '@photoasms/core';
import { TemplatePicker } from '@/components/TemplatePicker';
import { WEEKDAYS } from './weekdays';

export interface AutomationValues {
  id?: string;
  name: string;
  kind: 'birthday' | 'recurring';
  frequency: 'daily' | 'weekly' | 'monthly';
  weekday: number;
  dayOfMonth: number;
  sendTime: string;
  body: string;
  senderName: string;
  messageType: 'transactional' | 'promotional';
  locale: 'en' | 'sw';
  groupIds: string[];
}

const box = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2';

export function AutomationForm({ initial, groups, senders, templates, action }: { initial: AutomationValues; groups: { id: string; name: string; count: number }[]; senders: string[]; templates: { id: string; name: string; body: string }[]; action: (fd: FormData) => Promise<{ error: string } | undefined> }) {
  const sw = useLocale() === 'sw';
  const L = (en: string, s: string) => (sw ? s : en);
  const [v, setV] = useState(initial);
  const set = <K extends keyof AutomationValues>(k: K, x: AutomationValues[K]) => setV((o) => ({ ...o, [k]: x }));
  const seg = calculateSegments(v.body);
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  // onSubmit instead of <form action>: React resets a form after an action, which would clear ticked groups after an error.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError('');
    start(async () => {
      const r = await action(fd); // on success the action redirects
      if (r?.error) setError(r.error);
    });
  };
  const birthday = v.kind === 'birthday';
  return (
    <form onSubmit={submit} className="space-y-4">
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <fieldset className="grid gap-2 text-sm sm:grid-cols-2">
        <legend className="mb-1 font-medium">{L('What should be sent?', 'Nini kitumwe?')}</legend>
        {([['birthday', L('Birthday messages', 'Salamu za siku ya kuzaliwa'), L('Each contact gets it on their birthday', 'Kila mtu anaupata siku yake ya kuzaliwa')], ['recurring', L('Repeating reminder', 'Kikumbusho cha kujirudia'), L('The same text to a group: fees, rent, savings', 'Ujumbe uleule kwa kundi: ada, kodi, akiba')]] as const).map(([k, title, sub]) => (
          <label key={k} className={`flex cursor-pointer gap-2 rounded-lg border p-3 ${v.kind === k ? 'border-navy bg-navy-50' : 'border-slate-300'}`}>
            <input type="radio" name="kind" value={k} checked={v.kind === k} onChange={() => setV((o) => ({ ...o, kind: k, messageType: k === 'birthday' ? 'promotional' : 'transactional' }))} />
            <span><span className="block font-semibold">{title}</span><span className="text-xs text-muted">{sub}</span></span>
          </label>
        ))}
      </fieldset>
      <label className="block text-sm"><span className="mb-1 block font-medium">{L('Name', 'Jina')}</span><input name="name" required maxLength={80} value={v.name} onChange={(e) => set('name', e.target.value)} placeholder={birthday ? L('Customer birthdays', 'Siku za kuzaliwa za wateja') : L('Monthly fees', 'Ada ya kila mwezi')} className={box} /></label>
      <div className="grid gap-3 sm:grid-cols-3">
        {!birthday && (
          <label className="block text-sm"><span className="mb-1 block font-medium">{L('How often', 'Mara ngapi')}</span>
            <select name="frequency" value={v.frequency} onChange={(e) => set('frequency', e.target.value as AutomationValues['frequency'])} className={box}>
              <option value="daily">{L('Every day', 'Kila siku')}</option><option value="weekly">{L('Every week', 'Kila wiki')}</option><option value="monthly">{L('Every month', 'Kila mwezi')}</option>
            </select></label>
        )}
        {!birthday && v.frequency === 'weekly' && (
          <label className="block text-sm"><span className="mb-1 block font-medium">{L('Day of the week', 'Siku ya wiki')}</span>
            <select name="weekday" value={v.weekday} onChange={(e) => set('weekday', Number(e.target.value))} className={box}>{WEEKDAYS.map((d, i) => <option key={d[0]} value={i + 1}>{L(d[0], d[1])}</option>)}</select></label>
        )}
        {!birthday && v.frequency === 'monthly' && (
          <label className="block text-sm"><span className="mb-1 block font-medium">{L('Day of the month', 'Tarehe ya mwezi')}</span>
            <select name="dayOfMonth" value={v.dayOfMonth} onChange={(e) => set('dayOfMonth', Number(e.target.value))} className={box}>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>
            {v.dayOfMonth > 28 && <span className="mt-1 block text-xs text-muted">{L('In shorter months it goes out on the last day.', 'Miezi mifupi hutumwa siku ya mwisho.')}</span>}</label>
        )}
        <label className="block text-sm"><span className="mb-1 block font-medium">{L('Time (Tanzania, 24-hour)', 'Saa (Tanzania, mfumo wa saa 24)')}</span><input type="time" name="sendTime" required value={v.sendTime} onChange={(e) => set('sendTime', e.target.value)} className={box} /></label>
      </div>
      <fieldset className="text-sm">
        <legend className="mb-1 font-medium">{birthday ? L('Only these groups (optional)', 'Makundi haya tu (si lazima)') : L('Send to', 'Tuma kwa')}</legend>
        {groups.length ? <div className="flex flex-wrap gap-3">{groups.map((g) => <label key={g.id} className="flex items-center gap-1"><input type="checkbox" name="groupIds" value={g.id} checked={v.groupIds.includes(g.id)} onChange={(e) => set('groupIds', e.target.checked ? [...v.groupIds, g.id] : v.groupIds.filter((x) => x !== g.id))} /> {g.name} ({g.count})</label>)}</div> : <p className="text-muted">{L('No groups yet. Create one under Contacts.', 'Bado hakuna makundi. Unda moja kwenye Anwani.')}</p>}
      </fieldset>
      <TemplatePicker own={templates} label={L('Start from a template', 'Anza na kiolezo')} onPick={(t) => setV((o) => ({ ...o, body: t.body, locale: t.locale ?? o.locale, messageType: t.type ?? o.messageType }))} />
      <label className="block text-sm"><span className="mb-1 block font-medium">{L('Message', 'Ujumbe')}</span><textarea name="body" required rows={4} value={v.body} onChange={(e) => set('body', e.target.value)} className={box} />
        <span className="mt-1 block text-xs text-muted">{seg.characters} {L('characters', 'herufi')} · {seg.segments} SMS. {L('Use {first_name} for the name.', 'Tumia {jina} kuweka jina.')}</span>
        {hasUnfilledBlanks(v.body) && <span className="mt-1 block rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">{L('Replace the words in [BRACKETS] before you save.', 'Badilisha maneno yaliyo kwenye [MABANO] kabla ya kuhifadhi.')}</span>}</label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm"><span className="mb-1 block font-medium">{L('Message type', 'Aina ya ujumbe')}</span>
          <select name="messageType" value={v.messageType} onChange={(e) => set('messageType', e.target.value as AutomationValues['messageType'])} className={box}><option value="transactional">{L('Service (reminders)', 'Wa huduma (vikumbusho)')}</option><option value="promotional">{L('Promotional (greetings, offers)', 'Wa matangazo (salamu, ofa)')}</option></select>
          {v.messageType === 'promotional' && <span className="mt-1 block text-xs text-muted">{L('An opt-out line is added to the text.', 'Mstari wa kujiondoa unaongezwa kwenye ujumbe.')}</span>}</label>
        <label className="block text-sm"><span className="mb-1 block font-medium">{L('Sender ID', 'Jina la mtumaji')}</span><select name="senderName" value={v.senderName} onChange={(e) => set('senderName', e.target.value)} className={box}><option value="">{L('Default', 'Chaguo-msingi')}</option>{senders.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="block text-sm"><span className="mb-1 block font-medium">{L('Opt-out language', 'Lugha ya kujiondoa')}</span><select name="locale" value={v.locale} onChange={(e) => set('locale', e.target.value as 'en' | 'sw')} className={box}><option value="en">English</option><option value="sw">Kiswahili</option></select></label>
      </div>
      <p className="text-xs text-muted">{L('Each time it runs, the cost is taken from your wallet without asking again. You can pause it at any time.', 'Kila unapotumwa, gharama inakatwa kwenye pochi yako bila kuulizwa tena. Unaweza kusitisha wakati wowote.')}</p>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-bad">{error}</p>}
      <button disabled={pending} className="inline-flex min-h-10 items-center justify-center rounded-lg bg-cta px-4 py-2 text-sm font-semibold text-white hover:bg-cta-hover disabled:opacity-60">{v.id ? L('Save changes', 'Hifadhi mabadiliko') : L('Turn on', 'Washa')}</button>
    </form>
  );
}
