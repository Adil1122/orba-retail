import { getStockController } from '@/server/nest-app.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  const controller = await getStockController();
  return controller.listSizeSets(request);
}

export async function POST(request) {
  const controller = await getStockController();
  return controller.createSizeSet(request);
}
