import { lt, ls } from '@/lib/lt';
import Link from 'next/link';
import { documents, ledger, payments } from '@photoasms/services';
import { bankTransferAction, lowBalanceAction, topUpAction } from '@/app/app/actions';
import { Badge, Button, Card, Field, Notice, PageTitle, Select, Stat, Table, when } from '@/components/ui';
import { fmt, getCtx, requireCustomer } from '@/lib/server';

export const metadata = { title: 'Wallet' };

export default async function Wallet({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; cursor?: string }> }) {
  const L = await lt();
  const S = await ls();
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
      <PageTitle sub={L(`Wallet currency: ${cur}. Prices and balances are always in this currency.`, `Sarafu ya pochi: ${cur}. Bei na salio daima ziko kwa sarafu hii.`)}>{L('Wallet', 'Pochi')}</PageTitle>
      <Notice sp={sp} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label={L('Available', 'Linalopatikana')} value={<span data-testid="balance">{fmt(bal.available, cur)}</span>} />
        <Stat label={L('Reserved for sending', 'Limetengwa kwa kutuma')} value={fmt(bal.held, cur)} />
        <Stat label={L('Low-balance alert at', 'Tahadhari ya salio dogo kwa')} value={fmt(account.lowBalanceMicros, cur)} />
      </div>
      {isOwner ? (
        <div className="mb-4 grid gap-4 lg:grid-cols-3">
          <Card title={L('Top up with mobile money', 'Ongeza salio kwa pesa za simu')}>
            <form action={topUpAction} className="space-y-3">
              <Field label={`${L('Amount', 'Kiasi')} (${cur})`} name="amount" required inputMode="decimal" placeholder={cur === 'TZS' ? '10000' : '10'} />
              <Field label={L('Mobile-money number', 'Namba ya pesa za simu')} name="msisdn" required inputMode="tel" defaultValue={user.phoneE164 ?? ''} />
              <Select label={L('Wallet', 'Pochi')} name="walletProvider" options={[['mpesa', 'M-Pesa (Vodacom)'], ['airtel', 'Airtel Money'], ['mixx', 'Mixx by Yas'], ['halopesa', 'HaloPesa']]} />
              <Button>{L('Send payment request', 'Tuma ombi la malipo')}</Button>
            </form>
          </Card>
          <Card title={L('Bank transfer', 'Uhamisho wa benki')}>
            <p className="mb-2 text-sm text-muted">{L('Transfer to the bank account on your invoice, then tell us the bank reference. Finance confirms it within one working day.', 'Hamisha kwenda akaunti ya benki iliyo kwenye ankara yako, kisha tuambie kumbukumbu ya benki. Timu ya fedha huthibitisha ndani ya siku moja ya kazi.')}</p>
            <form action={bankTransferAction} className="space-y-3">
              <Field label={`${L('Amount', 'Kiasi')} (${cur})`} name="amount" required inputMode="decimal" />
              <Field label={L('Bank reference', 'Kumbukumbu ya benki')} name="bankRef" required />
              <label className="block text-sm"><span className="mb-1 block font-medium">{L('Proof (PDF, JPG or PNG, optional)', 'Uthibitisho (PDF, JPG au PNG, si lazima)')}</span><input type="file" name="proof" accept=".pdf,.jpg,.jpeg,.png" /></label>
              <Button kind="navy">{L('Submit transfer', 'Wasilisha uhamisho')}</Button>
            </form>
          </Card>
          <Card title={L('Low-balance alert', 'Tahadhari ya salio dogo')}>
            <form action={lowBalanceAction} className="space-y-3">
              <Field label={`${L('Alert me below', 'Nijulishe salio likishuka chini ya')} (${cur})`} name="threshold" inputMode="decimal" defaultValue={(Number(account.lowBalanceMicros) / 1e6).toString()} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="lowBalanceSms" defaultChecked={prefs.lowBalanceSms !== false} /> {L('By SMS', 'Kwa SMS')}</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="lowBalanceEmail" defaultChecked={prefs.lowBalanceEmail !== false} /> {L('By email', 'Kwa barua pepe')}</label>
              <Button kind="ghost">{L('Save', 'Hifadhi')}</Button>
            </form>
          </Card>
        </div>
      ) : (
        <p className="mb-4 text-sm text-muted">{L('Only the account owner can top up.', 'Mmiliki wa akaunti pekee ndiye anaweza kuongeza salio.')}</p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L('Payments', 'Malipo')}>
          <Table head={[L('Reference', 'Kumbukumbu'), L('Method', 'Njia'), L('Amount', 'Kiasi'), L('Status', 'Hali'), L('Date', 'Tarehe'), '']} rows={pays.items.map((x) => [x.reference, S(x.method), fmt(x.amountMicros, x.currency), <Badge key="s">{x.status}</Badge>, when(x.createdAt), x.status === 'succeeded' ? <a key="r" className="text-navy underline" href={`/app/download/receipt?id=${x.id}`}>{L('Receipt', 'Risiti')}</a> : ''])} empty={L('No payments yet.', 'Bado hakuna malipo.')} />
        </Card>
        <Card title={L('Invoices', 'Ankara')}>
          <Table head={[L('Number', 'Namba'), L('Period', 'Kipindi'), L('Total', 'Jumla'), '']} rows={invoices.map((i) => [i.number, `${i.periodStart.toISOString().slice(0, 7)}`, fmt(i.totalMicros, i.currency), <a key="d" className="text-navy underline" href={`/app/download/invoice?id=${i.id}`}>{L('PDF', 'PDF')}</a>])} empty={L('Invoices are created monthly for your usage.', 'Ankara hutengenezwa kila mwezi kwa matumizi yako.')} />
        </Card>
      </div>
      <Card title={L('Transactions', 'Miamala')} className="mt-4" actions={<span className="flex gap-3 text-sm"><a className="text-navy underline" href="/app/download/transactions?format=csv">CSV</a><a className="text-navy underline" href="/app/download/transactions?format=xlsx">Excel</a></span>}>
        <Table head={[L('Date', 'Tarehe'), L('Type', 'Aina'), L('Amount', 'Kiasi'), L('Reference', 'Kumbukumbu'), L('Note', 'Maelezo')]} rows={hist.items.map((h) => [when(h.at), S(h.kind), <span key="a" className={h.amountMicros < 0n ? 'text-bad' : 'text-ok'}>{fmt(h.amountMicros, h.currency)}</span>, h.reference ?? '', h.memo ?? ''])} empty={L('No transactions yet.', 'Bado hakuna miamala.')} />
        {hist.nextCursor && <Link className="mt-3 inline-block text-sm text-navy underline" href={`/app/wallet?cursor=${hist.nextCursor}`}>{L('Older →', 'Za zamani →')}</Link>}
      </Card>
    </>
  );
}
