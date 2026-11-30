import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { StockModule } from '../stock/stock.module';
import { SellContextGuard } from './sell-context.guard';
import { SellController } from './sell.controller';
import { SellService } from './sell.service';

export class SellModule {}

Module({
  imports: [AuthModule, StockModule],
  controllers: [SellController],
  providers: [SellContextGuard, SellService],
  exports: [SellContextGuard, SellService],
})(SellModule);
