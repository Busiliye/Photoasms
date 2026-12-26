import { lt } from '@/lib/lt';
import Link from 'next/link';
import { listAudit } from '@photoasms/services';
import { Button, Card, PageTitle, Table, when } from '@/components/ui';
import { getCtx, requireStaffPage } from '@/lib/server';

export default async function Audit({ searchParams }: { searchParams: Promise<{ action?: string; accountId?: string; cursor?: string }> }) {
  await requireStaffPage();
  const L = await lt();
  const sp = await searchParams;
  const r = await listAudit(getCtx(), { action: sp.action || undefined, accountId: sp.accountId || undefined, cursor: sp.cursor, limit: 100 });
  const short = (v: unknown) => (v == null ? '' : JSON.stringify(v).slice(0, 160));
  return (
    <>
      <PageTitle>{L('Audit log', 'Kumbukumbu za ukaguzi')}</PageTitle>
      <Card>
        <form className="mb-3 flex flex-wrap gap-2" action="/admin/audit">
          <input name="action" defaultValue={sp.action} placeholder={L('Action starts with, e.g. pricing.', 'Kitendo kinaanza na, mf. pricing.')} aria-label={L('Action', 'Kitendo')} className="rounded-lg border border-slate-300 px-3 py-2" />
          <input name="accountId" defaultValue={sp.accountId} placeholder={L('Account id', 'Kitambulisho cha akaunti')} aria-label={L('Account id', 'Kitambulisho cha akaunti')} className="rounded-lg border border-slate-300 px-3 py-2" />
          <Button kind="navy">{L('Filter', 'Chuja')}</Button>
        </form>
        <Table head={[L('Time', 'Muda'), L('Action', 'Kitendo'), L('Entity', 'Kipengele'), L('Actor', 'Mtendaji'), 'IP', L('Before', 'Kabla'), L('After', 'Baada')]} rows={r.items.map((l) => [when(l.at), l.action, `${l.entity}${l.entityId ? ` ${l.entityId.slice(-8)}` : ''}`, `${l.actorType}${l.actorId ? ` ${l.actorId.slice(-6)}` : ''}`, l.ip ?? '', <code key="b" className="text-xs">{short(l.before)}</code>, <code key="a" className="text-xs">{short(l.after)}</code>])} />
        {r.nextCursor && <Link className="mt-3 inline-block text-sm text-navy underline" href={`/admin/audit?${new URLSearchParams({ ...(sp.action ? { action: sp.action } : {}), ...(sp.accountId ? { accountId: sp.accountId } : {}), cursor: r.nextCursor })}`}>{L('Older', 'Za zamani')} →</Link>}
      </Card>
    </>
  );
}
