import Image from 'next/image';
import Link from 'next/link';
import { logoutAction } from '@/app/actions/auth';
import { LocaleSwitch } from '@/components/LocaleSwitch';
import { lt, ls } from '@/lib/lt';
import { requireStaffPage } from '@/lib/server';

export const dynamic = 'force-dynamic';

type L = (en: string, sw: string) => string;
const LINKS = (L: L): [string, string, string[]][] => [
  ['/admin', L('Dashboard', 'Dashibodi'), []],
  ['/admin/customers', L('Customers', 'Wateja'), []],
  ['/admin/payments', L('Payments', 'Malipo'), ['finance']],
  ['/admin/finance', L('Finance', 'Fedha'), ['finance', 'support']],
  ['/admin/senders', L('Sender IDs', 'Majina ya mtumaji'), ['support']],
  ['/admin/review', L('Review queue', 'Foleni ya ukaguzi'), ['support']],
  ['/admin/pricing', L('Pricing & routes', 'Bei na njia'), ['finance']],
  ['/admin/content', L('Content & opt-outs', 'Maudhui na waliojiondoa'), ['support']],
  ['/admin/tickets', L('Tickets', 'Tiketi'), ['support']],
  ['/admin/audit', L('Audit log', 'Kumbukumbu za ukaguzi'), []],
  ['/admin/health', L('System health', 'Afya ya mfumo'), ['support', 'finance']],
  ['/admin/staff', L('Staff', 'Wafanyakazi'), ['__super']],
  ['/admin/settings', L('Settings', 'Mipangilio'), ['__super']],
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
            <form action={logoutAction}><button className="rounded-md border border-white/40 px-2 py-1 text-xs font-semibold">{L('Log out', 'Toka')}</button></form>
          </div>
        </div>
        <nav aria-label={L('Admin', 'Usimamizi')} className="mx-auto max-w-7xl overflow-x-auto px-2">
          <ul className="flex gap-1 whitespace-nowrap pb-2 text-sm">{visible.map(([href, label]) => <li key={href}><Link href={href} className="block rounded-md px-3 py-1.5 hover:bg-white/10">{label}</Link></li>)}</ul>
        </nav>
      </header>
      <main id="main" className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
