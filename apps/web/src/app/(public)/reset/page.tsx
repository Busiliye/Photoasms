import { lt } from '@/lib/lt';
import { getTranslations } from 'next-intl/server';
import { resetAction } from '@/app/actions/auth';
import { AuthCard, DevHint } from '@/components/AuthCard';
import { Button, Field } from '@/components/ui';

export default async function Reset({ searchParams }: { searchParams: Promise<{ id?: string; token?: string; dev?: string; devToken?: string; ok?: string; err?: string }> }) {
  const t = await getTranslations('auth');
  const sp = await searchParams;
  const L = await lt();
  const token = sp.token ?? '';
  const byEmail = !!token || !!sp.devToken || (sp.id ?? '').includes('@');
  return (
    <AuthCard title={t('resetTitle')} sp={sp}>
      <DevHint label={t('devCode')} value={sp.dev} />
      {sp.devToken && !token && <DevHint label={L('Development reset link', 'Kiungo cha majaribio cha kubadilisha nenosiri')} value={`/reset?token=${sp.devToken}`} />}
      <form action={resetAction} className="space-y-3">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="identifier" value={sp.id ?? ''} />
        {!byEmail && <Field label={t('code')} name="code" required inputMode="numeric" autoComplete="one-time-code" />}
        {byEmail && !token && <p className="text-sm text-muted">{L('Open the link we emailed you to continue.', 'Fungua kiungo tulichokutumia kwa barua pepe ili kuendelea.')}</p>}
        {(!byEmail || token) && (
          <>
            <Field label={t('newPassword')} name="password" type="password" required autoComplete="new-password" hint={t('pwHint')} />
            <Button className="w-full">{t('setPassword')}</Button>
          </>
        )}
      </form>
    </AuthCard>
  );
}
