import type { NextRequest } from 'next/server';
import { getAuthController } from '@/server/nest-app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const controller = await getAuthController();
  return controller.verifyForgotPasswordOtp(request);
}
