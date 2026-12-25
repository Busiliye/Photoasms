import { Queue, type JobsOptions } from 'bullmq';
import { Redis } from 'ioredis';
import type { JobName, JobOptions, JobQueue } from '@photoasms/services';

/** Queue names: one BullMQ queue per kind of work so a slow queue never blocks the others. */
export const QUEUES = {
  campaigns: ['campaign.expand', 'campaigns.scheduled'],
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
export class BullJobQueue implements JobQueue {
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

  async close() {
    await Promise.all([...this.queues.values()].map((q) => q.close()));
  }
}
