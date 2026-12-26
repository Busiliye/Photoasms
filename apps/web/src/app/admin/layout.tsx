import Image from 'next/image';
import Link from 'next/link';
import { logoutAction } from '@/app/actions/auth';
import { AppNav } from '@/components/AppNav';
import { LocaleSwitch } from '@/components/LocaleSwitch';
import { ThemeSwitch } from '@/components/ThemeSwitch';
import { lt, ls } from '@/lib/lt';
import { requireStaffPage } from '@/lib/server';

export const dynamic = 'force-dynamic';

type L = (en: string, sw: string) => string;
const LINKS = (L: L): [string, string, string[], string][] => [
  ['/admin', L('Dashboard', 'Dashibodi'), [], 'home'],
  ['/admin/customers', L('Customers', 'Wateja'), [], 'customers'],
  ['/admin/payments', L('Payments', 'Malipo'), ['finance'], 'payments'],
  ['/admin/finance', L('Finance', 'Fedha'), ['finance', 'support'], 'finance'],
  ['/admin/senders', L('Sender IDs', 'Majina ya mtumaji'), ['support'], 'senders'],
  ['/admin/review', L('Review queue', 'Foleni ya ukaguzi'), ['support'], 'review'],
  ['/admin/pricing', L('Pricing & routes', 'Bei na njia'), ['finance'], 'pricing'],
  ['/admin/content', L('Content & opt-outs', 'Maudhui na waliojiondoa'), ['support'], 'content'],
  ['/admin/tickets', L('Tickets', 'Tiketi'), ['support'], 'tickets'],
  ['/admin/audit', L('Audit log', 'Kumbukumbu za ukaguzi'), [], 'audit'],
  ['/admin/health', L('System health', 'Afya ya mfumo'), ['support', 'finance'], 'health'],
  ['/admin/staff', L('Staff', 'Wafanyakazi'), ['__super'], 'staff'],
  ['/admin/settings', L('Settings', 'Mipangilio'), ['__super'], 'settings'],
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const p = await requireStaffPage();
  const L = await lt();
  const S = await ls();
  const visible = LINKS(L).filter(([, , roles]) => p.staffRole === 'super_admin' || roles.length === 0 || roles.includes(p.staffRole!));
  return (
    <div className="min-h-screen">
      <header className="bg-ink text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/admin" className="flex items-center gap-2"><Image src="/brand/PHOTOASMS_logo_horizontal_transparent_dark-bg.png" alt="PHOTOASMS" width={130} height={32} /><span className="rounded bg-accent px-2 py-0.5 text-xs font-bold text-ink">{L('ADMIN', 'USIMAMIZI')}</span></Link>
          <div className="flex items-center gap-3 text-sm">
            <span>{S(p.staffRole ?? '')}</span>
            <LocaleSwitch back="/admin" />
            <ThemeSwitch back="/admin" />
            <form action={logoutAction}><button className="rounded-md border border-white/40 px-2 py-1 text-xs font-semibold">{L('Log out', 'Toka')}</button></form>
          </div>
        </div>
        <AppNav items={visible.map(([href, label, , icon]) => ({ href, label, icon }))} primary={['/admin', '/admin/customers', ...(['support', 'super_admin'].includes(p.staffRole!) ? ['/admin/review', '/admin/senders'] : ['/admin/payments', '/admin/finance'])]} root="/admin" label={L('Admin', 'Usimamizi')} moreLabel={L('More', 'Zaidi')} />
      </header>
      <main id="main" className="has-bottom-nav mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
