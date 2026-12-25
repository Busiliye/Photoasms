import Link from 'next/link';
import { documents, ledger, payments } from '@photoasms/services';
import { bankTransferAction, lowBalanceAction, topUpAction } from '@/app/app/actions';
import { Badge, Button, Card, Field, Notice, PageTitle, Select, Stat, Table, when } from '@/components/ui';
import { fmt, getCtx, requireCustomer } from '@/lib/server';

export const metadata = { title: 'Wallet' };

export default async function Wallet({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; cursor?: string }> }) {
  const p = await requireCustomer();
  const sp = await searchParams;
  const ctx = getCtx();
  const account = await ctx.db.account.findUniqueOrThrow({ where: { id: p.accountId! }, include: { wallet: true } });
  const cur = account.walletCurrency;
  const bal = account.wallet ? await ledger.walletBalances(ctx.db, account.wallet.id) : { available: 0n, held: 0n };
  const [hist, pays, invoices] = await Promise.all([
    account.wallet ? ledger.history(ctx, account.wallet.id, { cursor: sp.cursor, limit: 25 }) : { items: [], nextCursor: null },
    payments.listPayments(ctx, { accountId: account.id, limit: 20 }),
    documents.listInvoices(ctx, p),
  ]);
  const prefs = account.notifyPrefs as { lowBalanceSms?: boolean; lowBalanceEmail?: boolean };
  const isOwner = p.role === 'owner';
  const user = await ctx.db.user.findUniqueOrThrow({ where: { id: p.userId! }, select: { phoneE164: true } });
  return (
    <>
      <PageTitle sub={`Wallet currency: ${cur}. Prices and balances are always in this currency.`}>Wallet</PageTitle>
      <Notice sp={sp} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Available" value={<span data-testid="balance">{fmt(bal.available, cur)}</span>} />
        <Stat label="Reserved for sending" value={fmt(bal.held, cur)} />
        <Stat label="Low-balance alert at" value={fmt(account.lowBalanceMicros, cur)} />
      </div>
      {isOwner ? (
        <div className="mb-4 grid gap-4 lg:grid-cols-3">
          <Card title="Top up with mobile money">
            <form action={topUpAction} className="space-y-3">
              <Field label={`Amount (${cur})`} name="amount" required inputMode="decimal" placeholder={cur === 'TZS' ? '10000' : '10'} />
              <Field label="Mobile-money number" name="msisdn" required inputMode="tel" defaultValue={user.phoneE164 ?? ''} />
              <Select label="Wallet" name="walletProvider" options={[['mpesa', 'M-Pesa (Vodacom)'], ['airtel', 'Airtel Money'], ['mixx', 'Mixx by Yas'], ['halopesa', 'HaloPesa']]} />
              <Button>Send payment request</Button>
            </form>
          </Card>
          <Card title="Bank transfer">
            <p className="mb-2 text-sm text-muted">Transfer to the bank account on your invoice, then tell us the bank reference. Finance confirms it within one working day.</p>
            <form action={bankTransferAction} className="space-y-3">
              <Field label={`Amount (${cur})`} name="amount" required inputMode="decimal" />
              <Field label="Bank reference" name="bankRef" required />
              <label className="block text-sm"><span className="mb-1 block font-medium">Proof (PDF, JPG or PNG, optional)</span><input type="file" name="proof" accept=".pdf,.jpg,.jpeg,.png" /></label>
              <Button kind="navy">Submit transfer</Button>
            </form>
          </Card>
          <Card title="Low-balance alert">
            <form action={lowBalanceAction} className="space-y-3">
              <Field label={`Alert me below (${cur})`} name="threshold" inputMode="decimal" defaultValue={(Number(account.lowBalanceMicros) / 1e6).toString()} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="lowBalanceSms" defaultChecked={prefs.lowBalanceSms !== false} /> By SMS</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="lowBalanceEmail" defaultChecked={prefs.lowBalanceEmail !== false} /> By email</label>
              <Button kind="ghost">Save</Button>
            </form>
          </Card>
        </div>
      ) : (
        <p className="mb-4 text-sm text-muted">Only the account owner can top up.</p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Payments">
          <Table head={['Reference', 'Method', 'Amount', 'Status', 'Date', '']} rows={pays.items.map((x) => [x.reference, x.method.replace('_', ' '), fmt(x.amountMicros, x.currency), <Badge key="s">{x.status}</Badge>, when(x.createdAt), x.status === 'succeeded' ? <a key="r" className="text-navy underline" href={`/app/download/receipt?id=${x.id}`}>Receipt</a> : ''])} empty="No payments yet." />
        </Card>
        <Card title="Invoices">
          <Table head={['Number', 'Period', 'Total', '']} rows={invoices.map((i) => [i.number, `${i.periodStart.toISOString().slice(0, 7)}`, fmt(i.totalMicros, i.currency), <a key="d" className="text-navy underline" href={`/app/download/invoice?id=${i.id}`}>PDF</a>])} empty="Invoices are created monthly for your usage." />
        </Card>
      </div>
      <Card title="Transactions" className="mt-4" actions={<span className="flex gap-3 text-sm"><a className="text-navy underline" href="/app/download/transactions?format=csv">CSV</a><a className="text-navy underline" href="/app/download/transactions?format=xlsx">Excel</a></span>}>
        <Table head={['Date', 'Type', 'Amount', 'Reference', 'Note']} rows={hist.items.map((h) => [when(h.at), h.kind.replaceAll('_', ' '), <span key="a" className={h.amountMicros < 0n ? 'text-bad' : 'text-ok'}>{fmt(h.amountMicros, h.currency)}</span>, h.reference ?? '', h.memo ?? ''])} empty="No transactions yet." />
        {hist.nextCursor && <Link className="mt-3 inline-block text-sm text-navy underline" href={`/app/wallet?cursor=${hist.nextCursor}`}>Older →</Link>}
      </Card>
    </>
  );
}
