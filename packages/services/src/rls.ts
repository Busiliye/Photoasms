import type { PrismaClient } from '@photoasms/db';
import type { Ctx } from './context';

/**
 * Runs tenant-scoped work with PostgreSQL row-level security as a second line of defence
 * (migration 20261226120000_tenant_row_level_security). Inside the transaction the connection switches
 * to the role photoasms_tenant and app.account_id is set, so rows of other accounts are invisible even
 * if a query forgets its account filter. Services still filter by account themselves; this is the backstop.
 * The callback gets a Ctx whose db is the transaction client, so it must not open its own $transaction.
 */
export async function withTenant<T>(ctx: Ctx, accountId: string, fn: (tctx: Ctx) => Promise<T>): Promise<T> {
  return ctx.db.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL ROLE photoasms_tenant`;
    await tx.$executeRaw`SELECT set_config('app.account_id', ${accountId}, true)`;
    return fn({ ...ctx, db: tx as unknown as PrismaClient });
  });
}
