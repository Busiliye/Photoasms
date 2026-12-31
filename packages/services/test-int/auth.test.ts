import { beforeEach, describe, expect, it } from 'vitest';
import { generateSync } from 'otplib';
import { auth, contacts, messaging, decrypt, AppError, withTenant } from '../src';
import { db, makeHarness, newCustomer, resetDb, seedBasics, type Harness } from './harness';

let h: Harness;
beforeEach(async () => {
  await resetDb();
  h = makeHarness();
  await seedBasics(h.ctx);
});

describe('M1 accounts and access', () => {
  it('an email added but not confirmed cannot be used to log in or reset, and does not block its real owner (security check)', async () => {
    const squatter = await newCustomer(h);
    await auth.requestEmailVerification(h.ctx, squatter.p, 'owner@example.co.tz'); // never confirmed
    await expect(auth.login(h.ctx, { identifier: 'owner@example.co.tz', password: 'Passw0rd!x' })).rejects.toMatchObject({ code: 'invalid_credentials' });
    expect(await auth.requestPasswordReset(h.ctx, 'owner@example.co.tz')).toEqual({ sent: true });
    const s = await auth.signUp(h.ctx, { identifier: 'owner@example.co.tz', password: 'Realowner1' });
    expect(s.target).toBe('owner@example.co.tz');
    expect((await db.user.findUniqueOrThrow({ where: { id: squatter.p.userId! } })).email).toBeNull();
    await auth.verifySignUp(h.ctx, { identifier: 'owner@example.co.tz', code: s.devCode! });
    expect(await auth.login(h.ctx, { identifier: 'owner@example.co.tz', password: 'Realowner1' })).toMatchObject({ status: 'ok' });
  });

  it('signs up with a +255 number in any format, verifies the OTP and grants a test credit', async () => {
    const s = await auth.signUp(h.ctx, { identifier: '0754 123 456', password: 'Passw0rd!x' });
    expect(s.target).toBe('+255754123456');
    await expect(auth.verifySignUp(h.ctx, { identifier: '+255754123456', code: '000000' === s.devCode ? '111111' : '000000' })).rejects.toThrow(/not correct/);
    const session = await auth.verifySignUp(h.ctx, { identifier: '255754123456', code: s.devCode! });
    const p = await auth.principalFromSession(h.ctx, session.sessionId);
    const acc = await auth.createAccount(h.ctx, p.userId!, { name: 'Duka la Mama', type: 'shop', currency: 'TZS', acceptTerms: true });
    const w = await db.wallet.findUniqueOrThrow({ where: { accountId: acc.id } });
    const entries = await db.ledgerEntry.findMany({ where: { walletId: w.id } });
    expect(entries.reduce((a, e) => a + e.amountMicros, 0n)).toBe(500_000_000n);
    expect(acc.testCreditOnly).toBe(true);
  });

  it('rejects invalid numbers with a reason and weak passwords', async () => {
    await expect(auth.signUp(h.ctx, { identifier: '0222 123 456', password: 'Passw0rd!x' })).rejects.toThrow(/Tanzanian mobile/);
    await expect(auth.signUp(h.ctx, { identifier: '0754123456', password: 'short' })).rejects.toThrow(/at least 8/);
  });

  it('locks the account after repeated failed logins (test 14)', async () => {
    const c = await newCustomer(h);
    for (let i = 0; i < 5; i++) await expect(auth.login(h.ctx, { identifier: c.phone, password: 'wrong-pass1' })).rejects.toThrow(/Wrong/);
    await expect(auth.login(h.ctx, { identifier: c.phone, password: 'Passw0rd!x' })).rejects.toMatchObject({ code: 'account_locked' });
  });

  it('resets a password by SMS OTP and logs out all devices (test 14)', async () => {
    const c = await newCustomer(h);
    const r = (await auth.requestPasswordReset(h.ctx, c.phone)) as { devCode?: string };
    await auth.resetPassword(h.ctx, { identifier: c.phone, code: r.devCode!, newPassword: 'NewPassw0rd' });
    await expect(auth.principalFromSession(h.ctx, c.sessionId)).rejects.toThrow(/session/);
    const ok = await auth.login(h.ctx, { identifier: c.phone, password: 'NewPassw0rd' });
    expect(ok.status).toBe('ok');
  });

  it('resets a password by email link', async () => {
    const s = await auth.signUp(h.ctx, { identifier: 'mwalimu@example.com', password: 'Passw0rd!x' });
    await auth.verifySignUp(h.ctx, { identifier: 'mwalimu@example.com', code: s.devCode! });
    const r = (await auth.requestPasswordReset(h.ctx, 'mwalimu@example.com')) as { devToken?: string };
    await auth.resetPassword(h.ctx, { token: r.devToken!, newPassword: 'Another1pass' });
    await expect(auth.resetPassword(h.ctx, { token: r.devToken!, newPassword: 'Another2pass' })).rejects.toThrow(/expired/);
    expect((await auth.login(h.ctx, { identifier: 'mwalimu@example.com', password: 'Another1pass' })).status).toBe('ok');
  });

  it('staff cannot log in without 2FA; after enrolment they need a TOTP code (test 14)', async () => {
    await auth.createStaff(h.ctx, { type: 'system' }, { email: 'admin@photoasms.test', name: 'Admin', role: 'super_admin', password: 'Adm1nPassword' });
    const first = await auth.login(h.ctx, { identifier: 'admin@photoasms.test', password: 'Adm1nPassword' });
    expect(first.status).toBe('mfa_setup_required');
    await expect(auth.principalFromSession(h.ctx, first.sessionId)).rejects.toMatchObject({ code: 'mfa_required' });
    const setup = await auth.beginTotpSetup(h.ctx, (await auth.principalFromSession(h.ctx, first.sessionId, { allowPendingMfa: true })).userId!);
    await auth.confirmTotpSetup(h.ctx, first.sessionId, generateSync({ secret: setup.secret }));
    const p = await auth.principalFromSession(h.ctx, first.sessionId);
    expect(p.staffRole).toBe('super_admin');
    const user = await db.user.findUniqueOrThrow({ where: { email: 'admin@photoasms.test' } });
    expect(user.totpSecretEnc).not.toContain(setup.secret); // encrypted at rest
    expect(decrypt(user.totpSecretEnc!, h.ctx.config.encryptionKey)).toBe(setup.secret);
    const second = await auth.login(h.ctx, { identifier: 'admin@photoasms.test', password: 'Adm1nPassword' });
    expect(second.status).toBe('mfa_required');
    await expect(auth.verifyMfa(h.ctx, second.sessionId, '000000')).rejects.toThrow();
    await auth.verifyMfa(h.ctx, second.sessionId, generateSync({ secret: setup.secret }));
    expect((await auth.principalFromSession(h.ctx, second.sessionId)).staffRole).toBe('super_admin');
  });

  it('logs out idle sessions and supports "log out all devices"', async () => {
    const c = await newCustomer(h);
    const other = await auth.login(h.ctx, { identifier: c.phone, password: 'Passw0rd!x' });
    expect((await auth.listSessions(h.ctx, c.p.userId!)).length).toBe(2);
    await auth.logoutAll(h.ctx, c.p.userId!);
    await expect(auth.principalFromSession(h.ctx, other.sessionId)).rejects.toThrow();
    const again = await auth.login(h.ctx, { identifier: c.phone, password: 'Passw0rd!x' });
    h.setNow(new Date(Date.now() + 2 * 3600_000));
    await expect(auth.principalFromSession(h.ctx, again.sessionId)).rejects.toThrow(/inactivity/);
  });

  it('enforces customer roles: agents cannot manage billing or keys', async () => {
    const c = await newCustomer(h);
    await auth.inviteMember(h.ctx, c.p, { identifier: '+255756111222', role: 'agent' });
    const m = await db.membership.findFirstOrThrow({ where: { role: 'agent' } });
    const agentP = { ...c.p, userId: m.userId, role: 'agent' as const, sessionId: undefined };
    const { apiKeys, payments } = await import('../src');
    await expect(apiKeys.createApiKey(h.ctx, agentP, { name: 'x', scopes: ['messages:send'] })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(payments.startMobileTopUp(h.ctx, agentP, { amount: '5000', msisdn: '+255754000111' })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(contacts.createGroup(h.ctx, agentP, 'x')).rejects.toBeInstanceOf(AppError);
  });

  it('tenant isolation: customer A cannot read or change customer B data (test 10, service layer)', async () => {
    const a = await newCustomer(h);
    const b = await newCustomer(h);
    const bc = await contacts.createContact(h.ctx, b.p, { phone: '0713 222 333', firstName: 'Neema' });
    const bg = await contacts.createGroup(h.ctx, b.p, 'Wateja');
    await expect(contacts.getContact(h.ctx, a.p, bc.id)).rejects.toMatchObject({ code: 'not_found' });
    await expect(contacts.updateContact(h.ctx, a.p, bc.id, { firstName: 'hack' })).rejects.toMatchObject({ code: 'not_found' });
    expect(await contacts.deleteContacts(h.ctx, a.p, [bc.id])).toBe(0);
    await expect(contacts.addToGroup(h.ctx, a.p, bg.id, [])).rejects.toMatchObject({ code: 'not_found' });
    await expect(messaging.previewSend(h.ctx, a.p, { body: 'x', messageType: 'transactional', recipients: { groupIds: [bg.id] } })).rejects.toMatchObject({ code: 'not_found' });
    // contact ids from another account are silently not resolvable
    const prev = await messaging.previewSend(h.ctx, a.p, { body: 'x', messageType: 'transactional', recipients: { contactIds: [bc.id] } });
    expect(prev.totalRecipients).toBe(0);
    expect((await contacts.listContacts(h.ctx, a.p)).items).toHaveLength(0);
    expect((await db.contact.findUniqueOrThrow({ where: { id: bc.id } })).firstName).toBe('Neema');
  });

  it('row-level security backstop: inside withTenant, queries without an account filter see only that account (test 10, database layer)', async () => {
    const a = await newCustomer(h);
    const b = await newCustomer(h);
    await contacts.createContact(h.ctx, a.p, { phone: '0713 111 222', firstName: 'Asha' });
    const bc = await contacts.createContact(h.ctx, b.p, { phone: '0713 222 444', firstName: 'Neema' });
    const seen = await withTenant(h.ctx, a.account.id, async (t) => ({
      contacts: await t.db.contact.findMany(),
      byId: await t.db.contact.findUnique({ where: { id: bc.id } }),
      accounts: await t.db.account.findMany({ select: { id: true } }),
      raw: await t.db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM "Contact" WHERE "accountId" = ${b.account.id}`,
    }));
    expect(seen.contacts.map((c) => c.firstName)).toEqual(['Asha']);
    expect(seen.byId).toBeNull();
    expect(seen.accounts).toEqual([{ id: a.account.id }]);
    expect(Number(seen.raw[0]!.n)).toBe(0);
    // Writing a row for another account is refused by the policy's WITH CHECK.
    await expect(withTenant(h.ctx, a.account.id, (t) => t.db.contactGroup.create({ data: { accountId: b.account.id, name: 'sneaky' } }))).rejects.toThrow();
    // Outside withTenant (background jobs, staff tools) nothing changes.
    expect(await db.contact.count({ where: { accountId: { in: [a.account.id, b.account.id] } } })).toBe(2);
  });

  it('staff impersonation is read-only and audited', async () => {
    const c = await newCustomer(h);
    await auth.createStaff(h.ctx, { type: 'system' }, { email: 'support@photoasms.test', name: 'S', role: 'support', password: 'Supp0rtPassword' });
    const staffUser = await db.user.findUniqueOrThrow({ where: { email: 'support@photoasms.test' } });
    const staffP = { userId: staffUser.id, accountId: null, role: null, staffRole: 'support' as const };
    const imp = await auth.impersonate(h.ctx, staffP, c.account.id);
    const view = await auth.principalFromSession(h.ctx, imp.sessionId);
    expect(view.accountId).toBe(c.account.id);
    expect((await contacts.listContacts(h.ctx, view)).items).toEqual([]);
    await expect(contacts.createContact(h.ctx, view, { phone: '0754999111' })).rejects.toThrow(/Read-only/);
    expect(await db.auditLog.count({ where: { action: 'staff.impersonate' } })).toBe(1);
  });
});
