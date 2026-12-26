import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { onboardingAction } from '@/app/actions/auth';
import { AuthCard } from '@/components/AuthCard';
import { Button, Field, Select } from '@/components/ui';
import { requireUser } from '@/lib/server';

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireUser();
  const t = await getTranslations('auth');
  return (
    <AuthCard title={t('onboardTitle')} sp={await searchParams}>
      <form action={onboardingAction} className="space-y-3">
        <Field label={t('business')} name="name" required autoComplete="organization" />
        <Select label={t('type')} name="type" options={[['business', 'Business / Biashara'], ['ngo', 'NGO'], ['school', 'School / Shule'], ['church', 'Religious / Dini'], ['government', 'Government / Serikali'], ['individual', 'Individual / Mtu binafsi']]} />
        <Field label={t('tin')} name="tin" inputMode="numeric" />
        <Field label={t('regNo')} name="regNo" />
        <Select label={t('currency')} name="currency" options={['TZS', 'USD']} />
        <p className="text-xs text-muted">{t('currencyHint')}</p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="acceptTerms" required className="mt-1" />
          <span>{t('terms')} (<Link href="/terms" className="underline" target="_blank">{t('termsLink')}</Link>, <Link href="/privacy" className="underline" target="_blank">{t('privacyLink')}</Link>)</span>
        </label>
        <Button className="w-full">{t('create')}</Button>
      </form>
    </AuthCard>
  );
}
