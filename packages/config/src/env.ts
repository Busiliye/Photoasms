import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  /** Overrides NODE_ENV for app behaviour. Next.js always runs `next start` with NODE_ENV=production, so staging sets APP_ENV=staging. */
  APP_ENV: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['development', 'test', 'staging', 'production']).optional()),
  APP_URL: z.string().url().default('http://localhost:3000'),
  API_URL: z.string().url().default('http://localhost:4000'),
  DATABASE_URL: z.string().min(1).default('postgres://photoasms:photoasms@localhost:5432/photoasms'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  SESSION_SECRET: z.string().min(32).default('dev-only-session-secret-change-me-0000000000'),
  ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-f]{64}$/i, 'ENCRYPTION_KEY must be 64 hex chars (32 bytes)')
    .default('0000000000000000000000000000000000000000000000000000000000000000'),
  SMS_PROVIDER: z.enum(['mock', 'africastalking', 'nextsms']).default('mock'),
  /** Optional backup route: messages the main provider cannot take (outage, no credit) go through this one. */
  SMS_BACKUP_PROVIDER: z.enum(['none', 'africastalking', 'nextsms']).default('none'),
  NEXTSMS_API_TOKEN: z.string().optional(),
  NEXTSMS_VERIFY_TOKEN: z.string().optional(),
  NEXTSMS_TEST_MODE: bool,
  AT_USERNAME: z.string().optional(),
  AT_API_KEY: z.string().optional(),
  AT_SANDBOX: bool,
  PAYMENT_PROVIDER: z.enum(['mock', 'azampay', 'clickpesa']).default('mock'),
  PAYMENT_BACKUP_PROVIDER: z.enum(['none', 'azampay', 'clickpesa']).default('none'),
  CLICKPESA_CLIENT_ID: z.string().optional(),
  CLICKPESA_API_KEY: z.string().optional(),
  AZAMPAY_APP_NAME: z.string().optional(),
  AZAMPAY_CLIENT_ID: z.string().optional(),
  AZAMPAY_CLIENT_SECRET: z.string().optional(),
  AZAMPAY_API_KEY: z.string().optional(),
  AZAMPAY_SANDBOX: bool,
  EMAIL_PROVIDER: z.enum(['smtp', 'log']).default('log'),
  SMTP_URL: z.string().optional(),
  EMAIL_FROM: z.string().default('PHOTOASMS <no-reply@photoasms.local>'),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./storage'),
  S3_ENDPOINT: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  ERROR_TRACKING_DSN: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
  /** Secret every provider callback URL must carry as ?token=… (required in production with real providers). */
  CALLBACK_TOKEN: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(24).optional()),
  /** Bearer token for GET /metrics on the API. Without it, /metrics is only open outside production. */
  METRICS_TOKEN: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(16).optional()),
  /** Production refuses the mock SMS and payment providers unless this is true (a demo server only). */
  ALLOW_MOCK_PROVIDERS: bool,
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/** Validates process.env once. In production, refuses insecure defaults. */
/**
 * Loads the repository's .env (found by walking up from the working directory to the folder with
 * pnpm-workspace.yaml) into process.env once. Variables already set (by Docker, CI or the shell) win.
 */
let dotenvLoaded = false;
function loadRepoDotenv() {
  if (dotenvLoaded) return;
  dotenvLoaded = true;
  let dir = process.cwd();
  for (let i = 0; i < 5; i++) {
    if (existsSync(path.join(dir, 'pnpm-workspace.yaml'))) {
      const f = path.join(dir, '.env');
      if (existsSync(f)) process.loadEnvFile(f);
      return;
    }
    const up = path.dirname(dir);
    if (up === dir) return;
    dir = up;
  }
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (cached && source === process.env) return cached;
  if (source === process.env) loadRepoDotenv();
  // An empty value means "not set", so optional settings keep their defaults. Docker Compose reads `KEY=   # note`
  // as the value "# note", so a value that is only a comment also counts as empty.
  const env = envSchema.parse(Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v.trim() !== '' && !v.trim().startsWith('#'))));
  if (env.APP_ENV) env.NODE_ENV = env.APP_ENV;
  if (env.NODE_ENV === 'production') {
    const problems: string[] = [];
    if (env.SESSION_SECRET.startsWith('dev-only')) problems.push('SESSION_SECRET');
    if (/^0+$/.test(env.ENCRYPTION_KEY)) problems.push('ENCRYPTION_KEY');
    if (!env.ALLOW_MOCK_PROVIDERS) {
      if (env.SMS_PROVIDER === 'mock') problems.push('SMS_PROVIDER (still mock)');
      if (env.PAYMENT_PROVIDER === 'mock') problems.push('PAYMENT_PROVIDER (still mock)');
    }
    if ((env.SMS_PROVIDER !== 'mock' || env.PAYMENT_PROVIDER !== 'mock') && !env.CALLBACK_TOKEN) problems.push('CALLBACK_TOKEN');
    if (env.APP_URL.startsWith('http://') && !/localhost|127\.0\.0\.1/.test(env.APP_URL)) problems.push('APP_URL (must be https)');
    if (problems.length) throw new Error(`Insecure production config: set ${problems.join(', ')}. For a demo server with mocks, set ALLOW_MOCK_PROVIDERS=true.`);
  }
  if (source === process.env) {
    // Prisma reads DATABASE_URL straight from process.env, so make the validated default visible to it.
    process.env.DATABASE_URL ??= env.DATABASE_URL;
    cached = env;
  }
  return env;
}
