import type { PrismaClient } from '@photoasms/db';
import type { EmailProvider, PaymentProvider, SmsProvider, StorageProvider } from '@photoasms/providers';

export type JobName =
  | 'campaign.expand'
  | 'message.send'
  | 'dlr.process'
  | 'webhook.deliver'
  | 'payments.reconcile'
  | 'messages.expire'
  | 'campaigns.scheduled'
  | 'automations.run'
  | 'alerts.check'
  | 'reports.monthlyInvoices'
  | 'contacts.import'
  | 'retention.apply';

export interface JobOptions {
  delayMs?: number;
  jobId?: string;
  attempts?: number;
}

/** Queue abstraction: BullMQ in production, an in-memory queue in tests. */
export interface JobQueue {
  enqueue(name: JobName, data: Record<string, unknown>, opts?: JobOptions): Promise<void>;
}

export interface ServiceConfig {
  appUrl: string;
  apiUrl: string;
  encryptionKey: string;
  sessionSecret: string;
  nodeEnv: string;
  /** Show one-time codes on screen (development, or a test server whose SMS and email go nowhere). */
  showTestCodes?: boolean;
}

/** Everything a service needs. Built once per process (api, worker, web). */
export interface Ctx {
  db: PrismaClient;
  sms: SmsProvider;
  payments: PaymentProvider;
  email: EmailProvider;
  storage: StorageProvider;
  queue: JobQueue;
  config: ServiceConfig;
  now?: () => Date;
}

export const now = (ctx: Ctx) => (ctx.now ? ctx.now() : new Date());
