import { createLogger, loadEnv, reportError } from '@photoasms/config';
import { BullJobQueue, redisConnection } from '@photoasms/queue';
import { createContext, payments, type Ctx } from '@photoasms/services';
import { buildApp } from './app';

const env = loadEnv();
const redis = redisConnection(env.REDIS_URL);
const queue = new BullJobQueue(redis);
const log = createLogger('api');
const ctx: Ctx = createContext({ env, queue, hooks: { onPayment: async (raw) => void (await payments.handlePaymentCallback(ctx, raw).catch((e) => reportError(log, e, { source: 'mock payment callback' }))) } });
const app = await buildApp({ ctx, redis, logger: true, queueDepth: () => queue.depth(), inspector: queue });
process.on('unhandledRejection', (e) => void reportError(log, e, { source: 'unhandledRejection' }));
const port = Number(process.env.API_PORT ?? 4000);
await app.listen({ port, host: '0.0.0.0' });

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, async () => {
    await app.close();
    await queue.close();
    redis.disconnect();
    process.exit(0);
  });
}
