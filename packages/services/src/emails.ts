import type { Ctx } from './context';
import { escapeHtml, notifyEmail } from './notify';
import { getSetting } from './settings';

/**
 * Branded transactional email templates in English and Kiswahili (master prompt section 3).
 * Each template gives a subject, plain-text body and an optional call-to-action link; `renderEmailHtml`
 * wraps them in the PHOTOASMS layout. Kiswahili needs native-speaker review.
 */
export type EmailKind = 'otp' | 'welcome' | 'password_reset' | 'topup_receipt' | 'low_balance' | 'sender_id_decision' | 'campaign_finished' | 'invoice_ready' | 'automation_failed';

export type EmailData = {
  otp: { code: string; minutes: number };
  welcome: { name: string };
  password_reset: { link: string };
  topup_receipt: { amount: string; reference: string };
  low_balance: { account: string; amount: string };
  sender_id_decision: { name: string; network: string; approved: boolean; reason?: string };
  campaign_finished: { campaign: string; delivered: number; failed: number; cost: string; id: string };
  invoice_ready: { number: string; period: string; total: string };
  automation_failed: { name: string; lowBalance: boolean };
};

type Built = { subject: string; heading: string; body: string[]; cta?: { label: string; href: string } };

export function buildEmail<K extends EmailKind>(kind: K, locale: string, d: EmailData[K], appUrl: string, brand = 'PHOTOASMS'): Built {
  const sw = locale === 'sw';
  const L = (en: string, s: string) => (sw ? s : en);
  switch (kind) {
    case 'otp': {
      const x = d as EmailData['otp'];
      return { subject: L('Your verification code', 'Namba yako ya uthibitisho'), heading: x.code, body: [L(`Use this code to continue. It expires in ${x.minutes} minutes.`, `Tumia namba hii kuendelea. Inaisha baada ya dakika ${x.minutes}.`), L(`Never share it with anyone, including ${brand} staff.`, `Usimpe mtu yeyote, hata wafanyakazi wa ${brand}.`)] };
    }
    case 'welcome': {
      const x = d as EmailData['welcome'];
      return { subject: L(`Welcome to ${brand}`, `Karibu ${brand}`), heading: L(`Welcome, ${x.name}`, `Karibu, ${x.name}`), body: [L('Your account is ready. You have free test credit to send a first SMS to your own number.', 'Akaunti yako iko tayari. Una salio la bure la majaribio kutuma SMS ya kwanza kwa namba yako.'), L('Next: top up your wallet and request your own sender ID.', 'Hatua inayofuata: ongeza salio na uombe jina lako la mtumaji.')], cta: { label: L('Send your first SMS', 'Tuma SMS yako ya kwanza'), href: `${appUrl}/app/send` } };
    }
    case 'password_reset': {
      const x = d as EmailData['password_reset'];
      return { subject: L('Reset your password', 'Badilisha nenosiri'), heading: L('Reset your password', 'Badilisha nenosiri'), body: [L('Open the link below within 1 hour to choose a new password.', 'Fungua kiungo hapa chini ndani ya saa 1 kuchagua nenosiri jipya.'), L('If you did not ask for this, ignore this email. Your password stays the same.', 'Kama hukuomba hili, puuza barua hii. Nenosiri lako halitabadilika.')], cta: { label: L('Choose a new password', 'Chagua nenosiri jipya'), href: x.link } };
    }
    case 'topup_receipt': {
      const x = d as EmailData['topup_receipt'];
      return { subject: L('Payment received', 'Malipo yamepokelewa'), heading: x.amount, body: [L(`We received your payment of ${x.amount} (Ref ${x.reference}). Your wallet has been credited. Thank you!`, `Tumepokea malipo yako ya ${x.amount} (Kumb. ${x.reference}). Pochi yako imeongezewa salio. Asante!`), L('You can download the receipt from your wallet page.', 'Unaweza kupakua risiti kwenye ukurasa wa pochi.')], cta: { label: L('Open wallet', 'Fungua pochi'), href: `${appUrl}/app/wallet` } };
    }
    case 'low_balance': {
      const x = d as EmailData['low_balance'];
      return { subject: L('Low balance', 'Salio linakaribia kuisha'), heading: x.amount, body: [L(`Your ${x.account} balance is ${x.amount}. Top up so your messages keep sending.`, `Salio lako la ${x.account} limebaki ${x.amount}. Ongeza salio ili ujumbe wako usisimame.`)], cta: { label: L('Top up now', 'Ongeza salio sasa'), href: `${appUrl}/app/wallet` } };
    }
    case 'sender_id_decision': {
      const x = d as EmailData['sender_id_decision'];
      return {
        subject: L('Sender ID update', 'Taarifa ya jina la mtumaji'),
        heading: `${x.name} · ${x.network}`,
        body: [x.approved ? L(`Sender ID "${x.name}" is approved for ${x.network}. Messages to ${x.network} numbers will now show this name.`, `Jina la mtumaji "${x.name}" limekubaliwa kwa ${x.network}. Jumbe kwa namba za ${x.network} sasa zitaonyesha jina hili.`) : L(`Sender ID "${x.name}" was rejected for ${x.network}: ${x.reason ?? ''}`, `Jina la mtumaji "${x.name}" limekataliwa kwa ${x.network}: ${x.reason ?? ''}`)],
        cta: { label: L('View sender IDs', 'Tazama majina ya mtumaji'), href: `${appUrl}/app/sender-ids` },
      };
    }
    case 'campaign_finished': {
      const x = d as EmailData['campaign_finished'];
      return { subject: L(`Campaign finished: ${x.campaign}`, `Kampeni imekamilika: ${x.campaign}`), heading: x.campaign, body: [L(`Delivered: ${x.delivered.toLocaleString('en')}. Failed: ${x.failed.toLocaleString('en')}. Cost: ${x.cost}.`, `Zimefika: ${x.delivered.toLocaleString('en')}. Zimeshindwa: ${x.failed.toLocaleString('en')}. Gharama: ${x.cost}.`), L('Delivery reports can still arrive for a few hours and update these numbers.', 'Ripoti za ufikishaji bado zinaweza kufika kwa saa chache na kubadilisha takwimu hizi.')], cta: { label: L('View campaign', 'Tazama kampeni'), href: `${appUrl}/app/campaigns/${x.id}` } };
    }
    case 'invoice_ready': {
      const x = d as EmailData['invoice_ready'];
      return { subject: L(`Invoice ${x.number} is ready`, `Ankara ${x.number} iko tayari`), heading: x.number, body: [L(`Your invoice for ${x.period} is ready. Total: ${x.total} including VAT.`, `Ankara yako ya ${x.period} iko tayari. Jumla: ${x.total} pamoja na VAT.`)], cta: { label: L('Download invoice', 'Pakua ankara'), href: `${appUrl}/app/wallet` } };
    }
    case 'automation_failed': {
      const x = d as EmailData['automation_failed'];
      return {
        subject: L(`Automatic message not sent: ${x.name}`, `Ujumbe wa kujirudia haukutumwa: ${x.name}`),
        heading: x.name,
        body: [
          x.lowBalance ? L('Today’s automatic message was not sent because your balance is too low. Top up so the next one goes out.', 'Ujumbe wa leo haukutumwa kwa sababu salio lako halitoshi. Ongeza salio ili ujumbe ujao utumwe.') : L('Today’s automatic message was not sent. Open the page below to see the reason.', 'Ujumbe wa leo haukutumwa. Fungua ukurasa hapa chini kuona sababu.'),
        ],
        cta: { label: L('View automatic messages', 'Tazama jumbe za kujirudia'), href: `${appUrl}/app/automations` },
      };
    }
  }
  throw new Error(`Unknown email kind ${String(kind)}`);
}

