import type { NextRequest } from 'next/server';
import { getSellController } from '@/server/nest-app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  const controller = await getSellController();
  return controller.discardHeldBill(request, params?.id);
}
