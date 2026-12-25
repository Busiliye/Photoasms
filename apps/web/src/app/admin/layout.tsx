import Image from 'next/image';
import Link from 'next/link';
import { logoutAction } from '@/app/actions/auth';
import { requireStaffPage } from '@/lib/server';

export const dynamic = 'force-dynamic';

const LINKS: [string, string, string[]][] = [
  ['/admin', 'Dashboard', []],
  ['/admin/customers', 'Customers', []],
  ['/admin/payments', 'Payments', ['finance']],
  ['/admin/finance', 'Finance', ['finance', 'support']],
  ['/admin/senders', 'Sender IDs', ['support']],
  ['/admin/review', 'Review queue', ['support']],
  ['/admin/pricing', 'Pricing & routes', ['finance']],
  ['/admin/content', 'Content & opt-outs', ['support']],
  ['/admin/tickets', 'Tickets', ['support']],
  ['/admin/audit', 'Audit log', []],
  ['/admin/health', 'System health', ['support', 'finance']],
  ['/admin/staff', 'Staff', ['__super']],
  ['/admin/settings', 'Settings', ['__super']],
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const p = await requireStaffPage();
  const visible = LINKS.filter(([, , roles]) => p.staffRole === 'super_admin' || roles.length === 0 || roles.includes(p.staffRole!));
  return (
    <div className="min-h-screen">
      <header className="bg-ink text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/admin" className="flex items-center gap-2"><Image src="/brand/PHOTOASMS_logo_horizontal_transparent_dark-bg.png" alt="PHOTOASMS" width={130} height={32} /><span className="rounded bg-accent px-2 py-0.5 text-xs font-bold text-ink">ADMIN</span></Link>
          <div className="flex items-center gap-3 text-sm">
            <span>{p.staffRole?.replace('_', ' ')}</span>
            <form action={logoutAction}><button className="rounded-md border border-white/40 px-2 py-1 text-xs font-semibold">Log out</button></form>
          </div>
        </div>
        <nav aria-label="Admin" className="mx-auto max-w-7xl overflow-x-auto px-2">
          <ul className="flex gap-1 whitespace-nowrap pb-2 text-sm">{visible.map(([href, label]) => <li key={href}><Link href={href} className="block rounded-md px-3 py-1.5 hover:bg-white/10">{label}</Link></li>)}</ul>
        </nav>
      </header>
      <main id="main" className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
