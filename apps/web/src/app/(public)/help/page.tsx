import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { FAQ } from '@/content/legal';

export const metadata = { title: 'Help', description: 'Answers about prices, top-ups, sender IDs, delivery and opt-outs.' };

export default async function Help() {
  const t = await getTranslations('nav');
  const items = FAQ[(await getLocale()) === 'sw' ? 'sw' : 'en'];
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="mb-4 text-2xl font-bold text-navy">{t('help')}</h1>
      <div className="space-y-2">
        {items.map(([q, a]) => (
          <details key={q} className="rounded-lg border border-line bg-white p-4">
            <summary className="cursor-pointer font-semibold text-navy">{q}</summary>
            <p className="mt-2 leading-relaxed">{a}</p>
          </details>
        ))}
      </div>
      <p className="mt-6"><Link className="font-semibold text-navy underline" href="/support">{t('support')} →</Link></p>
    </div>
  );
}
