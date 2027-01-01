import type { AccountRole, StaffRole } from '@photoasms/db';
import { AppError, forbidden, unauthorized } from './errors';
import type { Actor } from './audit';

/** Who is calling. Built from a session (web) or an API key (API). Every service takes one. */
export interface Principal {
  userId: string | null;
  accountId: string | null;
  role: AccountRole | null;
  staffRole: StaffRole | null;
  sessionId?: string;
  apiKeyId?: string;
  scopes?: string[];
  /** A test API key: it only reaches the sandbox (see sandbox.ts). */
  testMode?: boolean;
  /** Staff viewing a customer account: read-only. */
  impersonatorId?: string | null;
  ip?: string | null;
}

export function actorOf(p: Principal): Actor {
  return { userId: p.impersonatorId ?? p.userId, type: p.apiKeyId ? 'api' : p.staffRole ? 'staff' : 'user', accountId: p.accountId, ip: p.ip };
}

/**
 * Returns the caller's account id. Every tenant query filters by this value.
 * Test keys are refused here, so they fail closed everywhere except in the sandbox functions.
 */
export function tenant(p: Principal): string {
  if (!p.accountId) throw unauthorized('No customer account selected');
  if (p.testMode) throw new AppError('test_key_not_allowed', 'Test keys only work with sending, verification codes, balance and prices. Use a live key here.', 403);
  return p.accountId;
}

export function requireRole(p: Principal, roles: readonly AccountRole[]): string {
  const accountId = tenant(p);
  if (p.apiKeyId) return accountId; // API keys are checked by scope instead
  if (!p.role || !roles.includes(p.role)) throw forbidden();
  return accountId;
}

export function requireWrite(p: Principal): void {
  if (p.impersonatorId) throw forbidden('Read-only support view: changes are not allowed');
}

export function requireScope(p: Principal, scope: string): void {
  if (!p.apiKeyId) return;
  if (!p.scopes?.includes(scope) && !p.scopes?.includes('*')) throw forbidden(`API key is missing the ${scope} scope`);
}

export function requireStaff(p: Principal, roles: readonly StaffRole[] = ['super_admin', 'support', 'finance']): string {
  if (!p.userId) throw unauthorized();
  if (!p.staffRole) throw forbidden('Staff only');
  if (p.staffRole !== 'super_admin' && !roles.includes(p.staffRole)) throw forbidden();
  return p.userId;
}

/** Agents only see their own messages and campaigns. */
export function ownOnly(p: Principal): string | undefined {
  return p.role === 'agent' && !p.apiKeyId ? (p.userId ?? undefined) : undefined;
}
