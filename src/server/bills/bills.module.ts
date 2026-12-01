import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SellModule } from '../sell/sell.module';
import { BillsController } from './bills.controller';
import { BillsService } from './bills.service';

export class BillsModule {}

Module({
  imports: [AuthModule, SellModule],
  controllers: [BillsController],
  providers: [BillsService],
  exports: [BillsService],
})(BillsModule);
