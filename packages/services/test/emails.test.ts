import { describe, expect, it } from 'vitest';
import { buildEmail, renderEmailHtml, type EmailData, type EmailKind } from '../src/emails';

const samples: { [K in EmailKind]: EmailData[K] } = {
  otp: { code: '123456', minutes: 10 },
  welcome: { name: 'Duka <b>la</b> Demo' },
  password_reset: { link: 'https://photoasms.example/reset?token=abc' },
  topup_receipt: { amount: 'TZS 10,000', reference: 'PA-1' },
  low_balance: { account: 'Duka', amount: 'TZS 900' },
  sender_id_decision: { name: 'DUKA', network: 'VODACOM', approved: false, reason: 'Missing letter' },
  campaign_finished: { campaign: 'Promo', delivered: 98, failed: 2, cost: 'TZS 2,500', id: 'c1' },
  invoice_ready: { number: 'PA-2026-00001', period: '2026-11', total: 'TZS 11,800' },
  automation_failed: { name: 'Ada', lowBalance: true },
};

describe('branded email templates (section 3)', () => {
  for (const kind of Object.keys(samples) as EmailKind[]) {
    it(`${kind}: English and Kiswahili versions differ, carry the logo and escape customer text`, () => {
      const en = buildEmail(kind, 'en', samples[kind] as never, 'https://photoasms.example');
      const sw = buildEmail(kind, 'sw', samples[kind] as never, 'https://photoasms.example');
      expect(en.subject).not.toBe(sw.subject);
      expect(en.body.join(' ')).not.toBe(sw.body.join(' '));
      const html = renderEmailHtml(en, 'en', 'PHOTOASMS', 'https://photoasms.example');
      expect(html).toContain('/brand/PHOTOASMS_logo_horizontal_transparent_light-bg.png');
      expect(html).toContain('#01326A');
      expect(html).not.toContain('<b>la</b>');
      expect(renderEmailHtml(sw, 'sw', 'PHOTOASMS', 'https://photoasms.example')).toContain('lang="sw"');
    });
  }
  it('uses the configured brand name, not a fixed one', () => {
    expect(buildEmail('welcome', 'en', samples.welcome, 'https://x', 'NEWNAME').subject).toBe('Welcome to NEWNAME');
  });
});
