import { getAllSettings, SETTING_DEFAULTS } from '@photoasms/services';
import { settingAction } from '@/app/admin/actions';
import { Button, Card, Notice, PageTitle } from '@/components/ui';
import { getCtx, requireStaffPage } from '@/lib/server';

const HELP: Partial<Record<keyof typeof SETTING_DEFAULTS, string>> = {
  vatRateBp: 'VAT in basis points (1800 = 18%). Confirm with your accountant.',
  refundPolicy: 'Which failed messages are refunded (decision D3).',
  confirmThreshold: 'Sends at or above this amount need an extra confirmation.',
  quietHours: 'Promotional messages wait outside these hours (Tanzania time).',
  inboundNumber: 'Short code or long number for STOP replies, or null.',
  reviewFirstCampaigns: 'How many first campaigns of a new account go to review.',
  testCredit: 'Free credit for new accounts (own number only).',
  company: 'Shown on invoices and receipts.',
};

export default async function Settings({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireStaffPage([]);
  const all = await getAllSettings(getCtx());
  return (
    <>
      <PageTitle sub="Values are JSON. Every change is audited.">Platform settings</PageTitle>
      <Notice sp={await searchParams} />
      <div className="grid gap-3 lg:grid-cols-2">
        {(Object.keys(SETTING_DEFAULTS) as (keyof typeof SETTING_DEFAULTS)[]).map((k) => (
          <Card key={k} title={k}>
            {HELP[k] && <p className="mb-2 text-xs text-muted">{HELP[k]}</p>}
            <form action={settingAction} className="space-y-2">
              <input type="hidden" name="key" value={k} />
              <textarea name="value" aria-label={k} rows={Math.min(8, JSON.stringify(all[k], null, 2).split('\n').length + 1)} defaultValue={JSON.stringify(all[k], null, 2)} className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs" />
              <Button kind="ghost">Save</Button>
            </form>
          </Card>
        ))}
      </div>
    </>
  );
}
