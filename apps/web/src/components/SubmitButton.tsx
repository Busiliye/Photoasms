'use client';
import { Loader2 } from 'lucide-react';
import { useFormStatus } from 'react-dom';
import type { ReactNode } from 'react';

/** Submit button that shows a spinner and blocks double submits while its form's server action runs. */
export function SubmitButton({ children, className, name, value, formAction }: { children: ReactNode; className: string; name?: string; value?: string; formAction?: (fd: FormData) => void | Promise<void> }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} formAction={formAction} aria-busy={pending || undefined} disabled={pending} className={`${className} gap-2 disabled:cursor-wait disabled:opacity-70`}>
      {pending && <Loader2 size={16} className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
