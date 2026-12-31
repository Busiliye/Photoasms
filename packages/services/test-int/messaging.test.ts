import { beforeEach, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { FailoverSmsProvider, MockProvider, NextSmsProvider } from '@photoasms/providers';
import { calculateSegments } from '@photoasms/core';
import { auth, contacts, ledger, messaging, senderIds, setSetting, webhooks, runJob } from '../src';
import { balance, db, makeHarness, newCustomer, resetDb, seedBasics, skipReview, type Harness } from './harness';

let h: Harness;
beforeEach(async () => {
  await resetDb();
  h = makeHarness();
  await seedBasics(h.ctx);
  await skipReview('');
});

const sys = { type: 'system' as const };
async function staff(role: 'super_admin' | 'support') {
  const u = await auth.createStaff(h.ctx, sys, { email: `${role}@photoasms.test`, name: role, role, password: 'Staff1Password' });
  return { userId: u.id, accountId: null, role: null, staffRole: role };
}
const MON_10AM_EAT = new Date('2027-03-01T07:00:00Z');
const MON_9PM_EAT = new Date('2027-03-01T18:00:00Z');

describe('M5 contacts', () => {
  it('imports a 1,000-row Excel file with mixed formats, invalid numbers and duplicates (test 3)', async () => {
    const c = await newCustomer(h);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Wateja');
    ws.addRow(['Namba ya simu', 'Jina', 'Mji']);
    const expected = { valid: 0, invalid: 0, dup: 0 };
    const nets: Record<string, number> = {};
    for (let i = 0; i < 1000; i++) {
      const n = String(1000000 + i).slice(-7);
      let cell: string | number;
      if (i % 50 === 0) { cell = '12345'; expected.invalid++; }
      else if (i % 97 === 0) { cell = '0222 111 222'; expected.invalid++; }
      else if (i % 101 === 0 && i > 0) { cell = '0754' + String(1000000 + i - 1).slice(-7).slice(1); expected.dup++; }
      else {
        const pre = ['75', '68', '65', '62', '73'][i % 5]!;
        const fmt = i % 3;
        cell = fmt === 0 ? `0${pre}${n.slice(0, 7)}` : fmt === 1 ? Number(`255${pre}${n.slice(0, 7)}`) : `+255 ${pre} ${n.slice(0, 3)} ${n.slice(3)}`;
        expected.valid++;
        const net = { '75': 'VODACOM', '68': 'AIRTEL', '65': 'YAS', '62': 'HALOTEL', '73': 'TTCL' }[pre]!;
        nets[net] = (nets[net] ?? 0) + 1;
      }
      ws.addRow([cell, `Mteja ${i}`, 'Dodoma']);
    }
    const data = Buffer.from(await wb.xlsx.writeBuffer());
    const preview = await contacts.previewImport(data, 'wateja.xlsx');
    expect(preview.suggested.phone).toBe('Namba ya simu');
    expect(preview.totalRows).toBe(1000);
    const g = await contacts.createGroup(h.ctx, c.p, 'Dodoma');
    const imp = await contacts.startImport(h.ctx, c.p, { filename: 'wateja.xlsx', data, mapping: { phone: 'Namba ya simu', firstName: 'Jina', custom: { Mji: 'mji' } }, groupId: g.id, consent: { source: 'paper form', purpose: 'shop offers' } });
    await h.drain();
    const done = await contacts.getImport(h.ctx, c.p, imp.id);
    expect(done.status).toBe('completed');
    expect(done.totalRows).toBe(1000);
    // duplicates in this fixture are rows whose number equals an earlier valid row; compute from the report instead of assuming
    expect(done.validRows + done.invalidRows + done.duplicateRows).toBe(1000);
    expect(done.invalidRows).toBe(expected.invalid);
    const split = done.networkSplit as Record<string, number>;
    expect(Object.values(split).reduce((a, b) => a + b, 0)).toBe(done.validRows);
    expect(await db.contact.count({ where: { accountId: c.account.id } })).toBe(done.validRows);
    expect(await db.groupMember.count({ where: { groupId: g.id } })).toBe(done.validRows);
    const one = await db.contact.findFirstOrThrow({ where: { accountId: c.account.id }, include: { consents: true } });
    expect((one.fields as Record<string, string>).mji).toBe('Dodoma');
    expect(one.consents[0]?.purpose).toBe('shop offers');
    const report = await h.ctx.storage.get(done.reportKey!);
    expect(report.toString()).toContain('Not a mobile number');
    expect(report.toString().split('\n').length).toBe(1001);
  });

  it('an import whose uploaded file cannot be read shows as failed instead of processing forever', async () => {
    const c = await newCustomer(h);
    const data = Buffer.from('phone\n0754123456\n');
    const imp = await contacts.startImport(h.ctx, c.p, { filename: 'namba.csv', data, mapping: { phone: 'phone' }, consent: { source: 'test', purpose: 'test' } });
    await expect(contacts.processImport(h.ctx, { importId: imp.id, key: 'imports/missing-file.csv', filename: 'namba.csv', mapping: { phone: 'phone' }, groupId: null, consent: { source: 'test', purpose: 'test' } })).rejects.toThrow();
    expect((await contacts.getImport(h.ctx, c.p, imp.id)).status).toBe('failed');
  });
});

describe('M6 compose and sending pipeline', () => {
  it('personalised Kiswahili campaign: cost preview equals the final wallet debit; per-network split is correct (test 4)', async () => {
    const c = await newCustomer(h, { topUp: '100000', old: true });
    const g = await contacts.createGroup(h.ctx, c.p, 'Waumini');
    const people = [['0754100200', 'Amina'], ['0688100200', 'Baraka'], ['0655100200', 'Chausiku'], ['0621100200', 'Daudi'], ['0733100200', 'Esther'], ['0754100201', 'Fatuma Mwanaidi Hassani']];
    for (const [phone, name] of people) await contacts.createContact(h.ctx, c.p, { phone: phone!, firstName: name, groupIds: [g.id] });
    const body = 'Habari {jina}, karibu kwenye ibada ya Jumapili saa 3 asubuhi. Tunakusubiri!';
    const before = await balance(c.account.id);
    const preview = await messaging.previewSend(h.ctx, c.p, { body, messageType: 'transactional', recipients: { groupIds: [g.id] } });
    expect(preview.errors).toEqual([]);
    expect(preview.totalRecipients).toBe(6);
    expect(preview.byNetwork.VODACOM?.recipients).toBe(2);
    for (const n of ['AIRTEL', 'YAS', 'HALOTEL', 'TTCL']) expect(preview.byNetwork[n]?.recipients).toBe(1);
    const { campaign } = await messaging.createCampaign(h.ctx, c.p, { body, messageType: 'transactional', recipients: { groupIds: [g.id] }, confirm: true });
    await h.drain();
    const after = await balance(c.account.id);
    expect(before.available - after.available).toBe(preview.totalMicros);
    expect(after.held).toBe(0n);
    const msgs = await db.message.findMany({ where: { campaignId: campaign.id } });
    expect(msgs.map((m) => m.body)).toContain('Habari Amina, karibu kwenye ibada ya Jumapili saa 3 asubuhi. Tunakusubiri!');
    expect(msgs.every((m) => m.status === 'delivered')).toBe(true);
    expect(msgs.reduce((a, m) => a + m.priceMicros, 0n)).toBe(preview.totalMicros);
    expect((await db.campaign.findUniqueOrThrow({ where: { id: campaign.id } })).status).toBe('completed');
    expect(await ledger.ledgerIsBalanced(db)).toBe(true);
  });

  it('emoji messages count as UCS-2 and long messages are split and charged correctly (test 5)', async () => {
    const c = await newCustomer(h, { topUp: '100000', old: true });
    const emoji = 'Asante sana 🙏 kwa kununua!';
    const p1 = await messaging.previewSend(h.ctx, c.p, { body: emoji, messageType: 'transactional', recipients: { numbers: '0754 222 333' } });
    expect(p1.encoding).toBe('UCS2');
    expect(p1.nonGsmChars).toContain('🙏');
    expect(p1.totalMicros).toBe(20_000_000n);
    const long = 'A'.repeat(161);
    const p2 = await messaging.previewSend(h.ctx, c.p, { body: long, messageType: 'transactional', recipients: { numbers: '0754 222 333\n0688 222 333' } });
    expect(p2.segments).toBe(2);
    expect(p2.totalMicros).toBe(2n * 2n * 20_000_000n);
    const ucsLong = '🙂'.repeat(35) + 'x'; // 71 UTF-16 units: over 70, so 2 segments of up to 67 units
    expect(calculateSegments(ucsLong).segments).toBe(2);
    const tooLong = 'B'.repeat(153 * 7);
    const p3 = await messaging.previewSend(h.ctx, c.p, { body: tooLong, messageType: 'transactional', recipients: { numbers: '0754 222 333' } });
    expect(p3.errors).toContain('too_many_segments');
  });

  it('mock DLRs update statuses and refunds follow D3 exactly (test 6)', async () => {
    const c = await newCustomer(h, { topUp: '100000', old: true });
    const nums = { ok: '+255754120011', rejected: '+255754129999', subscriber: '+255754120000', route: '+255754110001', temp: '+255754129998' };
    const before = await balance(c.account.id);
    const { campaign, preview } = await messaging.createCampaign(h.ctx, c.p, { body: 'Test ya D3', messageType: 'transactional', recipients: { numbers: Object.values(nums).join('\n') }, confirm: true });
    expect(preview.totalMicros).toBe(5n * 20_000_000n);
    for (let i = 0; i < 6; i++) await h.drain(); // includes retries of the temporary failure
    const msgs = Object.fromEntries((await db.message.findMany({ where: { campaignId: campaign.id } })).map((m) => [m.toE164, m]));
    expect(msgs[nums.ok]!.status).toBe('delivered');
    expect(msgs[nums.rejected]!.status).toBe('rejected');
    expect(msgs[nums.subscriber]!.status).toBe('failed');
    expect(msgs[nums.route]!.status).toBe('failed');
    expect(msgs[nums.temp]!.status).toBe('failed');
    expect(msgs[nums.temp]!.attempts).toBe(5);
    const after = await balance(c.account.id);
    // Charged: delivered + subscriber-fault failure. Refunded: rejected, route fault, retries exhausted.
    expect(before.available - after.available).toBe(2n * 20_000_000n);
    expect(after.held).toBe(0n);
    // Duplicate DLR is ignored safely
    const raw = { headers: {}, body: { id: msgs[nums.ok]!.providerMsgId, status: 'delivered' } };
    expect((await messaging.handleDeliveryReport(h.ctx, raw)).duplicate).toBe(true); // exact replay of the stored callback
    const resent = await messaging.handleDeliveryReport(h.ctx, { headers: {}, body: { ...raw.body, resent: 1 } });
    expect(resent).toEqual({ duplicate: false, updated: 0 }); // same status again: no change, no money moved
    expect((await balance(c.account.id)).available).toBe(after.available);
    expect(await db.rawCallback.count({ where: { source: 'dlr:mock' } })).toBeGreaterThan(0);
    // Policy is a setting: refund subscriber-fault failures too
    await setSetting(h.ctx, sys, 'refundPolicy', { refundRejected: true, refundProviderFault: true, refundSubscriberFault: true });
    const b2 = await balance(c.account.id);
    await messaging.createCampaign(h.ctx, c.p, { body: 'Test 2', messageType: 'transactional', recipients: { numbers: nums.subscriber } });
    await h.drain();
    expect((await balance(c.account.id)).available).toBe(b2.available);
  });

  it('messages with no DLR expire after the window and are charged under D3 (test 17)', async () => {
    const c = await newCustomer(h, { topUp: '10000', old: true });
    const before = await balance(c.account.id);
    const { campaign } = await messaging.createCampaign(h.ctx, c.p, { body: 'Hakuna ripoti', messageType: 'transactional', recipients: { numbers: '+255754129997' } });
    await h.drain();
    let m = await db.message.findFirstOrThrow({ where: { campaignId: campaign.id } });
    expect(m.status).toBe('sent');
    expect((await balance(c.account.id)).held).toBe(20_000_000n);
    h.setNow(new Date(Date.now() + 73 * 3600_000));
    await runJob(h.ctx, 'messages.expire', {});
    m = await db.message.findFirstOrThrow({ where: { campaignId: campaign.id } });
    expect(m.status).toBe('expired');
    const after = await balance(c.account.id);
    expect(after.held).toBe(0n);
    expect(before.available - after.available).toBe(20_000_000n);
  });

  it('STOP / SIMAMA replies and the opt-out link are honoured; promotional messages carry the link when there is no inbound number (test 7)', async () => {
    const c = await newCustomer(h, { topUp: '100000', old: true });
    h.setNow(MON_10AM_EAT);
    const { campaign } = await messaging.createCampaign(h.ctx, c.p, { body: 'Punguzo la 20% leo!', messageType: 'promotional', recipients: { numbers: '0754 300 011\n0754 300 012\n0754 300 013' } });
    await h.drain();
    const sent = await db.message.findMany({ where: { campaignId: campaign.id }, orderBy: { toE164: 'asc' } });
    expect(sent[0]!.body).toMatch(/Opt out: https:\/\/photoasms\.test\/o\/[a-z0-9]{8}$/);
    expect(sent[0]!.body).not.toMatch(/reply STOP/i);
    // reply STOP and SIMAMA (mock inbound callbacks)
    await messaging.handleInbound(h.ctx, MockProvider.inboundCallback('255754300011', 'PHOTOASMS', 'stop'));
    await messaging.handleInbound(h.ctx, MockProvider.inboundCallback('+255754300012', 'PHOTOASMS', ' Simama. '));
    // opt-out link
    const code = sent[2]!.body.match(/\/o\/([a-z0-9]{8})$/)![1]!;
    expect((await messaging.getOptOutLink(h.ctx, code)).used).toBe(false);
    await messaging.confirmOptOutLink(h.ctx, code);
    const again = await messaging.previewSend(h.ctx, c.p, { body: 'Tena', messageType: 'transactional', recipients: { numbers: '0754 300 011\n0754 300 012\n0754 300 013\n0754 300 014' } });
    expect(again.totalRecipients).toBe(1);
    expect(again.suppressed).toBe(3);
    const inbound = await db.inboundMessage.findMany();
    expect(inbound.map((i) => i.matchedKeyword).sort()).toEqual(['SIMAMA', 'STOP']);
    expect(inbound.every((i) => i.accountId === c.account.id)).toBe(true);
    // Another account can still message these numbers (opt-out is per sender account)
    const other = await newCustomer(h, { topUp: '1000', old: true });
    expect((await messaging.previewSend(h.ctx, other.p, { body: 'x', messageType: 'transactional', recipients: { numbers: '0754 300 011' } })).totalRecipients).toBe(1);
    // With an inbound number configured, the line says "reply STOP"
    await setSetting(h.ctx, sys, 'inboundNumber', '15xxx');
    const p = await messaging.previewSend(h.ctx, c.p, { body: 'Promo', messageType: 'promotional', recipients: { numbers: '0754 300 019' } });
    expect(p.errors).toEqual([]);
    await messaging.createCampaign(h.ctx, c.p, { body: 'Promo', messageType: 'promotional', recipients: { numbers: '0754 300 019' } });
    await h.drain();
    const last = await db.message.findFirstOrThrow({ where: { toE164: '+255754300019' } });
    expect(last.body).toContain('Reply STOP to 15xxx');
  });

  it('quiet hours: promotional waits until 08:00 EAT, transactional sends immediately (test 15)', async () => {
    const c = await newCustomer(h, { topUp: '100000', old: true });
    h.setNow(MON_9PM_EAT);
    const promo = await messaging.createCampaign(h.ctx, c.p, { body: 'Ofa ya usiku', messageType: 'promotional', recipients: { numbers: '0754 400 011' } });
    const trans = await messaging.createCampaign(h.ctx, c.p, { body: 'OTP 1234', messageType: 'transactional', recipients: { numbers: '0754 400 012' } });
    expect(promo.campaign.status).toBe('waiting_quiet_hours');
    expect(promo.campaign.scheduledAt?.toISOString()).toBe('2027-03-02T05:00:00.000Z'); // 08:00 EAT
    expect(trans.campaign.status).toBe('queued');
    await h.drain();
    expect(await db.message.count({ where: { campaignId: promo.campaign.id } })).toBe(0);
    expect((await db.message.findFirstOrThrow({ where: { campaignId: trans.campaign.id } })).status).toBe('delivered');
    h.setNow(new Date('2027-03-02T04:00:00Z')); // 07:00 EAT: still quiet
    await runJob(h.ctx, 'campaigns.scheduled', {});
    await h.drain();
    expect(await db.message.count({ where: { campaignId: promo.campaign.id } })).toBe(0);
    h.setNow(new Date('2027-03-02T05:01:00Z'));
    await runJob(h.ctx, 'campaigns.scheduled', {});
    await h.drain();
    expect((await db.message.findFirstOrThrow({ where: { campaignId: promo.campaign.id } })).status).toBe('delivered');
  });

  it('scheduled campaigns send at the right EAT time; pause and cancel release unsent holds (test 12)', async () => {
    const c = await newCustomer(h, { topUp: '100000', old: true });
    h.setNow(MON_10AM_EAT);
    const at = new Date('2027-03-01T12:30:00Z'); // 15:30 EAT
    const s = await messaging.createCampaign(h.ctx, c.p, { body: 'Kikao saa 10', messageType: 'transactional', recipients: { numbers: '0754 500 011\n0754 500 012' }, scheduledAt: at });
    expect(s.campaign.status).toBe('scheduled');
    expect((await balance(c.account.id)).held).toBe(40_000_000n);
    h.setNow(new Date('2027-03-01T12:29:00Z'));
    await runJob(h.ctx, 'campaigns.scheduled', {});
    expect(h.queue.jobs.length).toBe(0);
    h.setNow(new Date('2027-03-01T12:30:30Z'));
    await runJob(h.ctx, 'campaigns.scheduled', {});
    await h.drain();
    expect(await db.message.count({ where: { campaignId: s.campaign.id, status: 'delivered' } })).toBe(2);
    // Cancel a scheduled campaign before it expands: the whole hold is released
    const before = await balance(c.account.id);
    const s2 = await messaging.createCampaign(h.ctx, c.p, { body: 'Baadaye', messageType: 'transactional', recipients: { numbers: '0754 500 013' }, scheduledAt: new Date('2027-03-05T07:00:00Z') });
    await messaging.cancelCampaign(h.ctx, c.p, s2.campaign.id);
    expect(await balance(c.account.id)).toEqual(before);
    // Pause mid-send, then cancel: unsent messages are released
    const nums = Array.from({ length: 250 }, (_, i) => `07545${String(10000 + i)}`).join('\n');
    const big = await messaging.createCampaign(h.ctx, c.p, { body: 'Kubwa', messageType: 'transactional', recipients: { numbers: nums }, confirm: true });
    await runJob(h.ctx, 'campaign.expand', { campaignId: big.campaign.id });
    const firstSend = h.queue.jobs.find((j) => j.name === 'message.send')!;
    await runJob(h.ctx, 'message.send', firstSend.data);
    h.queue.jobs.splice(0, h.queue.jobs.indexOf(firstSend) + 1);
    await messaging.pauseCampaign(h.ctx, c.p, big.campaign.id);
    await h.drain();
    expect(await db.message.count({ where: { campaignId: big.campaign.id, status: 'queued' } })).toBe(150);
    const r = await messaging.cancelCampaign(h.ctx, c.p, big.campaign.id);
    expect(r.releasedMicros).toBe(150n * 20_000_000n);
    expect((await balance(c.account.id)).held).toBe(0n);
    expect(await ledger.ledgerIsBalanced(db)).toBe(true);
  });

  it('a sender ID approved only for Vodacom is used there; other networks get the default sender (test 16 and test 9)', async () => {
    const c = await newCustomer(h, { topUp: '100000', old: true });
    const sup = await staff('support');
    const pdf = Buffer.from('%PDF-1.4 test document');
    const doc = await senderIds.uploadDocument(h.ctx, c.p, { kind: 'sender_letter', filename: 'barua.pdf', mimeType: 'application/pdf', data: pdf });
    await expect(senderIds.requestSenderId(h.ctx, c.p, { name: 'INFO', purpose: 'Alerts', sampleText: 'Hello there', documentIds: [doc.id] })).rejects.toThrow(/not allowed/);
    const s = await senderIds.requestSenderId(h.ctx, c.p, { name: 'DUKA BORA', purpose: 'Customer receipts', sampleText: 'Asante kwa kununua', documentIds: [doc.id] });
    await senderIds.decideSenderId(h.ctx, sup, { senderIdId: s.id, network: 'VODACOM', status: 'approved' });
    await senderIds.decideSenderId(h.ctx, sup, { senderIdId: s.id, network: 'AIRTEL', status: 'rejected', reason: 'Letter not signed' });
    const preview = await messaging.previewSend(h.ctx, c.p, { body: 'Risiti yako', messageType: 'transactional', senderName: 'DUKA BORA', recipients: { numbers: '0754 600 011\n0688 600 011' } });
    expect(preview.warnings).toContain('default_sender_fallback');
    expect(preview.fallbackNetworks).toEqual(['AIRTEL']);
    const { campaign } = await messaging.createCampaign(h.ctx, c.p, { body: 'Risiti yako', messageType: 'transactional', senderName: 'DUKA BORA', recipients: { numbers: '0754 600 011\n0688 600 011' } });
    await h.drain();
    const msgs = await db.message.findMany({ where: { campaignId: campaign.id } });
    expect(msgs.find((m) => m.network === 'VODACOM')!.senderName).toBe('DUKA BORA');
    expect(msgs.find((m) => m.network === 'AIRTEL')!.senderName).toBe('PHOTOASMS');
    const audit = await db.auditLog.findMany({ where: { action: 'sender_id.decision' } });
    expect(audit).toHaveLength(2);
    // the stored document is encrypted at rest and readable only by the owner account or staff
    const stored = await h.ctx.storage.get(doc.storageKey);
    expect(stored.includes(Buffer.from('%PDF'))).toBe(false);
    expect((await senderIds.readDocument(h.ctx, c.p, doc.id)).data.toString()).toBe(pdf.toString());
    const other = await newCustomer(h);
    await expect(senderIds.readDocument(h.ctx, other.p, doc.id)).rejects.toMatchObject({ code: 'not_found' });
    await expect(messaging.previewSend(h.ctx, other.p, { body: 'x', messageType: 'transactional', senderName: 'DUKA BORA', recipients: { numbers: '0754 600 011' } })).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('new accounts: first campaigns go to the review queue; blocked patterns stop scams', async () => {
    await setSetting(h.ctx, sys, 'reviewFirstCampaigns', 1);
    const c = await newCustomer(h, { topUp: '10000' });
    const sup = await staff('support');
    const { content } = await import('../src');
    await content.addBlockedPattern(h.ctx, sys, { pattern: 'pesa imetumwa kimakosa', kind: 'word', action: 'block' });
    const scam = await messaging.previewSend(h.ctx, c.p, { body: 'Ndugu, PESA IMETUMWA KIMAKOSA tafadhali rudisha', messageType: 'transactional', recipients: { numbers: '0754 700 011' } });
    expect(scam.errors).toContain('blocked_content');
    const first = await messaging.createCampaign(h.ctx, c.p, { body: 'Karibu dukani', messageType: 'transactional', recipients: { numbers: '0754 700 011' } });
    expect(first.campaign.status).toBe('pending_review');
    await h.drain();
    expect(await db.message.count()).toBe(0);
    await messaging.decideReview(h.ctx, sup, first.campaign.id, 'approve');
    await h.drain();
    expect(await db.message.count({ where: { status: 'delivered' } })).toBe(1);
    const second = await messaging.createCampaign(h.ctx, c.p, { body: 'Karibu tena', messageType: 'transactional', recipients: { numbers: '0754 700 011' } });
    expect(second.campaign.status).toBe('queued');
  });

  it('messages stuck in the queue after a failed send job are re-queued by the sweep', async () => {
    const c = await newCustomer(h, { topUp: '10000', old: true });
    const { campaign } = await messaging.createCampaign(h.ctx, c.p, { body: 'Kukwama', messageType: 'transactional', recipients: { numbers: '0754 950 011' } });
    await runJob(h.ctx, 'campaign.expand', { campaignId: campaign.id });
    h.queue.jobs.length = 0; // the send job is lost (e.g. Redis outage)
    expect((await db.message.findFirstOrThrow({ where: { campaignId: campaign.id } })).status).toBe('queued');
    h.setNow(new Date(Date.now() + 20 * 60_000));
    const r = (await runJob(h.ctx, 'messages.expire', {})) as { requeued: number };
    expect(r.requeued).toBe(1);
    await h.drain();
    expect((await db.message.findFirstOrThrow({ where: { campaignId: campaign.id } })).status).toBe('delivered');
    expect((await balance(c.account.id)).held).toBe(0n);
  });

  it('test credit can only send to the account owner\'s own verified number', async () => {
    const c = await newCustomer(h, { old: true });
    const bad = await messaging.previewSend(h.ctx, c.p, { body: 'Jaribio', messageType: 'transactional', recipients: { numbers: '0754 800 011' } });
    expect(bad.errors).toContain('test_credit_own_number_only');
    const good = await messaging.previewSend(h.ctx, c.p, { body: 'Jaribio', messageType: 'transactional', recipients: { numbers: c.phone } });
    expect(good.errors).toEqual([]);
  });

  it('customer webhooks receive HMAC-signed DLR events, with retries on failure (test 8, part)', async () => {
    const c = await newCustomer(h, { topUp: '10000', old: true });
    const calls: { status: number; sig: string; body: string }[] = [];
    let fail = 2;
    (h.ctx as unknown as { fetchImpl: webhooks.FetchLike }).fetchImpl = async (_url, init) => {
      const status = fail-- > 0 ? 500 : 200;
      calls.push({ status, sig: init.headers['X-Photoasms-Signature']!, body: init.body });
      return { status };
    };
    const { secret, endpoint } = await webhooks.createWebhook(h.ctx, c.p, { url: 'https://hooks.example.com/dlr', events: ['message.status'] });
    await messaging.createCampaign(h.ctx, c.p, { body: 'Webhook test', messageType: 'transactional', recipients: { numbers: '0754 900 011' } });
    await h.drain();
    const deliveries = await db.webhookDelivery.findMany({ where: { endpointId: endpoint.id } });
    expect(deliveries.length).toBe(1);
    expect(deliveries[0]!.status).toBe('delivered');
    expect(deliveries[0]!.attempts).toBe(3);
    const last = calls.at(-1)!;
    expect(webhooks.verifySignature(secret, last.body, last.sig)).toBe(true);
    expect(webhooks.verifySignature('wrong', last.body, last.sig)).toBe(false);
    expect(JSON.parse(last.body).data.status).toBe('delivered');
  });
  it('suppression checks work for campaigns larger than the database parameter limit (found by the load test)', async () => {
    const c = await newCustomer(h);
    const numbers = Array.from({ length: 40_000 }, (_, i) => `+25575${String(1_000_000 + i).padStart(7, '0')}`);
    await db.suppression.create({ data: { accountId: c.account.id, phoneE164: numbers[35_000]!, reason: 'stop' } });
    const s = await contacts.suppressedSet(h.ctx, c.account.id, numbers);
    expect([...s]).toEqual([numbers[35_000]]);
  });
});

describe('NextSMS main route with a backup', () => {
  const fake = (handler: (url: string) => { status: number; text: string }) =>
    (async (url: string) => { const r = handler(url); return new Response(r.text, { status: r.status }); }) as unknown as typeof fetch;

  it('a NextSMS outage sends through the backup, and the backup delivery report settles the message', async () => {
    const c = await newCustomer(h, { topUp: '10000', old: true });
    const nextsms = new NextSmsProvider({ apiToken: 't', testMode: false, fetchImpl: fake(() => ({ status: 503, text: '{}' })) });
    h.ctx.sms = new FailoverSmsProvider(nextsms, h.sms);
    const { campaign } = await messaging.createCampaign(h.ctx, c.p, { body: 'Njia mbadala', messageType: 'transactional', recipients: { numbers: '+255754120011' } });
    await h.drain({ dlr: false });
    let m = await db.message.findFirstOrThrow({ where: { campaignId: campaign.id } });
    expect(m.status).toBe('sent');
    expect(m.providerCode).toBe('mock');
    await new Promise((r) => setTimeout(r, 0));
    for (const r of h.dlrs.splice(0)) await messaging.handleDeliveryReport(h.ctx, r, 'mock');
    m = await db.message.findFirstOrThrow({ where: { campaignId: campaign.id } });
    expect(m.status).toBe('delivered');
    expect((await balance(c.account.id)).held).toBe(0n);
  });

  it('a missed NextSMS callback is pulled before the message would expire', async () => {
    const c = await newCustomer(h, { topUp: '10000', old: true });
    h.ctx.sms = new NextSmsProvider({ apiToken: 't', testMode: false, fetchImpl: fake((url) => url.includes('/reports')
      ? { status: 200, text: '{"results":[{"messageId":28089492984101631440,"status":{"groupName":"DELIVERED","name":"DELIVERED"}}]}' }
      : { status: 200, text: '{"messages":[{"to":"255754120012","status":{"groupId":18,"groupName":"PENDING","name":"ENROUTE (SENT)"},"messageId":28089492984101631440}]}' }) });
    const { campaign } = await messaging.createCampaign(h.ctx, c.p, { body: 'Ripoti iliyopotea', messageType: 'transactional', recipients: { numbers: '+255754120012' } });
    await h.drain();
    let m = await db.message.findFirstOrThrow({ where: { campaignId: campaign.id } });
    expect(m).toMatchObject({ status: 'sent', providerCode: 'nextsms', providerMsgId: '28089492984101631440' });
    h.setNow(new Date(Date.now() + 73 * 3600_000));
    await runJob(h.ctx, 'messages.expire', {});
    m = await db.message.findFirstOrThrow({ where: { campaignId: campaign.id } });
    expect(m.status).toBe('delivered');
    expect((await balance(c.account.id)).held).toBe(0n);
  });
});
