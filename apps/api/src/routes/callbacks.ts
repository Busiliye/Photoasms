import type { FastifyInstance, FastifyRequest } from 'fastify';
import { messaging, payments, type Ctx } from '@photoasms/services';
import type { RawCallback } from '@photoasms/providers';

const raw = (req: FastifyRequest): RawCallback => ({ headers: req.headers as RawCallback['headers'], body: req.body ?? {}, query: req.query as Record<string, unknown> });

/**
 * Provider callbacks. The raw payload is stored before processing, and processing is idempotent,
 * so providers can retry safely. We always answer 200 for well-formed requests so providers stop retrying.
 * Restrict these paths by provider IP in Caddy for production (see GO_LIVE.md).
 */
export function callbackRoutes(app: FastifyInstance, ctx: Ctx) {
  const guard = (provider: string, expected: string) => {
    if (provider !== expected) throw Object.assign(new Error('Unknown provider'), { statusCode: 404, code: 'not_found' });
  };
  app.post<{ Params: { provider: string } }>('/callbacks/sms/:provider/dlr', { schema: { hide: true }, config: { rateLimit: { max: 3000, timeWindow: '1 minute' } } }, async (req) => {
    guard(req.params.provider, ctx.sms.code);
    const r = await messaging.handleDeliveryReport(ctx, raw(req));
    return { ok: true, ...r };
  });
  app.post<{ Params: { provider: string } }>('/callbacks/sms/:provider/inbound', { schema: { hide: true }, config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }, async (req) => {
    guard(req.params.provider, ctx.sms.code);
    const r = await messaging.handleInbound(ctx, raw(req));
    return { ok: true, processed: r.length };
  });
  app.post<{ Params: { provider: string } }>('/callbacks/payments/:provider', { schema: { hide: true }, config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }, async (req) => {
    guard(req.params.provider, ctx.payments.code);
    const r = await payments.handlePaymentCallback(ctx, raw(req));
    return { ok: true, ...r };
  });
}
