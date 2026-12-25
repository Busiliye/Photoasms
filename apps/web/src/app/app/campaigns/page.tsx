import { lt } from '@/lib/lt';
import Link from 'next/link';
import { messaging } from '@photoasms/services';
import { Badge, Card, LinkButton, PageTitle, Table, when } from '@/components/ui';
import { fmt, getCtx, requireCustomer } from '@/lib/server';

export const metadata = { title: 'Campaigns' };

export default async function Campaigns({ searchParams }: { searchParams: Promise<{ cursor?: string; status?: string }> }) {
  const L = await lt();
  const p = await requireCustomer();
  const sp = await searchParams;
  const r = await messaging.listCampaigns(getCtx(), p, { cursor: sp.cursor, status: sp.status || undefined, limit: 25 });
  return (
    <>
      <PageTitle>{L('Campaigns', 'Kampeni')}</PageTitle>
      <Card actions={<LinkButton href="/app/send">{L('New campaign', 'Kampeni mpya')}</LinkButton>}>
        <Table head={[L('Name', 'Jina'), L('Status', 'Hali'), L('Recipients', 'Wapokeaji'), L('Cost', 'Gharama'), L('Scheduled', 'Imepangwa'), L('Created', 'Iliundwa')]} rows={r.items.map((c) => [<Link key={c.id} className="text-navy underline" href={`/app/campaigns/${c.id}`}>{c.name}</Link>, <Badge key="s">{c.status}</Badge>, c.totalRecipients.toLocaleString('en'), fmt(c.finalCostMicros || c.estCostMicros, c.currency), when(c.scheduledAt), when(c.createdAt)])} empty={L('No campaigns yet.', 'Bado hakuna kampeni.')} />
        {r.nextCursor && <Link className="mt-3 inline-block text-sm text-navy underline" href={`/app/campaigns?cursor=${r.nextCursor}`}>{L('Older campaigns →', 'Kampeni za zamani →')}</Link>}
      </Card>
    </>
  );
}
