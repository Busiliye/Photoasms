import { NextResponse, type NextRequest } from 'next/server';
import { senderIds } from '@photoasms/services';
import { currentPrincipal, errorMessage, getCtx } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Staff view of an uploaded document (decrypted on the fly, never cached). */
export async function GET(req: NextRequest) {
  const p = await currentPrincipal();
  if (!p?.staffRole) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try {
    const d = await senderIds.readDocument(getCtx(), p, req.nextUrl.searchParams.get('id') ?? '');
    return new NextResponse(new Uint8Array(d.data), { headers: { 'Content-Type': d.doc.mimeType, 'Content-Disposition': `inline; filename="${d.doc.filename.replace(/[^\w.-]/g, '_')}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
  } catch (e) {
    return NextResponse.json({ error: errorMessage(e) }, { status: 404 });
  }
}
