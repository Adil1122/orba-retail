import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SellModule } from '../sell/sell.module';
import { PrintersController } from './printers.controller';
import { PrintersService } from './printers.service';

export class PrintersModule {}

Module({
  imports: [AuthModule, SellModule],
  controllers: [PrintersController],
  providers: [PrintersService],
  exports: [PrintersService],
})(PrintersModule);