/** PHOTOASMS email layout: table-based inline styles so it renders in common mail apps. */
export function renderEmailHtml(b: Built, locale: string, brand: string, appUrl: string): string {
  const sw = locale === 'sw';
  const p = b.body.map((t) => `<p style="margin:0 0 12px;font-size:16px;line-height:24px;color:#111827">${escapeHtml(t)}</p>`).join('');
  const cta = b.cta ? `<p style="margin:20px 0 8px"><a href="${escapeHtml(b.cta.href)}" style="display:inline-block;background:#C2410C;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px">${escapeHtml(b.cta.label)}</a></p>` : '';
  return `<!doctype html><html lang="${sw ? 'sw' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(b.subject)}</title></head>
<body style="margin:0;background:#F1F5F9;font-family:Inter,Segoe UI,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F5F9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #E2E8F0">
<tr><td style="padding:20px 24px;border-bottom:4px solid #FD6A03"><img src="${escapeHtml(appUrl)}/brand/PHOTOASMS_logo_horizontal_transparent_light-bg.png" alt="${escapeHtml(brand)}" width="160" style="display:block;border:0"></td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:28px;color:#01326A">${escapeHtml(b.heading)}</h1>
${p}${cta}
</td></tr>
<tr><td style="padding:16px 24px;background:#F8FAFC;font-size:12px;line-height:18px;color:#4B5563">${escapeHtml(brand)} · ${sw ? 'SMS kwa wingi Tanzania' : 'Bulk SMS in Tanzania'} · <a href="${escapeHtml(appUrl)}/support" style="color:#01326A">${sw ? 'Msaada' : 'Support'}</a><br>${sw ? `Umepokea barua hii kwa sababu una akaunti ya ${escapeHtml(brand)}.` : `You received this email because you have a ${escapeHtml(brand)} account.`}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Builds and sends one branded email. Never throws (see notifyEmail). */
export async function sendBrandedEmail<K extends EmailKind>(ctx: Ctx, to: string, kind: K, locale: string, data: EmailData[K]): Promise<boolean> {
  const brand = await getSetting(ctx, 'brandName');
  const b = buildEmail(kind, locale, data, ctx.config.appUrl, brand);
  const text = [b.heading, '', ...b.body, ...(b.cta ? ['', `${b.cta.label}: ${b.cta.href}`] : [])].join('\n');
  return notifyEmail(ctx, to, b.subject, text, renderEmailHtml(b, locale, brand, ctx.config.appUrl));
}
