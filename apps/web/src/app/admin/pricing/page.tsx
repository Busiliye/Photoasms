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
  const ctx = getCtx();
  const [rates, routes, providers, prefixes, fx] = await Promise.all([
    ctx.db.rate.findMany({ orderBy: [{ currency: 'asc' }, { network: 'asc' }, { minSegments: 'asc' }] }),
    ctx.db.route.findMany({ include: { provider: true }, orderBy: [{ network: 'asc' }, { priority: 'asc' }] }),
    ctx.db.provider.findMany(),
    ctx.db.networkPrefix.findMany({ orderBy: { prefix: 'asc' } }),
    pricing.latestExchangeRate(ctx, 'USD', 'TZS'),
  ]);
  const del = (op: string, name: string, value: string) => (
    <form action={pricingAction}><input type="hidden" name="op" value={op} /><input type="hidden" name={name} value={value} /><button className="text-sm text-bad underline">Delete</button></form>
  );
  return (
    <>
      <PageTitle sub="Every change is written to the audit log. Prices are per SMS segment; tiers apply by monthly segment volume.">Pricing, routes and prefixes</PageTitle>
      <Notice sp={await searchParams} />
      <div className="grid gap-4">
        <Card title="Retail rates">
          <Table head={['Network', 'Currency', 'From segments', 'Price', 'Updated', '']} rows={rates.map((r) => [r.network, r.currency, r.minSegments.toLocaleString('en'), fmt(r.retailMicros, r.currency, 'rate'), when(r.updatedAt), del('deleteRate', 'id', r.id)])} />
          <div className="mt-3"><Op op="rate"><Select label="Network" name="network" options={NETWORKS} /><Select label="Currency" name="currency" options={['TZS', 'USD']} /><Field label="From segments" name="minSegments" defaultValue="0" inputMode="numeric" /><Field label="Price per segment" name="retail" required inputMode="decimal" /><Button>Save rate</Button></Op></div>
        </Card>
        <Card title="Routes (upstream provider per network)">
          <Table head={['Network', 'Provider', 'Priority', 'Cost', 'Active']} rows={routes.map((r) => [r.network, r.provider.name, r.priority, fmt(r.costMicros, r.currency, 'rate'), r.active ? 'yes' : 'no'])} />
          <form action={pricingAction} className="mt-3 grid items-end gap-2 sm:grid-cols-7">
            <input type="hidden" name="op" value="route" />
            <Select label="Network" name="network" options={NETWORKS} />
            <Select label="Provider" name="providerCode" options={providers.map((x) => [x.code, x.name] as [string, string])} />
            <Field label="Priority" name="priority" defaultValue="1" inputMode="numeric" />
            <Field label="Cost per segment" name="cost" required inputMode="decimal" />
            <Select label="Currency" name="currency" options={['TZS', 'USD']} />
            <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="active" defaultChecked /> Active</label>
            <Button>Save route</Button>
          </form>
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Number prefixes">
            <p className="mb-2 text-xs text-muted">Unverified prefixes come from public sources; confirm with the TCRA numbering plan before launch.</p>
            <Table head={['Prefix', 'Network', 'Verified', 'Note', '']} rows={prefixes.map((x) => [x.prefix, x.network, x.verified ? 'yes' : 'no', x.note ?? '', del('deletePrefix', 'prefix', x.prefix)])} />
            <form action={pricingAction} className="mt-3 grid items-end gap-2 sm:grid-cols-4">
              <input type="hidden" name="op" value="prefix" />
              <Field label="Prefix (e.g. 25575)" name="prefix" required inputMode="numeric" />
              <Select label="Network" name="network" options={NETWORKS} />
              <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="verified" /> Verified</label>
              <Button>Save</Button>
            </form>
          </Card>
          <Card title="Exchange rate (reporting only)">
            <p className="mb-2 text-sm">Current: {fx ? `1 USD = ${(Number(fx.rateMicros) / 1e6).toLocaleString('en')} TZS since ${when(fx.effectiveDate)}` : 'not set'}</p>
            <form action={pricingAction} className="flex items-end gap-2">
              <input type="hidden" name="op" value="fx" />
              <Field label="TZS per 1 USD" name="rate" required inputMode="decimal" />
              <Button>Save</Button>
            </form>
            <p className="mt-2 text-xs text-muted">Wallets are never converted. This rate is only used for combined finance reports.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
