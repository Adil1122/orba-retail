import type { NextRequest } from 'next/server';
import { getBillsController } from '@/server/nest-app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  const controller = await getBillsController();
  return controller.getBillDetail(request, params?.id);
}
