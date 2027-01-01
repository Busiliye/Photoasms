'use client';
import {
  Activity, BarChart3, BadgeCheck, CalendarClock, Code2, FileText, Gauge, Home, LifeBuoy, Megaphone, MessageSquare, MoreHorizontal,
  Loader2, Receipt, Send, Settings, ShieldCheck, Tags, Ticket, Users, Wallet, type LucideIcon,
} from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import Link, { useLinkStatus } from 'next/link';
import { useState } from 'react';
import { usePathname } from 'next/navigation';

const ICONS: Record<string, LucideIcon> = {
  home: Home, send: Send, campaigns: Megaphone, automations: CalendarClock, messages: MessageSquare, contacts: Users, senders: BadgeCheck, wallet: Wallet,
  reports: BarChart3, developers: Code2, settings: Settings, customers: Users, payments: Receipt, finance: Gauge, review: ShieldCheck,
  pricing: Tags, content: FileText, tickets: Ticket, audit: FileText, health: Activity, staff: LifeBuoy,
};

/** Small spinner shown inside a nav link while the page it opens is loading. */
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <Loader2 size={13} className="animate-spin" aria-label="…" /> : null;
}

export type NavItem = { href: string; label: string; icon: string };

function isActive(path: string, href: string, root: string) {
  return href === root ? path === root : path === href || path.startsWith(`${href}/`);
}

/**
 * Navigation for the customer area and the admin console: a scrolling top bar from tablet width up,
 * and on phones a fixed bottom bar with the main items plus a "More" menu for the rest.
 */
export function AppNav({ items, primary, root, label, moreLabel }: { items: NavItem[]; primary: string[]; root: string; label: string; moreLabel: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const main = items.filter((i) => primary.includes(i.href));
  const rest = items.filter((i) => !primary.includes(i.href));
  const cls = (href: string) => (isActive(path, href, root) ? 'bg-white/15 font-semibold' : 'hover:bg-white/10');
  return (
    <>
      <nav aria-label={label} className="mx-auto hidden max-w-7xl overflow-x-auto px-2 md:block">
        <ul className="flex gap-1 whitespace-nowrap pb-2 text-sm">
          {items.map((i) => {
            const Icon = ICONS[i.icon] ?? Home;
            return (
              <li key={i.href}>
                <Link href={i.href} aria-current={isActive(path, i.href, root) ? 'page' : undefined} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 ${cls(i.href)}`}>
                  <Icon size={15} aria-hidden />{i.label}<Pending />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <nav aria-label={label} className="fixed inset-x-0 bottom-0 z-40 border-t border-white/20 bg-navy pb-[env(safe-area-inset-bottom)] text-white md:hidden">
        <ul className="grid grid-cols-5 text-[11px]">
          {main.map((i) => {
            const Icon = ICONS[i.icon] ?? Home;
            return (
              <li key={i.href}>
                <Link href={i.href} aria-current={isActive(path, i.href, root) ? 'page' : undefined} className={`flex flex-col items-center gap-0.5 px-1 py-2 ${cls(i.href)}`}>
                  <Icon size={20} aria-hidden /><span className="flex max-w-full items-center gap-1 truncate">{i.label}<Pending /></span>
                </Link>
              </li>
            );
          })}
          <li>
            <Dialog.Root open={open} onOpenChange={setOpen}>
              <Dialog.Trigger className="flex h-full w-full flex-col items-center gap-0.5 px-1 py-2 hover:bg-white/10">
                <MoreHorizontal size={20} aria-hidden /><span>{moreLabel}</span>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
                <Dialog.Content aria-describedby={undefined} className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-line bg-white p-3 pb-[calc(1rem+env(safe-area-inset-bottom))] text-ink shadow-xl">
                  <Dialog.Title className="px-3 pb-2 text-sm font-semibold text-muted">{label}</Dialog.Title>
                  <ul className="grid grid-cols-2 gap-1 text-sm">
                    {rest.map((i) => {
                      const Icon = ICONS[i.icon] ?? Home;
                      return (
                        <li key={i.href}>
                          <Link href={i.href} onClick={() => setOpen(false)} aria-current={isActive(path, i.href, root) ? 'page' : undefined} className="flex items-center gap-2 rounded-lg px-3 py-3 hover:bg-slate-50"><Icon size={18} aria-hidden className="text-navy" />{i.label}<Pending /></Link>
                        </li>
                      );
                    })}
                  </ul>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </li>
        </ul>
      </nav>
    </>
  );
}
