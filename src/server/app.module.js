import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { StockModule } from './stock/stock.module.js';

export class AppModule {}

Module({
  imports: [AuthModule, StockModule],
})(AppModule);
