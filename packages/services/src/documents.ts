import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { formatMoney, money, type Currency } from '@photoasms/core';
import { now, type Ctx } from './context';
import { requireRole, tenant, type Principal } from './access';
import { notFound } from './errors';
import { getSetting } from './settings';
import { sendBrandedEmail } from './emails';

const NAVY = rgb(1 / 255, 50 / 255, 106 / 255);
const ORANGE = rgb(194 / 255, 65 / 255, 12 / 255);
const GREY = rgb(0.3, 0.33, 0.38);
// Works from the repo root, from any app folder (apps/web, apps/api) and inside the Docker image.
const LOGO_CANDIDATES = [process.env.BRAND_DIR, path.resolve(process.cwd(), 'brand'), path.resolve(process.cwd(), '../../brand')].filter(Boolean).map((d) => path.join(d!, 'PHOTOASMS_logo_pdf.png'));
async function readLogo(): Promise<Buffer> {
  for (const f of LOGO_CANDIDATES) {
    try {
      return await readFile(f);
    } catch {
      /* try next */
    }
  }
  throw new Error('logo not found');
}

/** pdf-lib standard fonts only encode WinAnsi; replace anything else so a customer name never breaks a PDF. */
const safe = (s: string) => s.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');

async function base(title: string) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]); // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  try {
    const png = await pdf.embedPng(await readLogo());
    const w = 170;
    page.drawImage(png, { x: 40, y: 842 - 40 - (png.height * w) / png.width, width: w, height: (png.height * w) / png.width });
  } catch {
    page.drawText('PHOTOASMS', { x: 40, y: 790, size: 20, font: bold, color: NAVY });
  }
  page.drawText(safe(title), { x: 380, y: 790, size: 18, font: bold, color: NAVY });
  page.drawRectangle({ x: 40, y: 760, width: 515, height: 2, color: ORANGE });
  return { pdf, page, font, bold };
}

function text(page: PDFPage, font: PDFFont, s: string, x: number, y: number, size = 10, color = rgb(0.07, 0.09, 0.15)) {
  page.drawText(safe(s), { x, y, size, font, color });
}

async function companyBlock(ctx: Ctx, page: PDFPage, font: PDFFont, bold: PDFFont, y: number) {
  const c = (await getSetting(ctx, 'company')) as Record<string, string>;
  text(page, bold, c.legalName ?? '', 40, y, 10);
  [c.address, `TIN: ${c.tin}   VRN: ${c.vrn}`, `${c.email}   ${c.phone}`].forEach((l, i) => text(page, font, l ?? '', 40, y - 14 * (i + 1), 9, GREY));
  return c;
}

const fmt = (micros: bigint, cur: Currency, kind: 'balance' | 'rate' = 'balance') => formatMoney(money(micros, cur), kind);

/** Payment receipt PDF (mobile money or bank transfer). */
export async function receiptPdf(ctx: Ctx, p: Principal, paymentId: string): Promise<Buffer> {
  const pay = await ctx.db.payment.findFirst({ where: { id: paymentId, ...(p.staffRole ? {} : { accountId: tenant(p) }) }, include: { account: true } });
  if (!pay || pay.status === 'pending' || pay.status === 'failed') throw notFound('Receipt');
  const { pdf, page, font, bold } = await base('RECEIPT');
  await companyBlock(ctx, page, font, bold, 730);
  text(page, bold, 'Received from', 330, 730);
  text(page, font, pay.account.name, 330, 716);
  if (pay.account.tin) text(page, font, `TIN: ${pay.account.tin}`, 330, 702, 9, GREY);
  const rows: [string, string][] = [
    ['Receipt number', pay.reference],
    ['Date', pay.updatedAt.toISOString().slice(0, 10)],
    ['Method', pay.method === 'bank_transfer' ? `Bank transfer (${pay.bankRef ?? ''})` : `Mobile money (${pay.payerMsisdn ?? ''})`],
    ['Provider reference', pay.providerRef ?? '-'],
    ['Amount', fmt(pay.amountMicros, pay.currency)],
    ...(pay.refundedMicros > 0n ? ([['Refunded', fmt(pay.refundedMicros, pay.currency)]] as [string, string][]) : []),
  ];
  rows.forEach(([k, v], i) => {
    text(page, font, k, 40, 640 - i * 22, 10, GREY);
    text(page, i === 4 ? bold : font, v, 220, 640 - i * 22, i === 4 ? 13 : 10);
  });
  text(page, font, 'Prepaid SMS credit. Thank you for your payment.', 40, 470, 9, GREY);
  return Buffer.from(await pdf.save());
}

