import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import formbody from '@fastify/formbody';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { Redis } from 'ioredis';
import type { Ctx } from '@photoasms/services';
import { sendError } from './util';
import { v1Routes } from './routes/v1';
import { callbackRoutes } from './routes/callbacks';
import { fileRoutes } from './routes/files';

export interface AppOptions {
  ctx: Ctx;
  redis?: Redis;
  logger?: boolean;
  queueDepth?: () => Promise<Record<string, number>>;
}

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ? { level: process.env.LOG_LEVEL ?? 'info', redact: ['req.headers.authorization', 'req.headers.cookie'] } : false,
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024,
    genReqId: () => crypto.randomUUID(),
  });
  // Validation is done with zod inside each handler; the JSON Schemas are for the OpenAPI document only.
  app.setValidatorCompiler(() => () => true);
  app.setErrorHandler((e, _req, reply) => sendError(reply, e));
  app.setNotFoundHandler((_req, reply) => reply.status(404).send({ error: { code: 'not_found', message: 'Route not found' } }));

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, { origin: false });
  await app.register(formbody);
  await app.register(rateLimit, {
    global: false,
    redis: opts.redis,
    nameSpace: 'photoasms-rl:',
    keyGenerator: (req) => (req.headers.authorization?.slice(7, 30) ?? req.ip),
    errorResponseBuilder: (_req, ctx) => ({ statusCode: 429, error: { code: 'rate_limited', message: `Too many requests. Retry in ${Math.ceil(ctx.ttl / 1000)}s.` } }),
  });
  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: { title: 'PHOTOASMS SMS API', version: '1.0.0', description: 'Send SMS in Tanzania, check delivery and manage contacts. Authenticate with `Authorization: Bearer <API key>`. Amounts are strings in the wallet currency; `amountMicros` is the exact value (1 unit = 1,000,000 micros).' },
      servers: [{ url: opts.ctx.config.apiUrl }],
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', description: 'API key: pa_live_xxxxxxxx_xxxx' } } },
      security: [{ bearer: [] }],
      tags: [{ name: 'Messages' }, { name: 'Account' }, { name: 'Contacts' }, { name: 'Groups' }],
    },
  });
  await app.register(swaggerUi, { routePrefix: '/v1/docs', uiConfig: { docExpansion: 'list', deepLinking: true } });

  app.get('/health', { schema: { hide: true } }, async (_req, reply) => {
    try {
      await opts.ctx.db.$queryRaw`SELECT 1`;
      if (opts.redis) await opts.redis.ping();
      return { status: 'ok', service: 'api' };
    } catch (e) {
      return reply.status(503).send({ status: 'error', error: (e as Error).message });
    }
  });

  await app.register((i, _o, done) => {
    v1Routes(i, opts.ctx);
    done();
  });
  await app.register((i, _o, done) => {
    callbackRoutes(i, opts.ctx);
    done();
  });
  await app.register((i, _o, done) => {
    fileRoutes(i, opts.ctx);
    done();
  });
  return app;
}
