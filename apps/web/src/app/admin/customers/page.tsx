import { lt, ls } from '@/lib/lt';
import Link from 'next/link';
import { admin } from '@photoasms/services';
import { Badge, Button, Card, PageTitle, Table, when } from '@/components/ui';
import { fmt, getCtx, requireStaffPage } from '@/lib/server';

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; cursor?: string }> }) {
  const p = await requireStaffPage();
  const L = await lt();
  const S = await ls();
  const sp = await searchParams;
  const r = await admin.listAccounts(getCtx(), p, { search: sp.q || undefined, status: (sp.status || undefined) as never, cursor: sp.cursor, limit: 50 });
  return (
    <>
      <PageTitle>{L('Customers', 'Wateja')}</PageTitle>
      <Card>
        <form className="mb-3 flex flex-wrap gap-2" action="/admin/customers">
          <input name="q" defaultValue={sp.q} placeholder={L('Name, TIN, phone or email', 'Jina, TIN, simu au barua pepe')} aria-label={L('Search', 'Tafuta')} className="flex-1 rounded-lg border border-slate-300 px-3 py-2" />
          <select name="status" defaultValue={sp.status ?? ''} aria-label={L('Status', 'Hali')} className="rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">{L('Any status', 'Hali yoyote')}</option><option value="active">{S('active')}</option><option value="suspended">{S('suspended')}</option></select>
          <Button kind="navy">{L('Search', 'Tafuta')}</Button>
        </form>
        <Table head={[L('Account', 'Akaunti'), L('Status', 'Hali'), L('Currency', 'Sarafu'), L('Available', 'Linalopatikana'), L('Held', 'Lililozuiliwa'), L('Test credit', 'Salio la majaribio'), L('Created', 'Iliundwa')]} rows={r.items.map((a) => [<Link key={a.id} className="text-navy underline" href={`/admin/customers/${a.id}`}>{a.name}</Link>, <Badge key="s">{a.status}</Badge>, a.walletCurrency, a.balance ? fmt(a.balance.available, a.walletCurrency) : '—', a.balance ? fmt(a.balance.held, a.walletCurrency) : '—', a.testCreditOnly ? L('yes', 'ndiyo') : L('no', 'hapana'), when(a.createdAt)])} />
        {r.nextCursor && <Link className="mt-3 inline-block text-sm text-navy underline" href={`/admin/customers?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), cursor: r.nextCursor })}`}>{L('More', 'Zaidi')} →</Link>}
      </Card>
    </>
  );
}