/** Generates (or returns) the invoice for one account and month. Numbers are sequential per year. */
export async function generateMonthlyInvoice(ctx: Ctx, accountId: string, year: number, month: number) {
  const periodStart = new Date(Date.UTC(year, month - 1, 1, -3)); // month start in EAT
  const periodEnd = new Date(Date.UTC(year, month, 1, -3));
  const existing = await ctx.db.invoice.findFirst({ where: { accountId, periodStart } });
  if (existing) return existing;
  const account = await ctx.db.account.findUniqueOrThrow({ where: { id: accountId } });
  // Only captured (charged) messages belong on the invoice: refunded ones are excluded via their ledger settlement.
  const captured = await ctx.db.$queryRaw<{ network: string | null; micros: bigint; segments: bigint; n: bigint }[]>`
    SELECT m.network::text AS network, COALESCE(SUM(m."priceMicros"),0)::bigint AS micros, COALESCE(SUM(m.segments),0)::bigint AS segments, COUNT(*)::bigint AS n
    FROM "Message" m JOIN "LedgerTransaction" t ON t."idempotencyKey" = 'msg-settle:' || m.id
    WHERE m."accountId" = ${accountId} AND t.kind = 'capture' AND t."createdAt" >= ${periodStart} AND t."createdAt" < ${periodEnd}
    GROUP BY m.network`;
  const lines = captured.map((c) => ({ description: `SMS ${c.network ?? 'other'}`, messages: Number(c.n), segments: Number(c.segments), amountMicros: c.micros.toString() }));
  const subtotal = captured.reduce((a, c) => a + c.micros, 0n);
  const vatRateBp = await getSetting(ctx, 'vatRateBp');
  const vat = (subtotal * BigInt(vatRateBp)) / 10000n;
  const company = await getSetting(ctx, 'company');
  const inv = await ctx.db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('invoice-sequence'))`;
    const last = await tx.invoice.findFirst({ where: { year }, orderBy: { sequence: 'desc' } });
    const sequence = (last?.sequence ?? 0) + 1;
    return tx.invoice.create({ data: { accountId, number: `PA-${year}-${String(sequence).padStart(5, '0')}`, year, sequence, periodStart, periodEnd, subtotalMicros: subtotal, vatRateBp, vatMicros: vat, totalMicros: subtotal + vat, currency: account.walletCurrency, lines, companySnapshot: company as never } });
  });
  const owner = await ctx.db.membership.findFirst({ where: { accountId, role: 'owner' }, include: { user: true } });
  if (owner?.user.email && inv.totalMicros > 0n) {
    const period = `${year}-${String(month).padStart(2, '0')}`;
    await sendBrandedEmail(ctx, owner.user.email, 'invoice_ready', account.locale, { number: inv.number, period, total: formatMoney(money(inv.totalMicros, inv.currency)) });
  }
  return inv;
}

/** Worker job on the 1st of each month: invoices for every account with usage last month. */
export async function generateAllInvoices(ctx: Ctx, at = now(ctx)) {
  const eat = new Date(at.getTime() + 3 * 3600_000);
  const year = eat.getUTCMonth() === 0 ? eat.getUTCFullYear() - 1 : eat.getUTCFullYear();
  const month = eat.getUTCMonth() === 0 ? 12 : eat.getUTCMonth();
  const accounts = await ctx.db.account.findMany({ select: { id: true } });
  let n = 0;
  for (const a of accounts) {
    const inv = await generateMonthlyInvoice(ctx, a.id, year, month);
    if (inv.subtotalMicros > 0n) n++;
  }
  return { invoices: n, year, month };
}

export async function listInvoices(ctx: Ctx, p: Principal) {
  return ctx.db.invoice.findMany({ where: { accountId: tenant(p) }, orderBy: [{ year: 'desc' }, { sequence: 'desc' }] });
}

export async function invoicePdf(ctx: Ctx, p: Principal, invoiceId: string): Promise<Buffer> {
  const inv = await ctx.db.invoice.findFirst({ where: { id: invoiceId, ...(p.staffRole ? {} : { accountId: requireRole(p, ['owner', 'manager']) }) }, include: { account: true } });
  if (!inv) throw notFound('Invoice');
  const { pdf, page, font, bold } = await base('TAX INVOICE');
  const c = inv.companySnapshot as Record<string, string>;
  text(page, bold, c.legalName ?? '', 40, 730);
  [c.address, `TIN: ${c.tin}   VRN: ${c.vrn}`, `${c.email}   ${c.phone}`].forEach((l, i) => text(page, font, l ?? '', 40, 716 - i * 14, 9, GREY));
  text(page, bold, 'Bill to', 330, 730);
  text(page, font, inv.account.name, 330, 716);
  if (inv.account.tin) text(page, font, `TIN: ${inv.account.tin}`, 330, 702, 9, GREY);
  text(page, font, `Invoice number: ${inv.number}`, 330, 680, 10);
  text(page, font, `Period: ${new Date(inv.periodStart.getTime() + 3 * 3600_000).toISOString().slice(0, 7)}`, 330, 666, 10);
  text(page, font, `Issued: ${inv.createdAt.toISOString().slice(0, 10)}`, 330, 652, 10);
  let y = 610;
  page.drawRectangle({ x: 40, y: y - 6, width: 515, height: 22, color: rgb(232 / 255, 238 / 255, 246 / 255) });
  ['Description', 'Messages', 'Segments', 'Amount'].forEach((h, i) => text(page, bold, h, [48, 280, 370, 460][i]!, y, 10, NAVY));
  y -= 26;
  for (const l of inv.lines as { description: string; messages: number; segments: number; amountMicros: string }[]) {
    text(page, font, l.description, 48, y);
    text(page, font, String(l.messages), 280, y);
    text(page, font, String(l.segments), 370, y);
    text(page, font, fmt(BigInt(l.amountMicros), inv.currency), 460, y);
    y -= 18;
  }
  y -= 10;
  const totals: [string, string][] = [
    ['Subtotal (excl. VAT)', fmt(inv.subtotalMicros, inv.currency)],
    [`VAT ${(inv.vatRateBp / 100).toFixed(2)}%`, fmt(inv.vatMicros, inv.currency)],
    ['Total', fmt(inv.totalMicros, inv.currency)],
  ];
  totals.forEach(([k, v], i) => {
    text(page, i === 2 ? bold : font, k, 330, y - i * 18);
    text(page, i === 2 ? bold : font, v, 460, y - i * 18);
  });
  text(page, font, 'VAT rate is a platform setting: confirm with your accountant. Usage was prepaid from your wallet.', 40, 80, 8, GREY);
  return Buffer.from(await pdf.save());
}
