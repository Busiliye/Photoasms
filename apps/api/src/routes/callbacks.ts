import type { FastifyInstance, FastifyRequest } from 'fastify';
import { messaging, payments, safeEqual, type Ctx } from '@photoasms/services';
import type { RawCallback } from '@photoasms/providers';

/** The callback token is checked and then removed, so it is never stored with the raw payload. */
const raw = (req: FastifyRequest): RawCallback => {
  const { token: _t, ...query } = (req.query ?? {}) as Record<string, unknown>;
  return { headers: req.headers as RawCallback['headers'], body: req.body ?? {}, query };
};

/**
 * Provider callbacks. The raw payload is stored before processing, and processing is idempotent,
 * so providers can retry safely. We always answer 200 for well-formed requests so providers stop retrying.
 * Two protections against forged callbacks (a forged "payment succeeded" or "message failed" would move money):
 *  1. CALLBACK_TOKEN: when set, every callback URL must carry ?token=<CALLBACK_TOKEN> (set the full URL in each
 *     provider's dashboard). Production refuses to start with real providers and no token.
 *  2. Restrict these paths by provider IP in Caddy (see GO_LIVE.md).
 */
export function callbackRoutes(app: FastifyInstance, ctx: Ctx, callbackToken?: string) {
  const guard = (req: FastifyRequest, provider: string, expected: string) => {
    if (provider !== expected) throw Object.assign(new Error('Unknown provider'), { statusCode: 404, code: 'not_found' });
    if (callbackToken) {
      const given = (req.query as Record<string, unknown> | undefined)?.token;
      if (typeof given !== 'string' || !safeEqual(given, callbackToken)) throw Object.assign(new Error('Unknown provider'), { statusCode: 404, code: 'not_found' });
    }
  };
  app.post<{ Params: { provider: string } }>('/callbacks/sms/:provider/dlr', { schema: { hide: true }, config: { rateLimit: { max: 3000, timeWindow: '1 minute' } } }, async (req) => {
    guard(req, req.params.provider, ctx.sms.code);
    const r = await messaging.handleDeliveryReport(ctx, raw(req));
    return { ok: true, ...r };
  });
  app.post<{ Params: { provider: string } }>('/callbacks/sms/:provider/inbound', { schema: { hide: true }, config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }, async (req) => {
    guard(req, req.params.provider, ctx.sms.code);
    const r = await messaging.handleInbound(ctx, raw(req));
    return { ok: true, processed: r.length };
  });
  app.post<{ Params: { provider: string } }>('/callbacks/payments/:provider', { schema: { hide: true }, config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }, async (req) => {
    guard(req, req.params.provider, ctx.payments.code);
    const r = await payments.handlePaymentCallback(ctx, raw(req));
    return { ok: true, ...r };
  });
}
