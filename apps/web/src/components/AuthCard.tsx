import type { ReactNode } from 'react';
import { Notice } from './ui';

export function AuthCard({ title, children, sp, footer }: { title: string; children: ReactNode; sp: { ok?: string; err?: string }; footer?: ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <div className="rounded-xl border border-line bg-white p-6 shadow-sm">
        <h1 className="mb-4 text-xl font-bold text-navy">{title}</h1>
        <Notice sp={sp} />
        {children}
      </div>
      {footer && <div className="mt-4 text-center text-sm text-muted">{footer}</div>}
    </div>
  );
}

export function DevHint({ label, value }: { label: string; value?: string }) {
  // The services only return development codes when APP_ENV/NODE_ENV is not production.
  if (!value) return null;
  return <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{label}: <code data-testid="dev-code" className="font-mono font-bold">{value}</code></p>;
}
