import type { NextRequest } from 'next/server';
import { getPrintersController } from '@/server/nest-app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const controller = await getPrintersController();
  return controller.listLabelTemplates(request);
}

export async function POST(request: NextRequest) {
  const controller = await getPrintersController();
  return controller.createLabelTemplate(request);
}
