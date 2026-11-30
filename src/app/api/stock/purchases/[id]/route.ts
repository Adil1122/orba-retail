import type { NextRequest } from 'next/server';
import { getStockController } from '@/server/nest-app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const controller = await getStockController();
  return controller.getPurchaseOrder(request, id);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const controller = await getStockController();
  return controller.updatePurchaseOrder(request, id);
}
