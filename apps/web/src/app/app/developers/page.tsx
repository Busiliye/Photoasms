import { apiKeys, webhooks } from '@photoasms/services';
import { createKeyAction, revokeKeyAction, webhookAction } from '@/app/app/actions';
import { Badge, Button, Card, Field, Notice, PageTitle, Table, when } from '@/components/ui';
import { getCtx, readFlash, requireCustomer } from '@/lib/server';

export const metadata = { title: 'Developers' };

export default async function Developers({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; hook?: string }> }) {
  const p = await requireCustomer();
  const sp = await searchParams;
  const ctx = getCtx();
  const [keys, hooks, secret] = await Promise.all([apiKeys.listApiKeys(ctx, p), webhooks.listWebhooks(ctx, p), readFlash('pa_secret')]);
  const hookId = sp.hook ?? hooks[0]?.id;
  const deliveries = hookId ? await webhooks.listDeliveries(ctx, p, hookId, 20).catch(() => []) : [];
  const apiUrl = ctx.config.apiUrl;
  return (
    <>
      <PageTitle sub={<>REST API base URL <code className="font-mono">{apiUrl}/v1</code> · <a className="text-navy underline" href={`${apiUrl}/v1/docs`}>API reference</a></>}>Developers</PageTitle>
      <Notice sp={sp} />
      {secret && <p role="status" className="mb-4 break-all rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 font-mono text-sm" data-testid="one-time-secret">{secret}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="API keys">
          <Table head={['Name', 'Key', 'Permissions', 'Last used', '']} rows={keys.map((k) => [k.name, <code key="p">…{k.prefix}</code>, k.scopes.join(', '), when(k.lastUsedAt), k.revokedAt ? <Badge key="r">revoked</Badge> : <form key="f" action={revokeKeyAction}><input type="hidden" name="id" value={k.id} /><button className="text-sm text-bad underline">Revoke</button></form>])} empty="No API keys yet." />
          {p.role === 'owner' && (
            <form action={createKeyAction} className="mt-4 space-y-3 border-t border-line pt-4">
              <Field label="Key name" name="name" required placeholder="Website orders" />
              <fieldset className="text-sm"><legend className="mb-1 font-medium">Permissions</legend>{apiKeys.API_SCOPES.map((s) => <label key={s} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" name="scopes" value={s} defaultChecked={s.startsWith('messages')} /> {s}</label>)}</fieldset>
              <Button>Create key</Button>
            </form>
          )}
        </Card>
        <Card title="Webhooks">
          <p className="mb-2 text-xs text-muted">Each request carries <code>X-Photoasms-Signature: t=…,v1=…</code>: an HMAC-SHA256 of <code>t.body</code> with your signing secret.</p>
          <Table head={['URL', 'Events', '', '']} rows={hooks.map((h) => [
            <a key="u" href={`/app/developers?hook=${h.id}`} className="break-all text-navy underline">{h.url}</a>,
            h.events.join(', '),
            <form key="t" action={webhookAction}><input type="hidden" name="op" value="test" /><input type="hidden" name="id" value={h.id} /><button className="text-sm text-navy underline">Send test</button></form>,
            <form key="d" action={webhookAction}><input type="hidden" name="op" value="delete" /><input type="hidden" name="id" value={h.id} /><button className="text-sm text-bad underline">Delete</button></form>,
          ])} empty="No webhooks yet." />
          {p.role === 'owner' && (
            <form action={webhookAction} className="mt-4 space-y-3 border-t border-line pt-4">
              <input type="hidden" name="op" value="create" />
              <Field label="HTTPS URL" name="url" required type="url" placeholder="https://example.co.tz/hooks/sms" />
              <fieldset className="text-sm"><legend className="mb-1 font-medium">Events</legend>{webhooks.WEBHOOK_EVENTS.filter((e) => e !== 'test').map((e) => <label key={e} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" name="events" value={e} defaultChecked /> {e}</label>)}</fieldset>
              <Button>Add webhook</Button>
            </form>
          )}
        </Card>
      </div>
      {hookId && (
        <Card title="Delivery log" className="mt-4">
          <Table head={['Time', 'Event', 'Status', 'Attempts', 'Response']} rows={deliveries.map((d) => [when(d.createdAt), d.event, <Badge key="s">{d.status}</Badge>, d.attempts, d.lastStatus ?? d.lastError ?? ''])} empty="No deliveries yet." />
        </Card>
      )}
      <Card title="Quick start" className="mt-4">
        <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{`curl -X POST ${apiUrl}/v1/messages \\
  -H "Authorization: Bearer pa_live_xxxxxxxx_..." \\
  -H "Idempotency-Key: order-1001" \\
  -H "Content-Type: application/json" \\
  -d '{"to":"0754123456","body":"Your order 1001 is ready."}'`}</pre>
      </Card>
    </>
  );
}
