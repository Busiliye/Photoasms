'use client';
import { useState } from 'react';
import { useLocale } from 'next-intl';
import { TEMPLATE_LIBRARY, TEMPLATE_SECTORS, type LibraryTemplate, type TemplateSector } from '@photoasms/core';

type Picked = { body: string; locale?: 'en' | 'sw'; type?: LibraryTemplate['type'] };

/** One list with the customer's own templates and the ready-made ones; ready-made texts can switch language. */
export function TemplatePicker({ own, label, onPick }: { own: { id: string; name: string; body: string }[]; label: string; onPick: (p: Picked) => void }) {
  const ui = useLocale() === 'sw' ? 'sw' : 'en';
  const [value, setValue] = useState('');
  const [lang, setLang] = useState<'en' | 'sw'>(ui);
  const ready = TEMPLATE_LIBRARY.find((t) => `lib:${t.id}` === value);
  const use = (t: LibraryTemplate, l: 'en' | 'sw') => {
    setLang(l);
    onPick({ body: t.body[l], locale: l, type: t.type });
  };
  return (
    <div className="text-sm">
      <label className="block">
        <span className="mb-1 block font-medium">{label}</span>
        <select
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            const mine = own.find((x) => x.id === e.target.value);
            if (mine) onPick({ body: mine.body });
            const lib = TEMPLATE_LIBRARY.find((t) => `lib:${t.id}` === e.target.value);
            if (lib) use(lib, lang);
          }}
        >
          <option value="">—</option>
          {own.length > 0 && <optgroup label={ui === 'sw' ? 'Violezo vyangu' : 'My templates'}>{own.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>}
          {(Object.keys(TEMPLATE_SECTORS) as TemplateSector[]).map((s) => (
            <optgroup key={s} label={TEMPLATE_SECTORS[s][ui]}>
              {TEMPLATE_LIBRARY.filter((t) => t.sector === s).map((t) => <option key={t.id} value={`lib:${t.id}`}>{t.name[ui]}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      {ready && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {(['sw', 'en'] as const).map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => use(ready, l)} className={`min-h-9 rounded-full px-3 py-1 text-xs font-semibold ${lang === l ? 'bg-navy text-white' : 'border border-slate-300 bg-white'}`}>{l === 'sw' ? 'Kiswahili' : 'English'}</button>
          ))}
          <span className="text-xs text-muted">{ui === 'sw' ? 'Badilisha maneno yaliyo kwenye [MABANO] kabla ya kutuma.' : 'Replace the words in [BRACKETS] before you send.'}</span>
        </div>
      )}
    </div>
  );
}
