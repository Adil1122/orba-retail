import { Controller, Inject } from '@nestjs/common';
import { NextResponse, type NextRequest } from 'next/server';
import { formatExceptionResponse, parseJsonBody } from '../common/http-exception.filter';
import { SellContextGuard } from '../sell/sell-context.guard';
import { BillsService } from './bills.service';
import { parseListBillsQuery, validateRecordBillPaymentDto } from './dto/bills.dto';

function jsonOk(data: unknown, status = 200): NextResponse {
  return NextResponse.json(
    { ok: true, data },
    {
      status,
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
    }
  );
}

function getSearchParamsObject(request: NextRequest): Record<string, string> {
  const sp = request?.nextUrl?.searchParams;
  if (!sp) return {};
  const obj: Record<string, string> = {};
  for (const [k, v] of sp.entries()) {
    obj[k] = v;
  }
  return obj;
}

export class BillsController {
  private readonly guard: SellContextGuard;
  private readonly billsService: BillsService;

  constructor(sellContextGuard: SellContextGuard, billsService: BillsService) {
    this.guard = sellContextGuard;
    this.billsService = billsService;
  }

  async listBills(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const query = parseListBillsQuery(getSearchParamsObject(request));
      const data = await this.billsService.listBills(ctx, query);
      return jsonOk(data);
    } catch (error) {
      return formatExceptionResponse(error);
    }
  }

  async getBillDetail(request: NextRequest, billId: string): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const data = await this.billsService.getBillDetail(ctx, billId);
      return jsonOk(data);
    } catch (error) {
      return formatExceptionResponse(error);
    }
  }

  async recordPayment(request: NextRequest, billId: string): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const body = await parseJsonBody(request);
      const dto = validateRecordBillPaymentDto(body);
      const data = await this.billsService.recordPayment(ctx, billId, dto);
      return jsonOk(data, 201);
    } catch (error) {
      return formatExceptionResponse(error);
    }
  }
}

Controller('bills')(BillsController);
Inject(SellContextGuard)(BillsController, undefined, 0);
Inject(BillsService)(BillsController, undefined, 1);
