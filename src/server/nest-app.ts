import 'reflect-metadata';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AuthController } from './auth/auth.controller';
import { BillsController } from './bills/bills.controller';
import { PrintersController } from './printers/printers.controller';
import { SellController } from './sell/sell.controller';
import { StockController } from './stock/stock.controller';

const CONTEXT_KEY = '__zyroServerlessNestAppContextPromise';

type GlobalWithNest = typeof globalThis & {
  [CONTEXT_KEY]?: Promise<INestApplicationContext> | null;
};

/**
 * Lazily initializes and caches a serverless NestJS ApplicationContext (DI container only,
 * no persistent HTTP/Express listener) so Next.js App Router API routes invoke NestJS
 * modules, controllers, services, and guards natively on Vercel Serverless Functions.
 */
export async function getNestContext(): Promise<INestApplicationContext> {
  const g = globalThis as GlobalWithNest;
  if (!g[CONTEXT_KEY]) {
    g[CONTEXT_KEY] = NestFactory.createApplicationContext(AppModule, {
      logger: false,
      abortOnError: false,
    }).catch((err: any) => {
      console.error('[NestBootstrap] Failed to initialize AppModule:', err?.message || err);
      g[CONTEXT_KEY] = null;
      throw err;
    });
  }
  return g[CONTEXT_KEY]!;
}

export async function getAuthController(): Promise<AuthController> {
  const ctx = await getNestContext();
  return ctx.get(AuthController);
}

export async function getStockController(): Promise<StockController> {
  const ctx = await getNestContext();
  return ctx.get(StockController);
}

export async function getSellController(): Promise<SellController> {
  const ctx = await getNestContext();
  return ctx.get(SellController);
}

export async function getBillsController(): Promise<BillsController> {
  const ctx = await getNestContext();
  return ctx.get(BillsController);
}

export async function getPrintersController(): Promise<PrintersController> {
  const ctx = await getNestContext();
  return ctx.get(PrintersController);
}
