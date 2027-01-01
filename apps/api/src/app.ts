import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import formbody from '@fastify/formbody';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { Redis } from 'ioredis';
import { createLogger, loadEnv, reportError, requestIdFrom } from '@photoasms/config';
import { ops, safeEqual, type Ctx, type QueueInspector } from '@photoasms/services';
import { sendError } from './util';
import { v1Routes } from './routes/v1';
import { callbackRoutes } from './routes/callbacks';
import { fileRoutes } from './routes/files';

export interface AppOptions {
  ctx: Ctx;
  redis?: Redis;
  logger?: boolean;
  queueDepth?: () => Promise<Record<string, number>>;
  /** BullMQ inspector for /metrics (queue depth and failed jobs). */
  inspector?: QueueInspector;
  /** Overrides CALLBACK_TOKEN from the environment (tests). */
  callbackToken?: string;
}

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const log = createLogger('api');
  const app = Fastify({
    // Structured JSON logs; each line carries the request ID (reqId) so one request can be traced end to end.
    loggerInstance: opts.logger ? (log as FastifyBaseLogger) : undefined,
    logger: opts.logger ? undefined : false,
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024,
    requestIdHeader: false,
    genReqId: (req) => requestIdFrom(req.headers['x-request-id']),
  });
  app.addHook('onSend', async (req, reply) => {
    reply.header('x-request-id', req.id);
  });
  // Validation is done with zod inside each handler; the JSON Schemas are for the OpenAPI document only.
  app.setValidatorCompiler(() => () => true);
  app.setErrorHandler((e, req, reply) => {
    const status = (e as { statusCode?: number; status?: number }).statusCode ?? (e as { status?: number }).status ?? 500;
    if (status >= 500) void reportError(log, e, { requestId: req.id, method: req.method, route: req.routeOptions?.url });
    return sendError(reply, e);
  });
  app.setNotFoundHandler((_req, reply) => reply.status(404).send({ error: { code: 'not_found', message: 'Route not found' } }));

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, { origin: false });
  await app.register(formbody);
  await app.register(rateLimit, {
    global: false,
    redis: opts.redis,
    nameSpace: 'photoasms-rl:',
    // By client IP. Keying on the Authorization header let anyone escape the limit by sending a different made-up key each time.
    keyGenerator: (req) => req.ip,
    errorResponseBuilder: (_req, ctx) => ({ statusCode: 429, error: { code: 'rate_limited', message: `Too many requests. Retry in ${Math.ceil(ctx.ttl / 1000)}s.` } }),
  });
  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: { title: 'PHOTOASMS SMS API', version: '1.0.0', description: 'Send SMS in Tanzania, check delivery and manage contacts. Authenticate with `Authorization: Bearer <API key>`. Amounts are strings in the wallet currency; `amountMicros` is the exact value (1 unit = 1,000,000 micros).' },
      servers: [{ url: opts.ctx.config.apiUrl }],
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', description: 'API key: pa_live_xxxxxxxx_xxxx. Free test keys (pa_test_...) simulate sending.' } } },
      security: [{ bearer: [] }],
      tags: [{ name: 'Messages' }, { name: 'Verification' }, { name: 'Account' }, { name: 'Contacts' }, { name: 'Groups' }],
    },
  });
  await app.register(swaggerUi, { routePrefix: '/v1/docs', uiConfig: { docExpansion: 'list', deepLinking: true } });

  app.get('/health', { schema: { hide: true } }, async (_req, reply) => {
    try {
      await opts.ctx.db.$queryRaw`SELECT 1`;
      if (opts.redis) await opts.redis.ping();
      return { status: 'ok', service: 'api' };
    } catch (e) {
      void reportError(log, e, { source: 'health' });
      return reply.status(503).send({ status: 'error' }); // details go to the log, not to the public
    }
  });

  // Prometheus metrics. Open outside production; in production it needs METRICS_TOKEN as a Bearer token.
  app.get('/metrics', { schema: { hide: true } }, async (req, reply) => {
    const env = loadEnv();
    const token = env.METRICS_TOKEN;
    const given = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : undefined;
    if (token ? !given || !safeEqual(given, token) : env.NODE_ENV === 'production') return reply.status(404).send({ error: { code: 'not_found', message: 'Route not found' } });
    const snap = await ops.healthSnapshot(opts.ctx, opts.inspector);
    return reply.type('text/plain; version=0.0.4').send(ops.metricsText(snap));
  });

  await app.register((i, _o, done) => {
    v1Routes(i, opts.ctx);
    done();
  });
  await app.register((i, _o, done) => {
    callbackRoutes(i, opts.ctx, opts.callbackToken ?? loadEnv().CALLBACK_TOKEN);
    done();
  });
  await app.register((i, _o, done) => {
    fileRoutes(i, opts.ctx);
    done();
  });
  return app;
}
