import type { NextRequest } from 'next/server';
import { getBillsController } from '@/server/nest-app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const controller = await getBillsController();
  return controller.listBills(request);
}
