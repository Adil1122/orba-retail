import { getStockController } from '@/server/nest-app.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const { id } = await context.params;
  const controller = await getStockController();
  return controller.getPurchaseOrder(request, id);
}

export async function PATCH(request, context) {
  const { id } = await context.params;
  const controller = await getStockController();
  return controller.updatePurchaseOrder(request, id);
}
