import { lt } from '@/lib/lt';
import Image from 'next/image';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { logoutAction } from '@/app/actions/auth';
import { exitImpersonationAction } from '@/app/admin/actions';
import { AppNav, type NavItem } from '@/components/AppNav';
import { LocaleSwitch } from '@/components/LocaleSwitch';
import { ThemeSwitch } from '@/components/ThemeSwitch';
import { getCtx, requireCustomer } from '@/lib/server';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const L = await lt();
  const p = await requireCustomer();
  const t = await getTranslations('nav');
  const td = await getTranslations('dash');
  const account = await getCtx().db.account.findUniqueOrThrow({ where: { id: p.accountId! }, select: { name: true, status: true } });
  const links: NavItem[] = [
    { href: '/app', label: t('dashboard'), icon: 'home' },
    { href: '/app/send', label: t('send'), icon: 'send' },
    { href: '/app/campaigns', label: t('campaigns'), icon: 'campaigns' },
    { href: '/app/automations', label: t('automations'), icon: 'automations' },
    { href: '/app/messages', label: t('messages'), icon: 'messages' },
    { href: '/app/contacts', label: t('contacts'), icon: 'contacts' },
    { href: '/app/sender-ids', label: t('senderIds'), icon: 'senders' },
    { href: '/app/wallet', label: t('wallet'), icon: 'wallet' },
    { href: '/app/reports', label: t('reports'), icon: 'reports' },
    { href: '/app/developers', label: t('developers'), icon: 'developers' },
    { href: '/app/settings', label: t('settings'), icon: 'settings' },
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
            <ThemeSwitch back="/app" />
            <form action={logoutAction}><button className="rounded-md border border-white/40 px-2 py-1 text-xs font-semibold">{t('logout')}</button></form>
          </div>
        </div>
        <AppNav items={links} primary={['/app', '/app/send', '/app/contacts', '/app/wallet']} root="/app" label={L('App', 'Programu')} moreLabel={L('More', 'Zaidi')} />
      </header>
      <main id="main" className="has-bottom-nav mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
