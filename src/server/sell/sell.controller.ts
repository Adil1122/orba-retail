import { Controller, Inject } from '@nestjs/common';
import { NextResponse, type NextRequest } from 'next/server';
import {
  formatExceptionResponse,
  parseJsonBody,
} from '../common/http-exception.filter';
import {
  validateCompleteSaleDto,
  validateCreateCustomerDto,
  validateHoldBillDto,
} from './dto/sell.dto';
import { SellContextGuard } from './sell-context.guard';
import { SellService } from './sell.service';

function jsonOk(data: unknown, status = 200): NextResponse {
  return NextResponse.json(
    { ok: true, data },
    {
      status,
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
    }
  );
}

const handleControllerError = formatExceptionResponse;
const readJsonBody = parseJsonBody;

function getSearchParamsObject(request: NextRequest): Record<string, string> {
  const sp = request?.nextUrl?.searchParams;
  if (!sp) return {};
  const obj: Record<string, string> = {};
  for (const [k, v] of sp.entries()) {
    obj[k] = v;
  }
  return obj;
}

export class SellController {
  private readonly guard: SellContextGuard;
  private readonly sellService: SellService;

  constructor(sellContextGuard: SellContextGuard, sellService: SellService) {
    this.guard = sellContextGuard;
    this.sellService = sellService;
  }

  async getBootstrap(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const data = await this.sellService.getBootstrap(ctx);
      return jsonOk(data);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async listProducts(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const data = await this.sellService.listProducts(ctx, getSearchParamsObject(request));
      return jsonOk(data);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async getProduct(request: NextRequest, productId: string): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const data = await this.sellService.getProduct(ctx, productId);
      return jsonOk(data);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async getVariantStock(request: NextRequest, variantId: string): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const data = await this.sellService.getVariantStock(ctx, variantId);
      return jsonOk(data);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async lookupBarcode(request: NextRequest, code: string): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const data = await this.sellService.lookupBarcode(ctx, code);
      return jsonOk(data);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async listCategories(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const data = await this.sellService.listCategories(ctx);
      return jsonOk(data);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async listCustomers(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const data = await this.sellService.listCustomers(ctx, getSearchParamsObject(request));
      return jsonOk(data);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async createCustomer(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const body = await readJsonBody(request);
      const dto = validateCreateCustomerDto(body);
      const data = await this.sellService.createCustomer(ctx, dto);
      return jsonOk(data, 201);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async listHeldBills(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const data = await this.sellService.listHeldBills(ctx);
      return jsonOk(data);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async holdBill(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const body = await readJsonBody(request);
      const dto = validateHoldBillDto(body);
      const data = await this.sellService.holdBill(ctx, dto);
      return jsonOk(data, 201);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async restoreHeldBill(request: NextRequest, id: string): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const data = await this.sellService.restoreHeldBill(ctx, id);
      return jsonOk(data);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async discardHeldBill(request: NextRequest, id: string): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const data = await this.sellService.discardHeldBill(ctx, id);
      return jsonOk(data);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async completeSale(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const body = await readJsonBody(request);
      const dto = validateCompleteSaleDto(body);
      const data = await this.sellService.completeSale(ctx, dto);
      return jsonOk(data, 201);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async listSales(request: NextRequest): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const data = await this.sellService.listSales(ctx, getSearchParamsObject(request));
      return jsonOk(data);
    } catch (error) {
      return handleControllerError(error);
    }
  }

  async getSale(request: NextRequest, id: string): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, { requireSell: true });
      const data = await this.sellService.getSale(ctx, id);
      return jsonOk(data);
    } catch (error) {
      return handleControllerError(error);
    }
  }
}

Controller('sell')(SellController);
Inject(SellContextGuard)(SellController, undefined, 0);
Inject(SellService)(SellController, undefined, 1);
