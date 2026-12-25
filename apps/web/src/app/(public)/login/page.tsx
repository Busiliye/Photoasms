import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { loginAction } from '@/app/actions/auth';
import { AuthCard } from '@/components/AuthCard';
import { Button, Field } from '@/components/ui';

export const metadata = { title: 'Log in' };

export default async function Login({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; next?: string }> }) {
  const t = await getTranslations('auth');
  const sp = await searchParams;
  return (
    <AuthCard title={t('loginTitle')} sp={sp} footer={<>{t('noAccount')} <Link className="font-semibold text-navy underline" href="/signup">{t('create')}</Link></>}>
      <form action={loginAction} className="space-y-3">
        <input type="hidden" name="next" value={sp.next ?? ''} />
        <Field label={t('identifier')} name="identifier" required autoComplete="username" />
        <Field label={t('password')} name="password" type="password" required autoComplete="current-password" />
        <Button className="w-full">{t('submitLogin')}</Button>
      </form>
      <Link href="/forgot" className="mt-3 inline-block text-sm text-navy underline">{t('forgot')}</Link>
    </AuthCard>
  );
}
