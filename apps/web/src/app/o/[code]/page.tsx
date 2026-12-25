import Image from 'next/image';
import { getTranslations } from 'next-intl/server';
import { messaging } from '@photoasms/services';
import { optOutAction } from '@/app/actions/public';
import { getCtx } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Stop messages', robots: { index: false } };

/** Public opt-out page. Opening the link does nothing; the person confirms with a button (link scanners cannot opt people out). */
export default async function OptOut({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ done?: string; bad?: string }> }) {
  const { code } = await params;
  const sp = await searchParams;
  const t = await getTranslations('o');
  const link = await messaging.getOptOutLink(getCtx(), code).catch(() => null);
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-12">
      <div className="mb-6 flex justify-center"><Image src="/brand/PHOTOASMS_logo_horizontal_transparent_light-bg.png" alt="PHOTOASMS" width={180} height={44} /></div>
      <div className="rounded-xl border border-line bg-white p-6 text-center">
        <h1 className="mb-3 text-xl font-bold text-navy">{t('title')}</h1>
        {sp.done || link?.used ? (
          <p role="status" className="text-ok">{t('done')}</p>
        ) : !link || sp.bad ? (
          <p role="alert" className="text-bad">{t('invalid')}</p>
        ) : (
          <form action={optOutAction}>
            <p className="mb-4">{t('lead', { sender: link.senderName })} ({link.maskedPhone})</p>
            <input type="hidden" name="code" value={code} />
            <button className="min-h-11 w-full rounded-lg bg-cta px-4 py-2 font-semibold text-white hover:bg-cta-hover">{t('confirm')}</button>
          </form>
        )}
      </div>
    </main>
  );
}
