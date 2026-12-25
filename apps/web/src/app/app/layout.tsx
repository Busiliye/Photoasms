import { lt } from '@/lib/lt';
import Image from 'next/image';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { logoutAction } from '@/app/actions/auth';
import { exitImpersonationAction } from '@/app/admin/actions';
import { LocaleSwitch } from '@/components/LocaleSwitch';
import { getCtx, requireCustomer } from '@/lib/server';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const L = await lt();
  const p = await requireCustomer();
  const t = await getTranslations('nav');
  const td = await getTranslations('dash');
  const account = await getCtx().db.account.findUniqueOrThrow({ where: { id: p.accountId! }, select: { name: true, status: true } });
  const links: [string, string][] = [
    ['/app', t('dashboard')],
    ['/app/send', t('send')],
    ['/app/campaigns', t('campaigns')],
    ['/app/messages', t('messages')],
    ['/app/contacts', t('contacts')],
    ['/app/sender-ids', t('senderIds')],
    ['/app/wallet', t('wallet')],
    ['/app/reports', t('reports')],
    ['/app/developers', t('developers')],
    ['/app/settings', t('settings')],
  ];
  return (
    <div className="min-h-screen">
      {p.impersonatorId && <div className="bg-amber-400 px-4 py-2 text-center text-sm font-semibold text-ink">{td('impersonating')}: {account.name}. <form action={exitImpersonationAction} className="inline"><button className="underline">{L('Exit', 'Toka')}</button></form></div>}
      {account.status === 'suspended' && <div className="bg-bad px-4 py-2 text-center text-sm font-semibold text-white">{L('This account is suspended. Sending is paused. Contact support.', 'Akaunti hii imesimamishwa. Utumaji umesitishwa. Wasiliana na msaada.')}</div>}
      <header className="bg-navy text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/app" aria-label={L('Dashboard', 'Dashibodi')}><Image src="/brand/PHOTOASMS_logo_horizontal_transparent_dark-bg.png" alt="PHOTOASMS" width={140} height={34} /></Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden sm:inline">{account.name}</span>
            {p.staffRole && <Link href="/admin" className="underline">{t('admin')}</Link>}
            <LocaleSwitch back="/app" />
            <form action={logoutAction}><button className="rounded-md border border-white/40 px-2 py-1 text-xs font-semibold">{t('logout')}</button></form>
          </div>
        </div>
        <nav aria-label="App" className="mx-auto max-w-7xl overflow-x-auto px-2">
          <ul className="flex gap-1 whitespace-nowrap pb-2 text-sm">
            {links.map(([href, label]) => (
              <li key={href}><Link href={href} className="block rounded-md px-3 py-1.5 hover:bg-white/10">{label}</Link></li>
            ))}
          </ul>
        </nav>
      </header>
      <main id="main" className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
