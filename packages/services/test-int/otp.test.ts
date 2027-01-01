import { beforeEach, describe, expect, it } from 'vitest';
import { apiKeys, messaging, otp, runJob, support, type Principal } from '../src';
import { balance, db, makeHarness, newCustomer, resetDb, seedBasics, TZS, type Harness } from './harness';

let h: Harness;
let p: Principal;
let accountId: string;
const TO = '+255754200300';
const T0 = new Date('2027-01-05T09:00:00Z');
const later = (sec: number) => h.setNow(new Date(T0.getTime() + sec * 1000));
const sentCode = () => h.sms.sent.at(-1)!.body.match(/\d{6}/)![0];
const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

beforeEach(async () => {
  await resetDb();
  h = makeHarness();
  await seedBasics(h.ctx);
  const c = await newCustomer(h, { topUp: '10000', old: true, name: 'Duka la Asha' });
  p = c.p;
  accountId = c.account.id;
  h.setNow(T0);
});

describe('OTP verification', () => {
  it('sends a working code, bills one SMS, and never stores the code readable', async () => {
    const before = await balance(accountId);
    const { otp: o, testCode } = await otp.sendOtp(h.ctx, p, { to: '0754 200 300' });
    expect(testCode).toBeUndefined();
    const queued = await db.message.findUniqueOrThrow({ where: { id: o.messageId! } });
    expect(queued.body).toContain('******');
    expect(queued.secretEnc).toMatch(/^v1\./);
    await h.drain();
    const code = sentCode();
    expect(h.sms.sent.at(-1)!.body).toBe(`Duka la Asha: Your verification code is ${code}. It expires in 5 min. Do not share it with anyone.`);
    const m = await db.message.findUniqueOrThrow({ where: { id: o.messageId! } });
    expect(m).toMatchObject({ status: 'delivered', secretEnc: null, purpose: 'otp' });
    const dump = JSON.stringify([m, await db.otpVerification.findMany(), await db.auditLog.findMany(), await db.rawCallback.findMany()], (_k, v) => (typeof v === 'bigint' ? String(v) : v));
    expect(dump).not.toContain(code);
    expect(before.available - (await balance(accountId)).available).toBe(TZS(20));
    expect(await otp.verifyOtp(h.ctx, p, { id: o.id, code })).toMatchObject({ verified: true });
    expect(await otp.verifyOtp(h.ctx, p, { id: o.id, code })).toMatchObject({ verified: false, reason: 'already_used' });
  });

  it('locks after 5 wrong attempts, even when guesses arrive together', async () => {
    const { otp: o } = await otp.sendOtp(h.ctx, p, { to: TO });
    await h.drain();
    const code = sentCode();
    expect(await otp.verifyOtp(h.ctx, p, { id: o.id, code: wrong(code) })).toMatchObject({ verified: false, reason: 'incorrect', attemptsLeft: 4 });
    await Promise.all(Array.from({ length: 12 }, () => otp.verifyOtp(h.ctx, p, { id: o.id, code: wrong(code) })));
    expect(await db.otpVerification.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ attempts: 5, status: 'failed' });
    expect(await otp.verifyOtp(h.ctx, p, { id: o.id, code })).toMatchObject({ verified: false, reason: 'too_many_attempts' });
  });

  it('a correct code sent twice at once is accepted once', async () => {
    const { otp: o } = await otp.sendOtp(h.ctx, p, { to: TO });
    await h.drain();
    const code = sentCode();
    const r = await Promise.all([1, 2, 3].map(() => otp.verifyOtp(h.ctx, p, { id: o.id, code })));
    expect(r.filter((x) => x.verified)).toHaveLength(1);
  });

  it('expires, is replaced by a newer code, and limits how often one number is messaged', async () => {
    const a = await otp.sendOtp(h.ctx, p, { to: TO });
    await h.drain();
    const first = sentCode();
    later(10);
    await expect(otp.sendOtp(h.ctx, p, { to: TO })).rejects.toMatchObject({ code: 'otp_resend_wait', status: 429 });
    later(31);
    const b = await otp.sendOtp(h.ctx, p, { to: TO });
    await h.drain();
    const second = sentCode();
    expect(await otp.verifyOtp(h.ctx, p, { id: a.otp.id, code: first })).toMatchObject({ verified: false, reason: 'replaced' });
    later(31 + 301);
    expect(await otp.verifyOtp(h.ctx, p, { id: b.otp.id, code: second })).toMatchObject({ verified: false, reason: 'expired' });
    for (const s of [400, 500, 600]) {
      later(s);
      await otp.sendOtp(h.ctx, p, { to: TO });
    }
    later(700);
    await expect(otp.sendOtp(h.ctx, p, { to: TO })).rejects.toMatchObject({ code: 'otp_limit' });
    later(3700);
    await otp.sendOtp(h.ctx, p, { to: TO });
  });

  it('parallel requests for one number send one SMS', async () => {
    const r = await Promise.allSettled([1, 2, 3, 4].map(() => otp.sendOtp(h.ctx, p, { to: TO })));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(await db.message.count()).toBe(1);
  });

  it('a code still waiting after its expiry is cancelled and refunded, not sent', async () => {
    const before = await balance(accountId);
    const { otp: o } = await otp.sendOtp(h.ctx, p, { to: TO });
    later(600);
    const n = h.sms.sent.length;
    await h.drain();
    expect(h.sms.sent).toHaveLength(n);
    expect(await db.message.findUniqueOrThrow({ where: { id: o.messageId! } })).toMatchObject({ status: 'cancelled', errorCode: 'EXPIRED_BEFORE_SENDING', secretEnc: null });
    expect(await balance(accountId)).toEqual(before);
  });

  it('a failed send leaves no verification and does not use up the limit; other accounts cannot check the code', async () => {
    const poor = await newCustomer(h, { old: true });
    await db.account.update({ where: { id: poor.account.id }, data: { testCreditOnly: false } });
    await db.wallet.update({ where: { accountId: poor.account.id }, data: { availableMicros: 0n } });
    await expect(otp.sendOtp(h.ctx, poor.p, { to: TO })).rejects.toMatchObject({ status: 402 });
    expect(await db.otpVerification.count({ where: { accountId: poor.account.id } })).toBe(0);
    const { otp: o } = await otp.sendOtp(h.ctx, p, { to: TO });
    await h.drain();
    await expect(otp.verifyOtp(h.ctx, poor.p, { id: o.id, code: sentCode() })).rejects.toMatchObject({ code: 'not_found' });
  });

  it('checks custom wording', async () => {
    for (const message of ['No code here', '{code} and {code}', 'Hi {first_name} {code}']) await expect(otp.sendOtp(h.ctx, p, { to: TO, message })).rejects.toMatchObject({ code: 'invalid_request' });
    await otp.sendOtp(h.ctx, p, { to: TO, message: 'Code {code}, dakika {minutes}', digits: 4, minutes: 10 });
    await h.drain();
    expect(h.sms.sent.at(-1)!.body).toMatch(/^Code \d{4}, dakika 10$/);
  });

  it('old codes are cleared and a deletion request removes them', async () => {
    await otp.sendOtp(h.ctx, p, { to: TO });
    await support.deleteSubjectData(h.ctx, p, TO);
    expect(await db.otpVerification.count()).toBe(0);
    await otp.sendOtp(h.ctx, p, { to: '+255754200301' });
    later(31 * 86400);
    expect(await runJob(h.ctx, 'retention.apply', {})).toMatchObject({ otps: 1 });
  });
});

describe('test keys', () => {
  it('cannot reach any live function, whatever it is', async () => {
    const { key } = await apiKeys.createApiKey(h.ctx, p, { name: 't', scopes: ['contacts:read', 'contacts:write'], testMode: true });
    const t = await apiKeys.principalFromApiKey(h.ctx, key);
    expect(t).toMatchObject({ testMode: true, scopes: ['messages:send', 'messages:read', 'balance:read'] });
    await expect(messaging.sendSingle(h.ctx, t, { to: TO, body: 'x', messageType: 'transactional' })).rejects.toMatchObject({ code: 'test_key_not_allowed' });
    await expect(messaging.createCampaign(h.ctx, t, { body: 'x', messageType: 'transactional', recipients: { numbers: TO } })).rejects.toMatchObject({ code: 'test_key_not_allowed' });
    await expect(messaging.listMessages(h.ctx, t)).rejects.toMatchObject({ code: 'test_key_not_allowed' });
  });
});
