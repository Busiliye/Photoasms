import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { signupAction } from '@/app/actions/auth';
import { AuthCard } from '@/components/AuthCard';
import { Button, Field } from '@/components/ui';

export const metadata = { title: 'Create account' };

export default async function Signup({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const t = await getTranslations('auth');
  return (
    <AuthCard title={t('signupTitle')} sp={await searchParams} footer={<>{t('haveAccount')} <Link className="font-semibold text-navy underline" href="/login">{t('submitLogin')}</Link></>}>
      <form action={signupAction} className="space-y-3">
        <Field label={t('name')} name="name" autoComplete="name" />
        <Field label={t('identifier')} name="identifier" required placeholder="0754 123 456" autoComplete="username" />
        <Field label={t('password')} name="password" type="password" required autoComplete="new-password" hint={t('pwHint')} />
        <Button className="w-full">{t('submitSignup')}</Button>
      </form>
    </AuthCard>
  );
}
