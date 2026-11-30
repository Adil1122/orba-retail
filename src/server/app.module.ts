import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { SellModule } from './sell/sell.module';
import { StockModule } from './stock/stock.module';

export class AppModule {}

Module({
  imports: [AuthModule, StockModule, SellModule],
})(AppModule);
