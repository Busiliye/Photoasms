import type { AccountRole, StaffRole } from '@photoasms/db';
import { forbidden, unauthorized } from './errors';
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
  /** Staff viewing a customer account: read-only. */
  impersonatorId?: string | null;
  ip?: string | null;
}

export function actorOf(p: Principal): Actor {
  return { userId: p.impersonatorId ?? p.userId, type: p.apiKeyId ? 'api' : p.staffRole ? 'staff' : 'user', accountId: p.accountId, ip: p.ip };
}

/** Returns the caller's account id. Every tenant query filters by this value. */
export function tenant(p: Principal): string {
  if (!p.accountId) throw unauthorized('No customer account selected');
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
