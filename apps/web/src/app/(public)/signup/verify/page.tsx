import { getTranslations } from 'next-intl/server';
import { resendCodeAction, verifySignupAction } from '@/app/actions/auth';
import { AuthCard, DevHint } from '@/components/AuthCard';
import { Button, Field } from '@/components/ui';

export default async function Verify({ searchParams }: { searchParams: Promise<{ id?: string; dev?: string; ok?: string; err?: string }> }) {
  const t = await getTranslations('auth');
  const sp = await searchParams;
  return (
    <AuthCard title={t('verifyTitle')} sp={sp}>
      <p className="mb-3 text-sm text-muted">{sp.id}</p>
      <DevHint label={t('devCode')} value={sp.dev} />
      <form action={verifySignupAction} className="space-y-3">
        <input type="hidden" name="identifier" value={sp.id ?? ''} />
        <Field label={t('code')} name="code" required inputMode="numeric" autoComplete="one-time-code" />
        <Button className="w-full">{t('verify')}</Button>
      </form>
      <form action={resendCodeAction} className="mt-3">
        <input type="hidden" name="identifier" value={sp.id ?? ''} />
        <button className="text-sm font-semibold text-navy underline">Resend code / Tuma tena</button>
      </form>
    </AuthCard>
  );
}
