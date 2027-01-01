import { beforeEach, describe, expect, it } from 'vitest';
import { automations, contacts, runJob, type Principal } from '../src';
import { balance, db, makeHarness, newCustomer, resetDb, seedBasics, skipReview, TZS, type Harness } from './harness';

let h: Harness;
let p: Principal;
let accountId: string;
const eat = (s: string) => new Date(`${s}+03:00`);
const run = () => runJob(h.ctx, 'automations.run', {});
const birthday = { name: 'Birthdays', kind: 'birthday' as const, sendTime: '09:00', body: 'Heri ya kuzaliwa {jina}!', messageType: 'promotional' as const };
const texts = () => h.sms.sent.map((m) => `${m.to} ${m.body.split('\n')[0]}`);

beforeEach(async () => {
  await resetDb();
  h = makeHarness();
  await seedBasics(h.ctx);
  await skipReview('');
  const c = await newCustomer(h, { topUp: '10000', old: true });
  p = c.p;
  accountId = c.account.id;
  h.sms.sent.length = 0; // drop the sign-up code
  h.setNow(eat('2027-03-01T08:00:00'));
});

async function group(...phones: string[]) {
  const g = await contacts.createGroup(h.ctx, p, 'Wazazi');
  for (const phone of phones) await contacts.createContact(h.ctx, p, { phone, firstName: 'Asha', groupIds: [g.id] });
  return g.id;
}

