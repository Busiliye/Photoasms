import { Worker, type Job } from 'bullmq';
import { createLogger, loadEnv, reportError } from '@photoasms/config';
import { prisma } from '@photoasms/db';
import { BullJobQueue, PREFIX, QUEUES, redisConnection, type QueueName } from '@photoasms/queue';
import { createContext, messaging, ops, runJob, type Ctx, type JobName } from '@photoasms/services';
import { createServer } from 'node:http';

const env = loadEnv();
const log = createLogger('worker');
const connection = redisConnection(env.REDIS_URL);
const queue = new BullJobQueue(connection);
// The mock SMS provider "calls back" with delivery reports; in the worker we hand them straight to the DLR handler.
const ctx: Ctx = createContext({ env, queue, hooks: { onDlr: async (raw) => void (await messaging.handleDeliveryReport(ctx, raw).catch((e) => reportError(log, e, { source: 'mock DLR' }))) } });

const CONCURRENCY: Record<QueueName, number> = { campaigns: 2, send: 8, dlr: 4, webhooks: 8, payments: 1, maintenance: 2 };

const workers = (Object.keys(QUEUES) as QueueName[]).map(
  (name) =>
    new Worker(
      name,
      async (job: Job) => {
        const started = Date.now();
        const result = await runJob(ctx, job.name as JobName, job.data as Record<string, unknown>);
        const ms = Date.now() - started;
        log[ms > 5000 ? 'warn' : 'debug']({ job: job.name, jobId: job.id, queue: name, ms }, 'job done');
        // BullMQ stores results as JSON: convert BigInt amounts to strings.
        return result === undefined ? null : JSON.parse(JSON.stringify(result, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
      },
      { connection: redisConnection(env.REDIS_URL), prefix: PREFIX, concurrency: CONCURRENCY[name], ...(name === 'send' ? { limiter: { max: 20, duration: 1000 } } : {}) },
    ),
);
for (const w of workers) {
  w.on('failed', (job, err) => {
    const final = !job || job.attemptsMade >= (job.opts.attempts ?? 1);
    if (final) void reportError(log, err, { job: job?.name, jobId: job?.id, attempts: job?.attemptsMade });
    else log.warn({ job: job?.name, jobId: job.id, attempts: job.attemptsMade, err: err.message }, 'job failed, will retry');
  });
}
process.on('unhandledRejection', (e) => void reportError(log, e, { source: 'unhandledRejection' }));

/** Repeating jobs (times in EAT, stored as UTC cron). */
async function schedule() {
  const rep = [
    { q: 'campaigns' as const, name: 'campaigns.scheduled', every: 30_000 },
    { q: 'campaigns' as const, name: 'automations.run', every: 60_000 },
    { q: 'payments' as const, name: 'payments.reconcile', every: 5 * 60_000 },
    { q: 'dlr' as const, name: 'messages.expire', every: 15 * 60_000 },
    { q: 'maintenance' as const, name: 'alerts.check', every: 30 * 60_000 },
  ];
  for (const r of rep) await queue.get(r.q).upsertJobScheduler(r.name, { every: r.every }, { name: r.name, data: {} });
  // 1st of each month at 01:00 EAT = 22:00 UTC on the last day; run daily at 22:05 UTC and let the job be idempotent.
  await queue.get('maintenance').upsertJobScheduler('reports.monthlyInvoices', { pattern: '5 22 * * *' }, { name: 'reports.monthlyInvoices', data: {} });
  await queue.get('maintenance').upsertJobScheduler('retention.apply', { pattern: '30 23 * * *' }, { name: 'retention.apply', data: {} });
}

// Health endpoint for Docker / Caddy checks.
const health = createServer(async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    await connection.ping();
    if (req.url === '/details') {
      // Local-only detail (the port is not published by Docker Compose): queue counts and recent failures.
      const snap = await ops.healthSnapshot(ctx, queue);
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ status: 'ok', service: 'worker', queues: snap.queues.stats, failedJobs: snap.failedJobs.length }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ status: 'ok', service: 'worker' }));
  } catch (e) {
    res.writeHead(503, { 'Content-Type': 'application/json' }).end(JSON.stringify({ status: 'error', error: (e as Error).message }));
  }
});

await schedule();
health.listen(Number(process.env.WORKER_HEALTH_PORT ?? 4100), () => log.info({ port: Number(process.env.WORKER_HEALTH_PORT ?? 4100) }, 'worker running'));

async function shutdown() {
  log.info('worker shutting down');
  await Promise.all(workers.map((w) => w.close()));
  await queue.close();
  await prisma.$disconnect();
  health.close();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
