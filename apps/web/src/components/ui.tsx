import Link from 'next/link';
import type { ReactNode } from 'react';
import { getLocale } from 'next-intl/server';
import { swStatus, swText } from '@/lib/sw-dictionary';
import { SubmitButton } from './SubmitButton';

export function Card({ title, children, actions, className = '' }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5 ${className}`}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-base font-semibold text-navy">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-4">
      <h1 className="text-xl font-bold text-navy sm:text-2xl">{children}</h1>
      {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
    </div>
  );
}

export async function Notice({ sp }: { sp: { ok?: string; err?: string } }) {
  const tr = (await getLocale()) === 'sw' ? swText : (x: string) => x;
  if (sp.err) return <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-bad">{tr(sp.err)}</p>;
  if (sp.ok) return <p role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-ok">{tr(sp.ok)}</p>;
  return null;
}

export function Field({ label, name, type = 'text', defaultValue, required, placeholder, hint, autoComplete, min, max, step, inputMode }: { label: string; name: string; type?: string; defaultValue?: string | number; required?: boolean; placeholder?: string; hint?: string; autoComplete?: string; min?: string | number; max?: string | number; step?: string; inputMode?: 'numeric' | 'tel' | 'email' | 'decimal' | 'text' }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <input name={name} type={type} defaultValue={defaultValue} required={required} placeholder={placeholder} autoComplete={autoComplete} min={min} max={max} step={step} inputMode={inputMode} className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-navy" />
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Select({ label, name, options, defaultValue }: { label: string; name: string; options: readonly (string | [string, string])[]; defaultValue?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <select name={name} defaultValue={defaultValue} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
        {options.map((o) => {
          const [v, l] = Array.isArray(o) ? o : [o, o];
          return <option key={v} value={v}>{l}</option>;
        })}
      </select>
    </label>
  );
}

export function TextArea({ label, name, rows = 4, defaultValue, required, placeholder }: { label: string; name: string; rows?: number; defaultValue?: string; required?: boolean; placeholder?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <textarea name={name} rows={rows} defaultValue={defaultValue} required={required} placeholder={placeholder} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
    </label>
  );
}

const btn = {
  primary: 'bg-cta text-white hover:bg-cta-hover',
  navy: 'bg-navy text-white hover:bg-navy-700',
  ghost: 'border border-slate-300 bg-white text-ink hover:bg-slate-50',
  danger: 'bg-bad text-white hover:bg-red-800',
};

export function Button({ children, kind = 'primary', name, value, formAction, className = '' }: { children: ReactNode; kind?: keyof typeof btn; name?: string; value?: string; formAction?: (fd: FormData) => void | Promise<void>; className?: string }) {
  return (
    <SubmitButton name={name} value={value} formAction={formAction} className={`inline-flex min-h-10 items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold ${btn[kind]} ${className}`}>
      {children}
    </SubmitButton>
  );
}

export function LinkButton({ href, children, kind = 'primary' }: { href: string; children: ReactNode; kind?: keyof typeof btn }) {
  return (
    <Link href={href} className={`inline-flex min-h-10 items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold ${btn[kind]}`}>
      {children}
    </Link>
  );
}

export function Table({ head, rows, empty = 'Nothing here yet.' }: { head: ReactNode[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <div className="-mx-4 overflow-x-auto sm:mx-0">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
            {head.map((h, i) => <th key={i} className="px-3 py-2 font-semibold">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line last:border-0">
              {r.map((c, j) => <td key={j} className="px-3 py-2 align-top">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const tone: Record<string, string> = {
  delivered: 'bg-green-100 text-green-800', approved: 'bg-green-100 text-green-800', completed: 'bg-green-100 text-green-800', succeeded: 'bg-green-100 text-green-800', active: 'bg-green-100 text-green-800', ok: 'bg-green-100 text-green-800',
  failed: 'bg-red-100 text-red-800', rejected: 'bg-red-100 text-red-800', cancelled: 'bg-slate-200 text-slate-700', suspended: 'bg-red-100 text-red-800', expired: 'bg-slate-200 text-slate-700',
};
export async function Badge({ children }: { children: string }) {
  const label = (await getLocale()) === 'sw' ? swStatus(children) : children.replaceAll('_', ' ');
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${tone[children] ?? 'bg-amber-100 text-amber-900'}`}>{label}</span>;
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-white p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-xl font-bold text-navy">{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </div>
  );
}

export function when(d: Date | string | null | undefined) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Dar_es_Salaam' }).format(new Date(d));
}
