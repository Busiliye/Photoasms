import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod/v4';
import { AppError, type Principal } from '@photoasms/services';

/** JSON-safe copy: BigInt → string, Date → ISO string. */
export function plain<T>(v: T): unknown {
  if (v === undefined) return undefined;
  return JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)));
}

export function moneyOut(micros: bigint, currency: string) {
  const neg = micros < 0n;
  const abs = neg ? -micros : micros;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return { amount: `${neg ? '-' : ''}${whole}${frac ? `.${frac}` : ''}`, amountMicros: micros.toString(), currency };
}

export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data ?? {});
  if (!r.success) throw new AppError('invalid_request', 'Request validation failed', 422, r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  return r.data;
}

/** zod → JSON Schema for the OpenAPI document (validation itself is done by zod). */
export function js(schema: z.ZodType) {
  const s = z.toJSONSchema(schema, { target: 'draft-7', unrepresentable: 'any' }) as Record<string, unknown>;
  delete s.$schema;
  return s;
}

declare module 'fastify' {
  interface FastifyRequest {
    principal?: Principal;
  }
}

export function principal(req: FastifyRequest): Principal {
  if (!req.principal) throw new AppError('unauthorized', 'Missing API key', 401);
  return req.principal;
}

function isAppError(e: unknown): e is AppError {
  return e instanceof AppError || (typeof e === 'object' && e !== null && (e as Error).name === 'AppError' && typeof (e as AppError).status === 'number');
}

export function sendError(reply: FastifyReply, e: unknown) {
  if (isAppError(e)) return reply.status(e.status).send({ error: { code: e.code, message: e.message, details: plain(e.details) ?? undefined } });
  const err = e as { statusCode?: number; code?: string; message?: string };
  if (err.statusCode && err.statusCode < 500) return reply.status(err.statusCode).send({ error: { code: err.code ?? 'bad_request', message: err.message ?? 'Bad request' } });
  reply.log.error(e);
  return reply.status(500).send({ error: { code: 'internal_error', message: 'Something went wrong. Please try again.' } });
}
