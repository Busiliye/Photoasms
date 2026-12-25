import { loadEnv } from '@photoasms/config';
import { BullJobQueue, redisConnection } from '@photoasms/queue';
import { createContext, payments, type Ctx } from '@photoasms/services';
import { buildApp } from './app';

const env = loadEnv();
const redis = redisConnection(env.REDIS_URL);
const queue = new BullJobQueue(redis);
let ctx: Ctx;
ctx = createContext({ env, queue, hooks: { onPayment: async (raw) => void (await payments.handlePaymentCallback(ctx, raw).catch((e) => console.error('[payment]', e))) } });
const app = await buildApp({ ctx, redis, logger: true, queueDepth: () => queue.depth() });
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
