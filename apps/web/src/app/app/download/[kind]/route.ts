import { NextResponse, type NextRequest } from 'next/server';
import { contacts, documents, reports, senderIds } from '@photoasms/services';
import { currentPrincipal, errorMessage, getCtx } from '@/lib/server';

export const dynamic = 'force-dynamic';

function file(body: Buffer | string, name: string, type: string) {
  return new NextResponse(new Uint8Array(typeof body === 'string' ? Buffer.from(body) : body), {
    headers: { 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name.replace(/[^\w.-]/g, '_')}"`, 'Cache-Control': 'private, no-store' },
  });
}

const CSV = 'text/csv; charset=utf-8';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function range(sp: URLSearchParams) {
  const to = sp.get('to') ? new Date(`${sp.get('to')}T23:59:59+03:00`) : new Date();
  const from = sp.get('from') ? new Date(`${sp.get('from')}T00:00:00+03:00`) : new Date(to.getTime() - 30 * 864e5);
  return { from, to };
}

/** Customer downloads. Every service call checks the tenant, so ids from the URL cannot reach another account. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const p = await currentPrincipal();
  if (!p?.accountId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const ctx = getCtx();
  const sp = req.nextUrl.searchParams;
  const { kind } = await params;
  const xlsx = sp.get('format') === 'xlsx';
  try {
    switch (kind) {
      case 'messages':
        return file(await reports.exportMessages(ctx, p, { ...range(sp), campaignId: sp.get('campaignId') ?? undefined, format: xlsx ? 'xlsx' : 'csv' }), `messages.${xlsx ? 'xlsx' : 'csv'}`, xlsx ? XLSX : CSV);
      case 'transactions':
        return file(await reports.exportTransactions(ctx, p, { ...range(sp), format: xlsx ? 'xlsx' : 'csv' }), `transactions.${xlsx ? 'xlsx' : 'csv'}`, xlsx ? XLSX : CSV);
      case 'contacts':
        return file(await contacts.exportContacts(ctx, p, { groupId: sp.get('groupId') ?? undefined }), 'contacts.csv', CSV);
      case 'import-report': {
        const imp = await contacts.getImport(ctx, p, sp.get('id') ?? '');
        if (!imp.reportKey) return NextResponse.json({ error: 'not_ready' }, { status: 404 });
        return file(await ctx.storage.get(imp.reportKey), `import-report-${imp.id}.csv`, CSV);
      }
      case 'receipt':
        return file(await documents.receiptPdf(ctx, p, sp.get('id') ?? ''), `receipt-${sp.get('id')}.pdf`, 'application/pdf');
      case 'invoice':
        return file(await documents.invoicePdf(ctx, p, sp.get('id') ?? ''), `invoice-${sp.get('id')}.pdf`, 'application/pdf');
      case 'document': {
        const d = await senderIds.readDocument(ctx, p, sp.get('id') ?? '');
        return file(d.data, d.doc.filename, d.doc.mimeType);
      }
      case 'data-export': {
        const r = await ctx.db.dataRequest.findFirst({ where: { id: sp.get('id') ?? '', accountId: p.accountId, type: 'export', status: 'completed' } });
        if (!r?.resultKey || p.role !== 'owner') return NextResponse.json({ error: 'not_found' }, { status: 404 });
        return file(await ctx.storage.get(r.resultKey), 'photoasms-data-export.csv', CSV);
      }
      default:
        return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
  } catch (e) {
    return NextResponse.json({ error: errorMessage(e) }, { status: (e as { status?: number }).status ?? 500 });
  }
}