describe('birthday messages', () => {
  it('greet only the people born that day, once, and skip opted-out contacts', async () => {
    await contacts.createContact(h.ctx, p, { phone: '0754100009', firstName: 'Juma', birthday: { month: 3, day: 1 } });
    await contacts.createContact(h.ctx, p, { phone: '0754100010', firstName: 'Neema', birthday: { month: 3, day: 2 } });
    const out = await contacts.createContact(h.ctx, p, { phone: '0754100011', birthday: { month: 3, day: 1 } });
    await contacts.updateContact(h.ctx, p, out.id, { optedOut: true });
    const saved = await automations.saveAutomation(h.ctx, p, birthday);
    expect(saved).toMatchObject({ recipients: 2, cost: null, automation: { nextRunAt: eat('2027-03-01T09:00:00') } });
    await run();
    expect(h.sms.sent).toHaveLength(0);
    h.setNow(eat('2027-03-01T09:00:30'));
    await Promise.all([run(), run(), run()]); // three workers at the same moment
    await run();
    await h.drain();
    expect(texts()).toEqual(['+255754100009 Heri ya kuzaliwa Juma!']);
    expect(h.sms.sent[0]!.body).toMatch(/\n.*\/o\//); // opt-out line
    h.setNow(eat('2027-03-02T09:00:30'));
    await run();
    await h.drain();
    expect(texts()).toHaveLength(2);
    h.setNow(eat('2027-03-03T09:00:30'));
    await run();
    expect((await automations.listAutomations(h.ctx, p))[0]!.runs.map((r) => r.status)).toEqual(['no_recipients', 'sent', 'sent']);
  });

  it('refuses a promotional message in quiet hours and unfilled blanks', async () => {
    await expect(automations.saveAutomation(h.ctx, p, { ...birthday, sendTime: '21:00' })).rejects.toThrow(/cannot be sent between/);
    await expect(automations.saveAutomation(h.ctx, p, { ...birthday, body: 'Heri! [BIASHARA]' })).rejects.toThrow(/BLANK/);
    await expect(automations.saveAutomation(h.ctx, p, { ...birthday, body: 'x'.repeat(1500) })).rejects.toThrow(/too_many_segments/);
  });
});

describe('repeating reminders', () => {
  const monthly = (groupIds: string[]) => ({ name: 'Ada', kind: 'recurring' as const, frequency: 'monthly' as const, dayOfMonth: 1, sendTime: '10:00', body: 'Ndugu {jina}, kumbuka ada.', messageType: 'transactional' as const, groupIds });

  it('send on the day, charge the wallet, and plan the next month; people added later are included', async () => {
    const g = await group('0754100009', '0688100002');
    const r = await automations.saveAutomation(h.ctx, p, monthly([g]));
    expect(r).toMatchObject({ recipients: 2, cost: 'TZS 40' });
    await contacts.createContact(h.ctx, p, { phone: '0713100003', groupIds: [g] });
    const before = await balance(accountId);
    h.setNow(eat('2027-03-01T10:00:00'));
    await run();
    await h.drain();
    expect(h.sms.sent).toHaveLength(3);
    expect(before.available - (await balance(accountId)).available).toBe(TZS(60));
    expect((await automations.listAutomations(h.ctx, p))[0]!.nextRunAt).toEqual(eat('2027-04-01T10:00:00'));
  });

  it('a run interrupted after the campaign was created is finished, not sent again; one interrupted before is sent', async () => {
    const g = await group('0754100009');
    const { automation } = await automations.saveAutomation(h.ctx, p, monthly([g]));
    h.setNow(eat('2027-03-01T10:00:00'));
    await run();
    await h.drain();
    await db.automationRun.updateMany({ data: { status: 'started', campaignId: null } });
    h.setNow(eat('2027-03-01T10:11:00'));
    await run();
    await h.drain();
    expect(h.sms.sent).toHaveLength(1);
    expect(await db.automationRun.findFirst()).toMatchObject({ status: 'sent', recipients: 1 });
    await db.automationRun.create({ data: { automationId: automation.id, dueAt: eat('2027-03-01T10:01:00'), startedAt: eat('2027-03-01T10:00:00') } });
    await run();
    await h.drain();
    expect(h.sms.sent).toHaveLength(2);
  });

  it('a low balance or a deleted group fails visibly with an email, sends nothing, and the plan continues', async () => {
    const g = await group('0754100009');
    await automations.saveAutomation(h.ctx, p, monthly([g]));
    await db.user.update({ where: { id: p.userId! }, data: { email: 'owner@example.test' } });
    const mails: string[] = [];
    h.ctx.email.sendRaw = (async (m: { subject: string }) => void mails.push(m.subject)) as never;
    await contacts.deleteGroup(h.ctx, p, g);
    h.setNow(eat('2027-03-01T10:00:00'));
    await run();
    await h.drain();
    expect(h.sms.sent).toHaveLength(0);
    expect(mails.some((s) => s.includes('Ada'))).toBe(true);
    const g2 = await group();
    await contacts.addToGroup(h.ctx, p, g2, [(await db.contact.findFirstOrThrow()).id]);
    const a = await db.automation.findFirstOrThrow();
    await automations.saveAutomation(h.ctx, p, { ...monthly([g2]), id: a.id });
    await db.wallet.update({ where: { accountId }, data: { availableMicros: 0n } });
    h.setNow(eat('2027-04-01T10:00:00'));
    await run();
    const [x] = await automations.listAutomations(h.ctx, p);
    expect(x!.runs.map((r) => r.status)).toEqual(['failed', 'failed']);
    expect(x!.runs[0]!.detail).toContain('insufficient_balance');
    expect(x).toMatchObject({ active: true, nextRunAt: eat('2027-05-01T10:00:00') });
  });

  it('skips a run found more than 6 hours late, and paused ones; resuming does not send what was missed', async () => {
    const g = await group('0754100009');
    const { automation } = await automations.saveAutomation(h.ctx, p, monthly([g]));
    h.setNow(eat('2027-03-01T17:00:00'));
    await run();
    expect(await db.automationRun.findFirst()).toMatchObject({ status: 'skipped' });
    await automations.setAutomationActive(h.ctx, p, automation.id, false);
    h.setNow(eat('2027-04-01T10:05:00'));
    await run();
    await automations.setAutomationActive(h.ctx, p, automation.id, true);
    await run();
    expect(await db.automationRun.count()).toBe(1);
    expect(await db.campaign.count()).toBe(0);
  });

  it('stay private to the account, and agents cannot change them', async () => {
    const g = await group('0754100009');
    const { automation } = await automations.saveAutomation(h.ctx, p, monthly([g]));
    const b = await newCustomer(h);
    await expect(automations.setAutomationActive(h.ctx, b.p, automation.id, false)).rejects.toMatchObject({ code: 'not_found' });
    await expect(automations.deleteAutomation(h.ctx, b.p, automation.id)).rejects.toMatchObject({ code: 'not_found' });
    await expect(automations.saveAutomation(h.ctx, b.p, monthly([g]))).rejects.toMatchObject({ code: 'not_found' });
    expect(await automations.listAutomations(h.ctx, b.p)).toHaveLength(0);
    await expect(automations.saveAutomation(h.ctx, { ...p, role: 'agent' }, monthly([g]))).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('birthdays on contacts', () => {
  it('are read from an import, updated on existing contacts, and unclear dates are reported', async () => {
    await contacts.createContact(h.ctx, p, { phone: '0754100009' });
    const data = Buffer.from('phone,first name,Date of birth\n0754100009,Asha,25/12/1990\n0754100010,Juma,1988-02-29\n0754100011,Neema,12/25\n');
    const pv = await contacts.previewImport(data, 'a.csv');
    expect(pv.suggested).toMatchObject({ phone: 'phone', firstName: 'first name', birthday: 'Date of birth' });
    const imp = await contacts.startImport(h.ctx, p, { filename: 'a.csv', data, mapping: pv.suggested as never, consent: { source: 'import', purpose: 'customers' } });
    await h.drain();
    const rows = await db.contact.findMany({ orderBy: { phoneE164: 'asc' }, select: { birthMonth: true, birthDay: true } });
    expect(rows).toEqual([{ birthMonth: 12, birthDay: 25 }, { birthMonth: 2, birthDay: 29 }, { birthMonth: null, birthDay: null }]);
    const report = (await h.ctx.storage.get((await contacts.getImport(h.ctx, p, imp.id)).reportKey!)).toString();
    expect(report).toMatch(/0754100011.*birthday was not understood/);
    await contacts.setBirthday(h.ctx, p, '0754100011', { month: 12, day: 25 });
    expect(await automations.birthdayCount(h.ctx, p)).toBe(3);
    expect(await contacts.exportContacts(h.ctx, p)).toContain('25/12');
  });
});
