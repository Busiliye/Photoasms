import { Queue, type JobsOptions } from 'bullmq';
import { Redis } from 'ioredis';
import type { FailedJob, JobName, JobOptions, JobQueue, QueueInspector, QueueStats } from '@photoasms/services';

/** Queue names: one BullMQ queue per kind of work so a slow queue never blocks the others. */
export const QUEUES = {
  campaigns: ['campaign.expand', 'campaigns.scheduled', 'automations.run'],
  send: ['message.send'],
  dlr: ['dlr.process', 'messages.expire'],
  webhooks: ['webhook.deliver'],
  payments: ['payments.reconcile'],
  maintenance: ['alerts.check', 'reports.monthlyInvoices', 'contacts.import', 'retention.apply'],
} as const satisfies Record<string, readonly JobName[]>;

export type QueueName = keyof typeof QUEUES;

export function queueFor(job: JobName): QueueName {
  for (const [q, jobs] of Object.entries(QUEUES)) if ((jobs as readonly string[]).includes(job)) return q as QueueName;
  return 'maintenance';
}

export function redisConnection(url: string) {
  return new Redis(url, { maxRetriesPerRequest: null, enableReadyCheck: true });
}

export const PREFIX = 'photoasms';

/** Producer used by the API, web app and worker. */
export class BullJobQueue implements JobQueue, QueueInspector {
  private readonly queues = new Map<QueueName, Queue>();
  constructor(private readonly connection: Redis) {}

  get(name: QueueName): Queue {
    let q = this.queues.get(name);
    if (!q) {
      q = new Queue(name, { connection: this.connection, prefix: PREFIX });
      this.queues.set(name, q);
    }
    return q;
  }

  async enqueue(name: JobName, data: Record<string, unknown>, opts: JobOptions = {}) {
    const o: JobsOptions = {
      delay: opts.delayMs && opts.delayMs > 0 ? opts.delayMs : undefined,
      jobId: opts.jobId?.replace(/:/g, '_'),
      attempts: opts.attempts ?? 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: { age: 24 * 3600, count: 10_000 },
      removeOnFail: { age: 7 * 24 * 3600 },
    };
    await this.get(queueFor(name)).add(name, data, o);
  }

  /** Waiting + delayed + active counts per queue (admin dashboard). */
  async depth(): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const name of Object.keys(QUEUES) as QueueName[]) {
      const c = await this.get(name).getJobCounts('waiting', 'delayed', 'active', 'failed');
      out[name] = (c.waiting ?? 0) + (c.delayed ?? 0) + (c.active ?? 0);
      out[`${name}_failed`] = c.failed ?? 0;
    }
    return out;
  }

  async stats(): Promise<QueueStats[]> {
    return Promise.all((Object.keys(QUEUES) as QueueName[]).map(async (name) => {
      const c = await this.get(name).getJobCounts('waiting', 'delayed', 'active', 'failed');
      return { name, waiting: c.waiting ?? 0, delayed: c.delayed ?? 0, active: c.active ?? 0, failed: c.failed ?? 0 };
    }));
  }

  /** Most recent failed jobs across all queues (newest first). Job data is not returned: it can hold phone numbers. */
  async failed(limit = 20): Promise<FailedJob[]> {
    const all = await Promise.all((Object.keys(QUEUES) as QueueName[]).map(async (name) => (await this.get(name).getFailed(0, limit - 1)).map((j) => ({ queue: name, name: j.name, id: j.id, failedReason: j.failedReason?.slice(0, 300), attemptsMade: j.attemptsMade, at: j.finishedOn ?? j.timestamp }))));
    return all.flat().sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, limit);
  }

  async close() {
    await Promise.all([...this.queues.values()].map((q) => q.close()));
  }
}
