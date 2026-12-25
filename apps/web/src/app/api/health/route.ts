import { NextResponse } from 'next/server';
import { getCtx, getRedis } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const checks: Record<string, string> = {};
  try {
    await getCtx().db.$queryRaw`SELECT 1`;
    checks.database = 'ok';
  } catch {
    checks.database = 'down';
  }
  try {
    checks.redis = (await getRedis().ping()) === 'PONG' ? 'ok' : 'down';
  } catch {
    checks.redis = 'down';
  }
  const ok = Object.values(checks).every((v) => v === 'ok');
  return NextResponse.json({ status: ok ? 'ok' : 'degraded', service: 'web', checks }, { status: ok ? 200 : 503 });
}
