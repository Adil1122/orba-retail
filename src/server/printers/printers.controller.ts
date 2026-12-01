import { Controller, Inject } from '@nestjs/common';
import { NextResponse, type NextRequest } from 'next/server';
import { formatExceptionResponse, parseJsonBody } from '../common/http-exception.filter';
import { SellContextGuard } from '../sell/sell-context.guard';
import {
  validateLogPrintJobDto,
  validateReceiptSettingsDto,
  validateSaveLabelTemplateDto,
  validateSavePrinterDto,
} from './dto/printers.dto';
import { PrintersService } from './printers.service';

function jsonOk(data: unknown, status = 200): NextResponse {
  return NextResponse.json(
    { ok: true, data },
    {
      status,
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
    }
  );
}

export class PrintersController {
  private readonly guard: SellContextGuard;
  private readonly printersService: PrintersService;

  constructor(sellContextGuard: SellContextGuard, printersService: PrintersService) {
    this.guard = sellContextGuard;
    this.printersService = printersService;
  }

  async getBootstrap(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: false });
      const data = await this.printersService.getBootstrap(ctx);
      return jsonOk(data);
    } catch (error) {
      return formatExceptionResponse(error);
    }
  }

  async createPrinter(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: false });
      const body = await parseJsonBody(request);
      const dto = validateSavePrinterDto(body);
      const data = await this.printersService.createPrinter(ctx, dto);
      return jsonOk(data, 201);
    } catch (error) {
      return formatExceptionResponse(error);
    }
  }

  async updatePrinter(request: NextRequest, id: string): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: false });
      const body = await parseJsonBody(request);
      const data = await this.printersService.updatePrinter(ctx, id, body);
      return jsonOk(data);
    } catch (error) {
      return formatExceptionResponse(error);
    }
  }

  async deletePrinter(request: NextRequest, id: string): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: false });
      const data = await this.printersService.deletePrinter(ctx, id);
      return jsonOk(data);
    } catch (error) {
      return formatExceptionResponse(error);
    }
  }

  async updateReceiptSettings(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: false });
      const body = await parseJsonBody(request);
      const dto = validateReceiptSettingsDto(body);
      const data = await this.printersService.updateReceiptSettings(ctx, dto);
      return jsonOk(data);
    } catch (error) {
      return formatExceptionResponse(error);
    }
  }

  async listLabelTemplates(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: false });
      const data = await this.printersService.listLabelTemplates(ctx);
      return jsonOk(data);
    } catch (error) {
      return formatExceptionResponse(error);
    }
  }

  async createLabelTemplate(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: false });
      const body = await parseJsonBody(request);
      const dto = validateSaveLabelTemplateDto(body);
      const data = await this.printersService.saveLabelTemplate(ctx, dto);
      return jsonOk(data, 201);
    } catch (error) {
      return formatExceptionResponse(error);
    }
  }

  async updateLabelTemplate(request: NextRequest, id: string): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: false });
      const body = await parseJsonBody(request);
      const dto = validateSaveLabelTemplateDto(body);
      const data = await this.printersService.saveLabelTemplate(ctx, dto, id);
      return jsonOk(data);
    } catch (error) {
      return formatExceptionResponse(error);
    }
  }

  async deleteLabelTemplate(request: NextRequest, id: string): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: false });
      const data = await this.printersService.deleteLabelTemplate(ctx, id);
      return jsonOk(data);
    } catch (error) {
      return formatExceptionResponse(error);
    }
  }

  async logPrintJob(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: false });
      const body = await parseJsonBody(request);
      const dto = validateLogPrintJobDto(body);
      const data = await this.printersService.logPrintJob(ctx, dto);
      return jsonOk(data, 201);
    } catch (error) {
      return formatExceptionResponse(error);
    }
  }
}

Controller('printers')(PrintersController);
Inject(SellContextGuard)(PrintersController, undefined, 0);
Inject(PrintersService)(PrintersController, undefined, 1);
