import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CategoriesService } from './categories.service';
import { InventoryOpsService } from './inventory-ops.service';
import { LabelsService } from './labels.service';
import { ProductsService } from './products.service';
import { PurchasesService } from './purchases.service';
import { StockContextGuard } from './stock-context.guard';
import { StockController } from './stock.controller';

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
