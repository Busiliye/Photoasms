import { lt } from '@/lib/lt';
import { getAllSettings, SETTING_DEFAULTS } from '@photoasms/services';
import { settingAction } from '@/app/admin/actions';
import { Button, Card, Notice, PageTitle } from '@/components/ui';
import { getCtx, requireStaffPage } from '@/lib/server';

const HELP = (L: (en: string, sw: string) => string): Partial<Record<keyof typeof SETTING_DEFAULTS, string>> => ({
  vatRateBp: L('VAT in basis points (1800 = 18%). Confirm with your accountant.', 'VAT kwa basis points (1800 = 18%). Thibitisha na mhasibu wako.'),
  refundPolicy: L('Which failed messages are refunded (decision D3).', 'Jumbe zipi zilizoshindwa zinarejeshewa pesa (uamuzi D3).'),
  confirmThreshold: L('Sends at or above this amount need an extra confirmation.', 'Utumaji wa kiasi hiki au zaidi unahitaji uthibitisho wa ziada.'),
  quietHours: L('Promotional messages wait outside these hours (Tanzania time).', 'Jumbe za matangazo husubiri nje ya saa hizi (saa za Tanzania).'),
  inboundNumber: L('Short code or long number for STOP replies, or null.', 'Namba fupi au ndefu ya majibu ya STOP, au null.'),
  reviewFirstCampaigns: L('How many first campaigns of a new account go to review.', 'Ni kampeni ngapi za kwanza za akaunti mpya zinakaguliwa.'),
  testCredit: L('Free credit for new accounts (own number only).', 'Salio la bure kwa akaunti mpya (kwa namba yako tu).'),
  company: L('Shown on invoices and receipts.', 'Huonyeshwa kwenye ankara na risiti.'),
});

export default async function Settings({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireStaffPage([]);
  const L = await lt();
  const all = await getAllSettings(getCtx());
  const help = HELP(L);
  return (
    <>
      <PageTitle sub={L('Values are JSON. Every change is audited.', 'Thamani ni JSON. Kila badiliko linarekodiwa.')}>{L('Platform settings', 'Mipangilio ya jukwaa')}</PageTitle>
      <Notice sp={await searchParams} />
      <div className="grid gap-3 lg:grid-cols-2">
        {(Object.keys(SETTING_DEFAULTS) as (keyof typeof SETTING_DEFAULTS)[]).map((k) => (
          <Card key={k} title={k}>
            {help[k] && <p className="mb-2 text-xs text-muted">{help[k]}</p>}
            <form action={settingAction} className="space-y-2">
              <input type="hidden" name="key" value={k} />
              <textarea name="value" aria-label={k} rows={Math.min(8, JSON.stringify(all[k], null, 2).split('\n').length + 1)} defaultValue={JSON.stringify(all[k], null, 2)} className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs" />
              <Button kind="ghost">{L('Save', 'Hifadhi')}</Button>
            </form>
          </Card>
        ))}
      </div>
    </>
  );
}
