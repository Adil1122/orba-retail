import type { NextRequest } from 'next/server';
import { getStockController } from '@/server/nest-app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const controller = await getStockController();
  return controller.listStockCounts(request);
}

export async function POST(request: NextRequest) {
  const controller = await getStockController();
  return controller.createStockCount(request);
}
