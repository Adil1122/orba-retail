import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { BillsModule } from './bills/bills.module';
import { PrintersModule } from './printers/printers.module';
import { SellModule } from './sell/sell.module';
import { StockModule } from './stock/stock.module';

export class AppModule {}

Module({
  imports: [AuthModule, StockModule, SellModule, BillsModule, PrintersModule],
})(AppModule);
