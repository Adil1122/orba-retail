import type { NextRequest } from 'next/server';
import { getPrintersController } from '@/server/nest-app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PUT(request: NextRequest) {
  const controller = await getPrintersController();
  return controller.updateReceiptSettings(request);
}
