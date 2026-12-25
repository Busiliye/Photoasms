import pino, { type Logger } from 'pino';
import { loadEnv } from './env';

/**
 * Structured JSON logs (one object per line) for the API, worker and scripts. Secrets and personal data
 * are redacted by key name. Pass `requestId` / `jobId` as fields so a request can be traced across services.
 */
export function createLogger(service: 'api' | 'worker' | 'web' | 'script', extra: Record<string, unknown> = {}): Logger {
  const env = loadEnv();
  return pino({
    level: env.LOG_LEVEL,
    base: { service, env: env.NODE_ENV, ...extra },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: ['password', '*.password', 'token', '*.token', 'apiKey', '*.apiKey', 'secret', '*.secret', '*.otp', '*.devCode', 'authorization', '*.authorization', 'req.headers.authorization', 'req.headers.cookie', 'headers.authorization', 'headers.cookie'],
      censor: '[redacted]',
    },
  });
}

/**
 * Error tracking hook. When ERROR_TRACKING_DSN is set, errors are POSTed as JSON to that URL
 * (an HTTPS endpoint you control, e.g. a Sentry-compatible relay or an incident webhook).
 * Without it, errors are only logged. Never throws.
 */
export async function reportError(log: Logger, err: unknown, context: Record<string, unknown> = {}): Promise<void> {
  const e = err instanceof Error ? err : new Error(String(err));
  log.error({ err: e, ...context }, e.message);
  const dsn = loadEnv().ERROR_TRACKING_DSN;
  if (!dsn) return;
  try {
    await fetch(dsn, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: e.message, name: e.name, stack: e.stack?.split('\n').slice(0, 15).join('\n'), context, service: (log.bindings() as { service?: string }).service, at: new Date().toISOString() }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    log.warn('error tracking endpoint unreachable');
  }
}

/** Accepts a caller's request ID only if it is short and safe; otherwise makes a new one. */
export function requestIdFrom(header: string | string[] | undefined): string {
  const v = Array.isArray(header) ? header[0] : header;
  return v && /^[A-Za-z0-9._-]{8,64}$/.test(v) ? v : crypto.randomUUID();
}
