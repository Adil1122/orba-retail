import type { NextRequest } from 'next/server';
import { getSellController } from '@/server/nest-app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const params = await context.params;
  const controller = await getSellController();
  return controller.lookupBarcode(request, decodeURIComponent(params?.code || ''));
}
