import type { AccountStatus, Prisma } from '@photoasms/db';
import { parseUnits } from '@photoasms/core';
import type { Ctx } from './context';
import { requireStaff, type Principal } from './access';
import { audit } from './audit';
import { invalid, notFound } from './errors';
import { walletBalances } from './ledger';

export async function listAccounts(ctx: Ctx, staff: Principal, q: { search?: string; status?: AccountStatus; cursor?: string; limit?: number } = {}) {
  requireStaff(staff);
  const limit = Math.min(q.limit ?? 50, 200);
  const where: Prisma.AccountWhereInput = { status: q.status, ...(q.search ? { OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { tin: { contains: q.search } }, { memberships: { some: { user: { OR: [{ phoneE164: { contains: q.search } }, { email: { contains: q.search, mode: 'insensitive' } }] } } } }] } : {}) };
  const rows = await ctx.db.account.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1, ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}), include: { wallet: true } });
  const items = await Promise.all(rows.slice(0, limit).map(async (a) => ({ ...a, balance: a.wallet ? await walletBalances(ctx.db, a.wallet.id) : null })));
  return { items, nextCursor: rows.length > limit ? rows[limit - 1]!.id : null };
}

export async function getAccountAdmin(ctx: Ctx, staff: Principal, id: string) {
  requireStaff(staff);
  const a = await ctx.db.account.findUnique({ where: { id }, include: { wallet: true, memberships: { include: { user: { select: { id: true, name: true, email: true, phoneE164: true } } } }, senderIds: { include: { networks: true } }, rateOverrides: true } });
  if (!a) throw notFound('Account');
  return { ...a, balance: a.wallet ? await walletBalances(ctx.db, a.wallet.id) : null };
}

export async function setAccountStatus(ctx: Ctx, staff: Principal, id: string, status: AccountStatus, reason: string) {
  const userId = requireStaff(staff, ['support']);
  if (!reason.trim()) throw invalid('A reason is required');
  const before = await ctx.db.account.findUniqueOrThrow({ where: { id } });
  await ctx.db.account.update({ where: { id }, data: { status } });
  if (status === 'suspended') {
    await ctx.db.campaign.updateMany({ where: { accountId: id, status: { in: ['sending', 'queued', 'scheduled', 'waiting_quiet_hours'] } }, data: { status: 'paused' } });
  }
  await audit(ctx, { type: 'staff', userId, ip: staff.ip }, 'account.status', 'Account', id, { status: before.status }, { status, reason }, id);
}

export async function setLowBalanceThreshold(ctx: Ctx, p: Principal, amount: string) {
  if (p.role !== 'owner') throw invalid('Owner only');
  const a = await ctx.db.account.findUniqueOrThrow({ where: { id: p.accountId! } });
  return ctx.db.account.update({ where: { id: a.id }, data: { lowBalanceMicros: parseUnits(amount, a.walletCurrency).micros } });
}

export async function setNotifyPrefs(ctx: Ctx, p: Principal, prefs: { lowBalanceSms: boolean; lowBalanceEmail: boolean }) {
  if (p.role !== 'owner') throw invalid('Owner only');
  return ctx.db.account.update({ where: { id: p.accountId! }, data: { notifyPrefs: prefs } });
}

export async function listStaff(ctx: Ctx, staff: Principal) {
  requireStaff(staff, []);
  return ctx.db.platformStaff.findMany({ include: { user: { select: { id: true, name: true, email: true, totpEnabledAt: true } } } });
}

export async function setStaffRole(ctx: Ctx, staff: Principal, userId: string, role: 'super_admin' | 'support' | 'finance' | null) {
  const actor = requireStaff(staff, []); // super_admin only
  if (actor === userId) throw invalid('You cannot change your own role');
  const before = await ctx.db.platformStaff.findUnique({ where: { userId } });
  if (role === null) await ctx.db.platformStaff.delete({ where: { userId } });
  else await ctx.db.platformStaff.upsert({ where: { userId }, create: { userId, role }, update: { role } });
  await audit(ctx, { type: 'staff', userId: actor, ip: staff.ip }, 'staff.role', 'PlatformStaff', userId, before, { role });
}
