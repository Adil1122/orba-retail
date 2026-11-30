import type { NextRequest } from 'next/server';
import { getSellController } from '@/server/nest-app';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const controller = await getSellController();
  return controller.listCustomers(request);
}

export async function POST(request: NextRequest) {
  const controller = await getSellController();
  return controller.createCustomer(request);
}
