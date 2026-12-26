import { lt } from '@/lib/lt';
import { NETWORKS } from '@photoasms/core';
import { pricing } from '@photoasms/services';
import { pricingAction } from '@/app/admin/actions';
import { Button, Card, Field, Notice, PageTitle, Select, Table, when } from '@/components/ui';
import { fmt, getCtx, requireStaffPage } from '@/lib/server';

function Op({ op, children }: { op: string; children: React.ReactNode }) {
  return <form action={pricingAction} className="grid items-end gap-2 sm:grid-cols-5"><input type="hidden" name="op" value={op} />{children}</form>;
}

export default async function Pricing({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireStaffPage(['finance']);
  const L = await lt();
  const ctx = getCtx();
  const [rates, routes, providers, prefixes, fx] = await Promise.all([
    ctx.db.rate.findMany({ orderBy: [{ currency: 'asc' }, { network: 'asc' }, { minSegments: 'asc' }] }),
    ctx.db.route.findMany({ include: { provider: true }, orderBy: [{ network: 'asc' }, { priority: 'asc' }] }),
    ctx.db.provider.findMany(),
    ctx.db.networkPrefix.findMany({ orderBy: { prefix: 'asc' } }),
    pricing.latestExchangeRate(ctx, 'USD', 'TZS'),
  ]);
  const del = (op: string, name: string, value: string) => (
    <form action={pricingAction}><input type="hidden" name="op" value={op} /><input type="hidden" name={name} value={value} /><button className="text-sm text-bad underline">{L('Delete', 'Futa')}</button></form>
  );
  return (
    <>
      <PageTitle sub={L('Every change is written to the audit log. Prices are per SMS segment; tiers apply by monthly segment volume.', 'Kila badiliko linaandikwa kwenye kumbukumbu za ukaguzi. Bei ni kwa kila kipande cha SMS; viwango hutegemea idadi ya vipande kwa mwezi.')}>{L('Pricing, routes and prefixes', 'Bei, njia na viambishi')}</PageTitle>
      <Notice sp={await searchParams} />
      <div className="grid gap-4">
        <Card title={L('Retail rates', 'Bei za rejareja')}>
          <Table head={[L('Network', 'Mtandao'), L('Currency', 'Sarafu'), L('From segments', 'Kuanzia vipande'), L('Price', 'Bei'), L('Updated', 'Imesasishwa'), '']} rows={rates.map((r) => [r.network, r.currency, r.minSegments.toLocaleString('en'), fmt(r.retailMicros, r.currency, 'rate'), when(r.updatedAt), del('deleteRate', 'id', r.id)])} />
          <div className="mt-3"><Op op="rate"><Select label={L('Network', 'Mtandao')} name="network" options={NETWORKS} /><Select label={L('Currency', 'Sarafu')} name="currency" options={['TZS', 'USD']} /><Field label={L('From segments', 'Kuanzia vipande')} name="minSegments" defaultValue="0" inputMode="numeric" /><Field label={L('Price per segment', 'Bei kwa kipande')} name="retail" required inputMode="decimal" /><Button>{L('Save rate', 'Hifadhi bei')}</Button></Op></div>
        </Card>
        <Card title={L('Routes (upstream provider per network)', 'Njia (mtoa huduma kwa kila mtandao)')}>
          <Table head={[L('Network', 'Mtandao'), L('Provider', 'Mtoa huduma'), L('Priority', 'Kipaumbele'), L('Cost', 'Gharama'), L('Active', 'Hai')]} rows={routes.map((r) => [r.network, r.provider.name, r.priority, fmt(r.costMicros, r.currency, 'rate'), r.active ? L('yes', 'ndiyo') : L('no', 'hapana')])} />
          <form action={pricingAction} className="mt-3 grid items-end gap-2 sm:grid-cols-7">
            <input type="hidden" name="op" value="route" />
            <Select label={L('Network', 'Mtandao')} name="network" options={NETWORKS} />
            <Select label={L('Provider', 'Mtoa huduma')} name="providerCode" options={providers.map((x) => [x.code, x.name] as [string, string])} />
            <Field label={L('Priority', 'Kipaumbele')} name="priority" defaultValue="1" inputMode="numeric" />
            <Field label={L('Cost per segment', 'Gharama kwa kipande')} name="cost" required inputMode="decimal" />
            <Select label={L('Currency', 'Sarafu')} name="currency" options={['TZS', 'USD']} />
            <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="active" defaultChecked /> {L('Active', 'Hai')}</label>
            <Button>{L('Save route', 'Hifadhi njia')}</Button>
          </form>
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={L('Number prefixes', 'Viambishi vya namba')}>
            <p className="mb-2 text-xs text-muted">{L('Unverified prefixes come from public sources; confirm with the TCRA numbering plan before launch.', 'Viambishi visivyothibitishwa vimetoka vyanzo vya umma; thibitisha na mpango wa namba wa TCRA kabla ya kuzindua.')}</p>
            <Table head={[L('Prefix', 'Kiambishi'), L('Network', 'Mtandao'), L('Verified', 'Kimethibitishwa'), L('Note', 'Maelezo'), '']} rows={prefixes.map((x) => [x.prefix, x.network, x.verified ? L('yes', 'ndiyo') : L('no', 'hapana'), x.note ?? '', del('deletePrefix', 'prefix', x.prefix)])} />
            <form action={pricingAction} className="mt-3 grid items-end gap-2 sm:grid-cols-4">
              <input type="hidden" name="op" value="prefix" />
              <Field label={L('Prefix (e.g. 25575)', 'Kiambishi (mf. 25575)')} name="prefix" required inputMode="numeric" />
              <Select label={L('Network', 'Mtandao')} name="network" options={NETWORKS} />
              <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="verified" /> {L('Verified', 'Kimethibitishwa')}</label>
              <Button>{L('Save', 'Hifadhi')}</Button>
            </form>
          </Card>
          <Card title={L('Exchange rate (reporting only)', 'Kiwango cha ubadilishaji (kwa ripoti tu)')}>
            <p className="mb-2 text-sm">{L('Current', 'Cha sasa')}: {fx ? `1 USD = ${(Number(fx.rateMicros) / 1e6).toLocaleString('en')} TZS ${L('since', 'tangu')} ${when(fx.effectiveDate)}` : L('not set', 'hakijawekwa')}</p>
            <form action={pricingAction} className="flex items-end gap-2">
              <input type="hidden" name="op" value="fx" />
              <Field label={L('TZS per 1 USD', 'TZS kwa USD 1')} name="rate" required inputMode="decimal" />
              <Button>{L('Save', 'Hifadhi')}</Button>
            </form>
            <p className="mt-2 text-xs text-muted">{L('Wallets are never converted. This rate is only used for combined finance reports.', 'Pochi hazibadilishwi kamwe. Kiwango hiki kinatumika kwa ripoti za fedha za pamoja tu.')}</p>
          </Card>
        </div>
      </div>
    </>
  );
}
