'use client';
import { RotateCw } from 'lucide-react';
import { useLocale } from 'next-intl';

/** Shown by error.tsx when a page fails to load. No technical details reach the user; the digest helps support find the log line. */
export function ErrorState({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const sw = useLocale() === 'sw';
  return (
    <div role="alert" className="mx-auto max-w-md rounded-xl border border-line bg-white p-6 text-center">
      <h1 className="text-lg font-bold text-navy">{sw ? 'Ukurasa haukupakia' : 'This page did not load'}</h1>
      <p className="mt-2 text-sm text-muted">{sw ? 'Huenda mtandao ni dhaifu au kuna hitilafu ya muda. Jaribu tena.' : 'The connection may be slow or there was a temporary problem. Please try again.'}</p>
      {error.digest && <p className="mt-2 font-mono text-xs text-muted">{sw ? 'Kumbukumbu' : 'Reference'}: {error.digest}</p>}
      <button onClick={reset} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-cta px-4 py-2 font-semibold text-white hover:bg-cta-hover"><RotateCw size={16} aria-hidden />{sw ? 'Jaribu tena' : 'Try again'}</button>
    </div>
  );
}
