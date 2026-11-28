import { getStockController } from '@/server/nest-app.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PUT(request, context) {
  const { id } = await context.params;
  const controller = await getStockController();
  return controller.updateProductVariants(request, id);
}
