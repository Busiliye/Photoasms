import { getTranslations } from 'next-intl/server';
import { mfaAction } from '@/app/actions/auth';
import { AuthCard } from '@/components/AuthCard';
import { Button, Field } from '@/components/ui';

export default async function Mfa({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const t = await getTranslations('auth');
  return (
    <AuthCard title={t('mfaTitle')} sp={await searchParams}>
      <p className="mb-3 text-sm text-muted">{t('mfaHint')}</p>
      <form action={mfaAction} className="space-y-3">
        <Field label={t('code')} name="code" required inputMode="numeric" autoComplete="one-time-code" />
        <Button className="w-full">{t('verify')}</Button>
      </form>
    </AuthCard>
  );
}
