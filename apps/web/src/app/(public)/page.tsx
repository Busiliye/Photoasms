import { getTranslations } from 'next-intl/server';
import { LinkButton } from '@/components/ui';

export default async function Landing() {
  const t = await getTranslations('landing');
  const features = [1, 2, 3, 4] as const;
  return (
    <>
      <section className="bg-navy text-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <h1 className="max-w-3xl text-3xl font-extrabold leading-tight sm:text-5xl">
            {t('title')}<span className="text-accent">.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-blue-100">{t('lead')}</p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <LinkButton href="/signup">{t('cta')}</LinkButton>
            <a href="/pricing" className="font-semibold underline">{t('pricesFrom')}</a>
          </div>
          <p className="mt-3 text-sm text-blue-200">{t('ctaSub')}</p>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-4 py-12 sm:grid-cols-2">
        {features.map((n) => (
          <div key={n} className="rounded-xl border border-line bg-white p-5">
            <div className="mb-2 h-1 w-10 rounded bg-accent" aria-hidden />
            <h2 className="text-lg font-semibold text-navy">{t(`f${n}t`)}</h2>
            <p className="mt-1 text-muted">{t(`f${n}`)}</p>
          </div>
        ))}
      </section>
      <section className="mx-auto max-w-6xl px-4 pb-16">
        <h2 className="mb-4 text-2xl font-bold text-navy">{t('how')}</h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {([1, 2, 3] as const).map((n) => (
            <li key={n} className="rounded-xl bg-navy-50 p-5">
              <span className="text-3xl font-extrabold text-navy">{n}</span>
              <p className="mt-2">{t(`s${n}`)}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
