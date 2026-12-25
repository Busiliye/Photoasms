import Link from 'next/link';
import { admin } from '@photoasms/services';
import { Badge, Button, Card, PageTitle, Table, when } from '@/components/ui';
import { fmt, getCtx, requireStaffPage } from '@/lib/server';

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; cursor?: string }> }) {
  const p = await requireStaffPage();
  const sp = await searchParams;
  const r = await admin.listAccounts(getCtx(), p, { search: sp.q || undefined, status: (sp.status || undefined) as never, cursor: sp.cursor, limit: 50 });
  return (
    <>
      <PageTitle>Customers</PageTitle>
      <Card>
        <form className="mb-3 flex flex-wrap gap-2" action="/admin/customers">
          <input name="q" defaultValue={sp.q} placeholder="Name, TIN, phone or email" aria-label="Search" className="flex-1 rounded-lg border border-slate-300 px-3 py-2" />
          <select name="status" defaultValue={sp.status ?? ''} aria-label="Status" className="rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">Any status</option><option value="active">active</option><option value="suspended">suspended</option></select>
          <Button kind="navy">Search</Button>
        </form>
        <Table head={['Account', 'Status', 'Currency', 'Available', 'Held', 'Test credit', 'Created']} rows={r.items.map((a) => [<Link key={a.id} className="text-navy underline" href={`/admin/customers/${a.id}`}>{a.name}</Link>, <Badge key="s">{a.status}</Badge>, a.walletCurrency, a.balance ? fmt(a.balance.available, a.walletCurrency) : '—', a.balance ? fmt(a.balance.held, a.walletCurrency) : '—', a.testCreditOnly ? 'yes' : 'no', when(a.createdAt)])} />
        {r.nextCursor && <Link className="mt-3 inline-block text-sm text-navy underline" href={`/admin/customers?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), cursor: r.nextCursor })}`}>More →</Link>}
      </Card>
    </>
  );
}
