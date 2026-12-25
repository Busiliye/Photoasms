import type { Ctx } from './context';
import { walletDrift } from './ledger';

export interface QueueStats {
  name: string;
  waiting: number;
  delayed: number;
  active: number;
  failed: number;
}

export interface FailedJob {
  queue: string;
  name: string;
  id?: string;
  failedReason?: string;
  attemptsMade: number;
  at?: number;
}

/** What the admin health page and /metrics need from the job queue (BullMQ in production). */
export interface QueueInspector {
  stats(): Promise<QueueStats[]>;
  failed(limit: number): Promise<FailedJob[]>;
}

export interface HealthSnapshot {
  at: string;
  database: { ok: boolean; latencyMs: number; error?: string };
  queues: { ok: boolean; stats: QueueStats[]; error?: string };
  failedJobs: FailedJob[];
  providers: { code: string; name: string; active: boolean; healthy: boolean; lastCheckedAt: string | null; balance: string | null }[];
  messages: { last24h: Record<string, number>; stuckQueued: number };
  ledger: { walletsWithDrift: number };
  payments: { pendingOver30min: number };
}

/** One read-only snapshot of platform health: database, queues, failed jobs, providers, stuck messages, ledger drift. */
export async function healthSnapshot(ctx: Ctx, inspector?: QueueInspector): Promise<HealthSnapshot> {
  const t0 = Date.now();
  let database: HealthSnapshot['database'];
  try {
    await ctx.db.$queryRaw`SELECT 1`;
    database = { ok: true, latencyMs: Date.now() - t0 };
  } catch (e) {
    database = { ok: false, latencyMs: Date.now() - t0, error: (e as Error).message };
  }
  let queues: HealthSnapshot['queues'] = { ok: false, stats: [], error: 'queue not inspected' };
  let failedJobs: FailedJob[] = [];
  if (inspector) {
    try {
      queues = { ok: true, stats: await inspector.stats() };
      failedJobs = await inspector.failed(20);
    } catch (e) {
      queues = { ok: false, stats: [], error: (e as Error).message };
    }
  }
  if (!database.ok) return { at: new Date().toISOString(), database, queues, failedJobs, providers: [], messages: { last24h: {}, stuckQueued: 0 }, ledger: { walletsWithDrift: 0 }, payments: { pendingOver30min: 0 } };
  const since = new Date(Date.now() - 86400_000);
  const [providers, byStatus, stuckQueued, drift, pendingPayments] = await Promise.all([
    ctx.db.provider.findMany({ orderBy: { code: 'asc' } }),
    ctx.db.message.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    ctx.db.message.count({ where: { status: 'queued', createdAt: { lt: new Date(Date.now() - 15 * 60_000) }, campaign: { is: { status: 'sending' } } } }),
    walletDrift(ctx.db),
    ctx.db.payment.count({ where: { status: 'pending', createdAt: { lt: new Date(Date.now() - 30 * 60_000) } } }),
  ]);
  return {
    at: new Date().toISOString(),
    database,
    queues,
    failedJobs,
    providers: providers.map((p) => ({ code: p.code, name: p.name, active: p.active, healthy: p.healthy, lastCheckedAt: p.lastCheckedAt?.toISOString() ?? null, balance: p.lastBalanceMicros !== null && p.lastBalanceMicros !== undefined ? `${p.lastBalanceCurrency ?? ''} ${(Number(p.lastBalanceMicros) / 1e6).toFixed(2)}`.trim() : null })),
    messages: { last24h: Object.fromEntries(byStatus.map((b) => [b.status, b._count._all])), stuckQueued },
    ledger: { walletsWithDrift: drift.length },
    payments: { pendingOver30min: pendingPayments },
  };
}

/** Prometheus text format for the snapshot (scrape GET /metrics on the API with the METRICS_TOKEN). */
export function metricsText(s: HealthSnapshot): string {
  const lines: string[] = [];
  const g = (name: string, help: string, rows: [Record<string, string>, number][]) => {
    lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} gauge`);
    for (const [labels, v] of rows) {
      const l = Object.entries(labels).map(([k, x]) => `${k}="${x.replace(/["\\\n]/g, '_')}"`).join(',');
      lines.push(`${name}${l ? `{${l}}` : ''} ${Number.isFinite(v) ? v : 0}`);
    }
  };
  g('photoasms_database_up', 'Database reachable (1 = yes)', [[{}, s.database.ok ? 1 : 0]]);
  g('photoasms_database_latency_ms', 'Time for SELECT 1', [[{}, s.database.latencyMs]]);
  g('photoasms_queue_up', 'Job queue (Redis) reachable', [[{}, s.queues.ok ? 1 : 0]]);
  g('photoasms_queue_jobs', 'Jobs per queue and state', s.queues.stats.flatMap((q) => (['waiting', 'delayed', 'active', 'failed'] as const).map((st) => [{ queue: q.name, state: st }, q[st]] as [Record<string, string>, number])));
  g('photoasms_provider_healthy', 'Last provider check succeeded', s.providers.map((p) => [{ provider: p.code, active: String(p.active) }, p.healthy ? 1 : 0]));
  g('photoasms_messages_24h', 'Messages created in the last 24 hours by status', Object.entries(s.messages.last24h).map(([st, n]) => [{ status: st }, n]));
  g('photoasms_messages_stuck_queued', 'Messages queued more than 15 minutes in a sending campaign', [[{}, s.messages.stuckQueued]]);
  g('photoasms_ledger_wallets_with_drift', 'Wallets whose running balance differs from their ledger entries (must be 0)', [[{}, s.ledger.walletsWithDrift]]);
  g('photoasms_payments_pending_over_30min', 'Mobile money payments pending for more than 30 minutes', [[{}, s.payments.pendingOver30min]]);
  return `${lines.join('\n')}\n`;
}
