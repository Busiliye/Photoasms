import { getTranslations } from 'next-intl/server';
import { pricing } from '@photoasms/services';
import { Card, PageTitle, Table } from '@/components/ui';
import { fmt, getCtx } from '@/lib/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pricing', description: 'Bulk SMS prices per network in Tanzania, in TZS and USD.' };

export default async function Pricing() {
  const t = await getTranslations('pricing');
  const list = await pricing.publicPriceList(getCtx());
  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <PageTitle sub={t('lead')}>{t('title')}</PageTitle>
      <div className="grid gap-4">
        {(['TZS', 'USD'] as const).map((c) => {
          const rows = list.filter((r) => r.currency === c);
          return (
            <Card key={c} title={c}>
              {rows.length ? <Table head={[t('network'), t('from'), t('price')]} rows={rows.map((r) => [r.network, r.minSegments.toLocaleString('en'), fmt(r.retailMicros, c, 'rate')])} /> : <p className="text-sm text-muted">{t('none')}</p>}
            </Card>
          );
        })}
      </div>
      <p className="mt-4 text-sm text-muted">{t('segNote')}</p>
    </div>
  );
}
