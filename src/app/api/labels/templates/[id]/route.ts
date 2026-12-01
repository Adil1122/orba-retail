import type { NextRequest } from 'next/server';
import { getPrintersController } from '@/server/nest-app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  const controller = await getPrintersController();
  return controller.updateLabelTemplate(request, params?.id);
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  const controller = await getPrintersController();
  return controller.deleteLabelTemplate(request, params?.id);
}
