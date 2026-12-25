import path from 'node:path';
import { loadEnv, type Env } from '@photoasms/config';
import { prisma, type PrismaClient } from '@photoasms/db';
import { AfricasTalkingProvider, AzamPayProvider, LocalStorageProvider, LogEmailProvider, MockPayment, MockProvider, S3StorageProvider, SmtpEmailProvider, type EmailProvider, type PaymentProvider, type SmsProvider, type StorageProvider } from '@photoasms/providers';
import type { Ctx, JobName, JobOptions, JobQueue } from './context';

/** Builds providers from environment variables: mocks by default, real adapters only when configured. */
export function providersFromEnv(env: Env, hooks: { onDlr?: SmsProviderHook; onPayment?: SmsProviderHook } = {}) {
  let sms: SmsProvider;
  if (env.SMS_PROVIDER === 'africastalking') {
    if (!env.AT_USERNAME || !env.AT_API_KEY) throw new Error('Set AT_USERNAME and AT_API_KEY to use Africa\'s Talking');
    sms = new AfricasTalkingProvider({ username: env.AT_USERNAME, apiKey: env.AT_API_KEY, sandbox: env.AT_SANDBOX });
  } else sms = new MockProvider({ dlrSink: hooks.onDlr, dlrDelayMs: 1500 });
  let payments: PaymentProvider;
  if (env.PAYMENT_PROVIDER === 'azampay') {
    if (!env.AZAMPAY_APP_NAME || !env.AZAMPAY_CLIENT_ID || !env.AZAMPAY_CLIENT_SECRET || !env.AZAMPAY_API_KEY) throw new Error('Set the AZAMPAY_* variables to use AzamPay');
    payments = new AzamPayProvider({ appName: env.AZAMPAY_APP_NAME, clientId: env.AZAMPAY_CLIENT_ID, clientSecret: env.AZAMPAY_CLIENT_SECRET, apiKey: env.AZAMPAY_API_KEY, sandbox: env.AZAMPAY_SANDBOX });
  } else payments = new MockPayment({ callbackSink: hooks.onPayment, delayMs: 2000 });
  const email: EmailProvider = env.EMAIL_PROVIDER === 'smtp' && env.SMTP_URL ? new SmtpEmailProvider(env.SMTP_URL, env.EMAIL_FROM) : new LogEmailProvider();
  let storage: StorageProvider;
  if (env.STORAGE_DRIVER === 's3') {
    if (!env.S3_BUCKET || !env.S3_ACCESS_KEY || !env.S3_SECRET_KEY) throw new Error('Set S3_BUCKET, S3_ACCESS_KEY and S3_SECRET_KEY');
    storage = new S3StorageProvider({ endpoint: env.S3_ENDPOINT, bucket: env.S3_BUCKET, accessKey: env.S3_ACCESS_KEY, secretKey: env.S3_SECRET_KEY });
  } else storage = new LocalStorageProvider(path.resolve(env.STORAGE_LOCAL_DIR), env.SESSION_SECRET, env.API_URL);
  return { sms, payments, email, storage };
}

type SmsProviderHook = (raw: import('@photoasms/providers').RawCallback) => Promise<void> | void;

export function createContext(opts: { env?: Env; db?: PrismaClient; queue: JobQueue; hooks?: { onDlr?: SmsProviderHook; onPayment?: SmsProviderHook } }): Ctx {
  const env = opts.env ?? loadEnv();
  return {
    db: opts.db ?? prisma,
    ...providersFromEnv(env, opts.hooks),
    queue: opts.queue,
    config: { appUrl: env.APP_URL, apiUrl: env.API_URL, encryptionKey: env.ENCRYPTION_KEY, sessionSecret: env.SESSION_SECRET, nodeEnv: env.NODE_ENV },
  };
}

/** In-process queue for tests and scripts: records jobs; `drain` runs them with a handler. */
export class MemoryQueue implements JobQueue {
  readonly jobs: { name: JobName; data: Record<string, unknown>; opts?: JobOptions }[] = [];
  private readonly ids = new Set<string>();
  async enqueue(name: JobName, data: Record<string, unknown>, opts?: JobOptions) {
    if (opts?.jobId) {
      if (this.ids.has(opts.jobId)) return;
      this.ids.add(opts.jobId);
    }
    this.jobs.push({ name, data, opts });
  }
  async drain(handler: (name: JobName, data: Record<string, unknown>) => Promise<unknown>, maxRounds = 10_000) {
    let n = 0;
    while (this.jobs.length && n < maxRounds) {
      const j = this.jobs.shift()!;
      await handler(j.name, j.data);
      n++;
    }
    return n;
  }
}
