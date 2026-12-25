import type { Ctx } from './context';

export interface Actor {
  userId?: string | null;
  type: 'user' | 'staff' | 'system' | 'api';
  accountId?: string | null;
  ip?: string | null;
}

export const SYSTEM: Actor = { type: 'system' };

const json = (v: unknown) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x))));

export async function audit(ctx: Ctx, actor: Actor, action: string, entity: string, entityId: string | null, before?: unknown, after?: unknown, accountId?: string | null) {
  await ctx.db.auditLog.create({
    data: {
      actorId: actor.userId ?? null,
      actorType: actor.type,
      accountId: accountId ?? actor.accountId ?? null,
      action,
      entity,
      entityId,
      before: json(before),
      after: json(after),
      ip: actor.ip ?? null,
    },
  });
}

export async function listAudit(ctx: Ctx, filter: { action?: string; accountId?: string; cursor?: string; limit?: number }) {
  const limit = Math.min(filter.limit ?? 50, 200);
  const rows = await ctx.db.auditLog.findMany({
    where: { action: filter.action ? { startsWith: filter.action } : undefined, accountId: filter.accountId },
    orderBy: [{ at: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}),
  });
  return { items: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1]!.id : null };
}
