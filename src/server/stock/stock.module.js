import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CategoriesService } from './categories.service.js';
import { InventoryOpsService } from './inventory-ops.service.js';
import { LabelsService } from './labels.service.js';
import { ProductsService } from './products.service.js';
import { PurchasesService } from './purchases.service.js';
import { StockContextGuard } from './stock-context.guard.js';
import { StockController } from './stock.controller.js';

export class StockModule {}

Module({
  imports: [AuthModule],
  controllers: [StockController],
  providers: [
    StockContextGuard,
    CategoriesService,
    ProductsService,
    InventoryOpsService,
    PurchasesService,
    LabelsService,
  ],
  exports: [
    StockContextGuard,
    CategoriesService,
    ProductsService,
    InventoryOpsService,
    PurchasesService,
    LabelsService,
  ],
})(StockModule);
