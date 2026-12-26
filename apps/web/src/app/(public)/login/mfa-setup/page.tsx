import { lt } from '@/lib/lt';
import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { auth } from '@photoasms/services';
import { mfaSetupAction } from '@/app/actions/auth';
import { AuthCard } from '@/components/AuthCard';
import { Button, Field } from '@/components/ui';
import { currentPrincipal, getCtx } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Staff must set up an authenticator app before they can use the admin console. */
export default async function MfaSetup({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; next?: string }> }) {
  const p = await currentPrincipal({ allowPendingMfa: true });
  if (!p) redirect('/login');
  const sp = await searchParams;
  const L = await lt();
  const setup = await auth.beginTotpSetup(getCtx(), p.userId!).catch(() => null);
  if (!setup) redirect('/login/mfa');
  const { secret, uri } = setup;
  const svg = await QRCode.toString(uri, { type: 'svg', margin: 1, width: 200 });
  return (
    <AuthCard title={L('Set up two-factor authentication', 'Weka uthibitishaji wa hatua mbili')} sp={sp}>
      <p className="mb-3 text-sm text-muted">{L('Scan this code with an authenticator app (for example Google Authenticator, Microsoft Authenticator or Aegis), then enter the 6-digit code it shows.', 'Changanua msimbo huu kwa programu ya uthibitishaji (kwa mfano Google Authenticator, Microsoft Authenticator au Aegis), kisha weka msimbo wa tarakimu 6 unaoonyeshwa.')}</p>
      <div className="mx-auto mb-3 w-[200px]" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="mb-3 break-all text-center font-mono text-xs">{secret}</p>
      <form action={mfaSetupAction} className="space-y-3">
        <input type="hidden" name="next" value={sp.next ?? (p.staffRole ? '/admin' : '/app/settings')} />
        <Field label={L('6-digit code', 'Msimbo wa tarakimu 6')} name="code" required inputMode="numeric" autoComplete="one-time-code" />
        <Button className="w-full">{L('Turn on two-factor', 'Washa uthibitishaji wa hatua mbili')}</Button>
      </form>
    </AuthCard>
  );
}
