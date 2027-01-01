import { lt } from '@/lib/lt';
import { apiKeys, webhooks } from '@photoasms/services';
import { createKeyAction, revokeKeyAction, webhookAction } from '@/app/app/actions';
import { Badge, Button, Card, Field, Notice, PageTitle, Table, when } from '@/components/ui';
import { getCtx, readFlash, requireCustomer } from '@/lib/server';

export const metadata = { title: 'Developers' };

export default async function Developers({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; hook?: string }> }) {
  const L = await lt();
  const p = await requireCustomer();
  const sp = await searchParams;
  const ctx = getCtx();
  const [keys, hooks, secret] = await Promise.all([apiKeys.listApiKeys(ctx, p), webhooks.listWebhooks(ctx, p), readFlash('pa_secret')]);
  const hookId = sp.hook ?? hooks[0]?.id;
  const deliveries = hookId ? await webhooks.listDeliveries(ctx, p, hookId, 20).catch(() => []) : [];
  const apiUrl = ctx.config.apiUrl;
  return (
    <>
      <PageTitle sub={<>{L('REST API base URL', 'Anwani ya msingi ya REST API')} <code className="font-mono">{apiUrl}/v1</code> · <a className="text-navy underline" href={`${apiUrl}/v1/docs`}>{L('API reference', 'Maelekezo ya API')}</a></>}>{L('Developers', 'Wasanidi')}</PageTitle>
      <Notice sp={sp} />
      {secret && <p role="status" className="mb-4 break-all rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 font-mono text-sm" data-testid="one-time-secret">{secret}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={L('API keys', 'Funguo za API')}>
          <Table head={[L('Name', 'Jina'), L('Key', 'Ufunguo'), L('Permissions', 'Ruhusa'), L('Last used', 'Ilitumika mwisho'), '']} rows={keys.map((k) => [<span key="n">{k.name} {k.testMode && <Badge>test</Badge>}</span>, <code key="p">…{k.prefix}</code>, k.scopes.join(', '), when(k.lastUsedAt), k.revokedAt ? <Badge key="r">revoked</Badge> : <form key="f" action={revokeKeyAction}><input type="hidden" name="id" value={k.id} /><button className="text-sm text-bad underline">{L('Revoke', 'Batilisha')}</button></form>])} empty={L('No API keys yet.', 'Bado hakuna funguo za API.')} />
          {p.role === 'owner' && (
            <form action={createKeyAction} className="mt-4 space-y-3 border-t border-line pt-4">
              <Field label={L('Key name', 'Jina la ufunguo')} name="name" required placeholder={L('Website orders', 'Oda za tovuti')} />
              <fieldset className="space-y-1 text-sm">
                <legend className="mb-1 font-medium">{L('Key type', 'Aina ya ufunguo')}</legend>
                <label className="flex gap-2"><input type="radio" name="mode" value="test" /> <span>{L('Test: free, nothing is sent to phones', 'Majaribio: bure, hakuna kinachotumwa kwa simu')}</span></label>
                <label className="flex gap-2"><input type="radio" name="mode" value="live" defaultChecked /> <span>{L('Live: sends real SMS and uses your balance', 'Halisi: inatuma SMS halisi na kutumia salio lako')}</span></label>
              </fieldset>
              <fieldset className="text-sm"><legend className="mb-1 font-medium">{L('Permissions (live keys)', 'Ruhusa (funguo halisi)')}</legend>{apiKeys.API_SCOPES.map((s) => <label key={s} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" name="scopes" value={s} defaultChecked={s.startsWith('messages')} /> {s}</label>)}</fieldset>
              <Button>{L('Create key', 'Unda ufunguo')}</Button>
            </form>
          )}
        </Card>
        <Card title={L('Webhooks', 'Webhooks')}>
          <p className="mb-2 text-xs text-muted">{L('Each request carries', 'Kila ombi lina')} <code>X-Photoasms-Signature: t=…,v1=…</code>: {L('an HMAC-SHA256 of', 'HMAC-SHA256 ya')} <code>t.body</code> {L('with your signing secret.', 'kwa siri yako ya kusaini.')}</p>
          <Table head={['URL', L('Events', 'Matukio'), '', '']} rows={hooks.map((h) => [
            <a key="u" href={`/app/developers?hook=${h.id}`} className="break-all text-navy underline">{h.url}</a>,
            h.events.join(', '),
            <form key="t" action={webhookAction}><input type="hidden" name="op" value="test" /><input type="hidden" name="id" value={h.id} /><button className="text-sm text-navy underline">{L('Send test', 'Tuma jaribio')}</button></form>,
            <form key="d" action={webhookAction}><input type="hidden" name="op" value="delete" /><input type="hidden" name="id" value={h.id} /><button className="text-sm text-bad underline">{L('Delete', 'Futa')}</button></form>,
          ])} empty={L('No webhooks yet.', 'Bado hakuna webhooks.')} />
          {p.role === 'owner' && (
            <form action={webhookAction} className="mt-4 space-y-3 border-t border-line pt-4">
              <input type="hidden" name="op" value="create" />
              <Field label={L('HTTPS URL', 'Anwani ya HTTPS')} name="url" required type="url" placeholder="https://example.co.tz/hooks/sms" />
              <fieldset className="text-sm"><legend className="mb-1 font-medium">{L('Events', 'Matukio')}</legend>{webhooks.WEBHOOK_EVENTS.filter((e) => e !== 'test').map((e) => <label key={e} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" name="events" value={e} defaultChecked /> {e}</label>)}</fieldset>
              <Button>{L('Add webhook', 'Ongeza webhook')}</Button>
            </form>
          )}
        </Card>
      </div>
      {hookId && (
        <Card title={L('Delivery log', 'Kumbukumbu za ufikishaji')} className="mt-4">
          <Table head={[L('Time', 'Muda'), L('Event', 'Tukio'), L('Status', 'Hali'), L('Attempts', 'Majaribio'), L('Response', 'Jibu')]} rows={deliveries.map((d) => [when(d.createdAt), d.event, <Badge key="s">{d.status}</Badge>, d.attempts, d.lastStatus ?? d.lastError ?? ''])} empty={L('No deliveries yet.', 'Bado hakuna utumaji.')} />
        </Card>
      )}
      <Card title={L('Quick start', 'Kuanza haraka')} className="mt-4">
        <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{`curl -X POST ${apiUrl}/v1/messages \\
  -H "Authorization: Bearer pa_live_xxxxxxxx_..." \\
  -H "Idempotency-Key: order-1001" \\
  -H "Content-Type: application/json" \\
  -d '{"to":"0754123456","body":"Your order 1001 is ready."}'`}</pre>
      </Card>
      <Card title={L('Verify phone numbers (OTP)', 'Thibitisha namba za simu (OTP)')} className="mt-4">
        <p className="mb-2 text-sm text-muted">{L('We create the code, send it and check it. You pay only for the SMS. With a test key the answer includes test_code, so you can try the whole flow for free.', 'Tunatengeneza msimbo, tunautuma na kuukagua. Unalipia SMS tu. Ukitumia ufunguo wa majaribio, jibu lina test_code, hivyo unaweza kujaribu hatua zote bure.')}</p>
        <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{`# 1. ${L('Send a code', 'Tuma msimbo')}
curl -X POST ${apiUrl}/v1/otp \\
  -H "Authorization: Bearer pa_test_xxxxxxxx_..." \\
  -H "Content-Type: application/json" \\
  -d '{"to":"0754123456","locale":"sw"}'

# 2. ${L('Check what the user typed', 'Kagua alichoandika mtumiaji')}
curl -X POST ${apiUrl}/v1/otp/verify \\
  -H "Authorization: Bearer pa_test_xxxxxxxx_..." \\
  -H "Content-Type: application/json" \\
  -d '{"id":"otp_...","code":"123456"}'`}</pre>
      </Card>
    </>
  );
}
