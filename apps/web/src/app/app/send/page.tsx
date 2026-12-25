import { lt } from '@/lib/lt';
import { contacts, messaging } from '@photoasms/services';
import { Card, Notice, PageTitle, Button, Field } from '@/components/ui';
import { getCtx, requireCustomer } from '@/lib/server';
import { getTranslations } from 'next-intl/server';
import { Composer } from './Composer';
import { saveTemplateAction } from './actions';

export const metadata = { title: 'Send SMS' };

export default async function SendPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const L = await lt();
  const p = await requireCustomer();
  const t = await getTranslations('send');
  const ctx = getCtx();
  const [senders, groups, templates, account] = await Promise.all([
    ctx.db.senderIdNetworkStatus.findMany({ where: { senderId: { accountId: p.accountId! }, status: 'approved' }, select: { senderId: { select: { name: true } } } }),
    contacts.listGroups(ctx, p),
    messaging.listTemplates(ctx, p),
    ctx.db.account.findUniqueOrThrow({ where: { id: p.accountId! }, select: { locale: true } }),
  ]);
  const senderNames = [...new Set(senders.map((s) => s.senderId.name))].sort();
  return (
    <>
      <PageTitle>{t('title')}</PageTitle>
      <Notice sp={await searchParams} />
      <Composer senders={senderNames} groups={groups.map((g) => ({ id: g.id, name: g.name, count: g.members }))} templates={templates.map((x) => ({ id: x.id, name: x.name, body: x.body }))} defaultLocale={account.locale} />
      <Card title={t('saveTemplate')} className="mt-4">
        <form action={saveTemplateAction} className="grid gap-3 sm:grid-cols-3">
          <Field label={L('Template name', 'Jina la kiolezo')} name="templateName" required />
          <label className="block text-sm sm:col-span-2"><span className="mb-1 block font-medium">{L('Text', 'Maandishi')}</span><textarea name="body" rows={2} required className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          <div><Button kind="ghost">{t('saveTemplate')}</Button></div>
        </form>
      </Card>
    </>
  );
}
