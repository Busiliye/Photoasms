import { getTranslations } from 'next-intl/server';
import { forgotAction } from '@/app/actions/auth';
import { AuthCard } from '@/components/AuthCard';
import { Button, Field } from '@/components/ui';

export default async function Forgot({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const t = await getTranslations('auth');
  return (
    <AuthCard title={t('resetTitle')} sp={await searchParams}>
      <form action={forgotAction} className="space-y-3">
        <Field label={t('identifier')} name="identifier" required autoComplete="username" />
        <Button className="w-full">{t('sendReset')}</Button>
      </form>
    </AuthCard>
  );
}
