import type { NextRequest } from 'next/server';
import { getAuthController } from '@/server/nest-app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const controller = await getAuthController();
  return controller.me(request);
}
