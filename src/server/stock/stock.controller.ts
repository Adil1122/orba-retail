import { Controller, Inject } from '@nestjs/common';
import { NextResponse, type NextRequest } from 'next/server';
import {
  formatExceptionResponse,
  parseJsonBody,
} from '../common/http-exception.filter';
import { CategoriesService } from './categories.service';
import {
  validateAdjustmentDto,
  validateAssignCategoryDto,
  validateBarcodeDto,
  validateCategoryDto,
  validateCreateLabelBatchDto,
  validateCreateProductDto,
  validatePurchaseOrderDto,
  validateReceiveStockDto,
  validateSizeSetDto,
  validateStockCountDto,
  validateSupplierDto,
  validateTransferDto,
  validateUpdateLabelBatchDto,
  validateUpdateProductDto,
  validateUpdateVariantsDto,
  validateUuid,
} from './dto/stock.dto';
import { InventoryOpsService } from './inventory-ops.service';
import { LabelsService } from './labels.service';
import { ProductsService } from './products.service';
import { PurchasesService } from './purchases.service';
import {
  StockContextGuard,
  type StockContext,
  type StockContextOptions,
} from './stock-context.guard';

interface RunOptions extends StockContextOptions {
  status?: number;
}

function okJson(data: unknown, status = 200): NextResponse {
  return NextResponse.json(
    { ok: true, data },
    {
      status,
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
    }
  );
}

export class StockController {
  private readonly guard: StockContextGuard;
  private readonly products: ProductsService;
  private readonly categories: CategoriesService;
  private readonly ops: InventoryOpsService;
  private readonly purchases: PurchasesService;
  private readonly labels: LabelsService;

  constructor(
    stockContextGuard: StockContextGuard,
    productsService: ProductsService,
    categoriesService: CategoriesService,
    inventoryOpsService: InventoryOpsService,
    purchasesService: PurchasesService,
    labelsService: LabelsService
  ) {
    this.guard = stockContextGuard;
    this.products = productsService;
    this.categories = categoriesService;
    this.ops = inventoryOpsService;
    this.purchases = purchasesService;
    this.labels = labelsService;
  }

  async _run(
    request: NextRequest,
    options: RunOptions,
    handler: (ctx: StockContext) => Promise<unknown> | unknown
  ): Promise<NextResponse> {
    try {
      const ctx = await this.guard.resolveContext(request, options);
      const data = await handler(ctx);
      return okJson(data, options.status || 200);
    } catch (err) {
      return formatExceptionResponse(err);
    }
  }

  // Overview
  getOverview(request: NextRequest): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => this.products.getOverview(ctx));
  }

  // Products
  listProducts(request: NextRequest): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => {
      const sp = request.nextUrl?.searchParams || new URL(request.url).searchParams;
      return this.products.listProducts(ctx, {
        status: sp.get('status') || 'active',
        productType: sp.get('productType') || 'all',
        department: sp.get('department') || 'all',
        categoryId: sp.get('categoryId') || null,
        health: sp.get('health') || 'all',
        sort: sp.get('sort') || 'catalogue',
        q: sp.get('q') || '',
        page: sp.get('page') || 1,
        limit: sp.get('limit') || 24,
      });
    });
  }

  createProduct(request: NextRequest): Promise<NextResponse> {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateCreateProductDto(body);
      return this.products.createProduct(ctx, dto);
    });
  }

  getProductDetail(request: NextRequest, productId: string): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => {
      const id = validateUuid(productId, 'productId');
      return this.products.getProductDetail(ctx, id);
    });
  }

  updateProduct(request: NextRequest, productId: string): Promise<NextResponse> {
    return this._run(request, { requireWrite: true }, async (ctx) => {
      const id = validateUuid(productId, 'productId');
      const body = await parseJsonBody(request);
      const dto = validateUpdateProductDto(body);
      return this.products.updateProduct(ctx, id, dto);
    });
  }

  archiveProduct(request: NextRequest, productId: string): Promise<NextResponse> {
    return this._run(request, { requireWrite: true }, (ctx) => {
      const id = validateUuid(productId, 'productId');
      return this.products.archiveProduct(ctx, id);
    });
  }

  restoreProduct(request: NextRequest, productId: string): Promise<NextResponse> {
    return this._run(request, { requireWrite: true }, (ctx) => {
      const id = validateUuid(productId, 'productId');
      return this.products.restoreProduct(ctx, id);
    });
  }

  updateProductVariants(request: NextRequest, productId: string): Promise<NextResponse> {
    return this._run(request, { requireWrite: true }, async (ctx) => {
      const id = validateUuid(productId, 'productId');
      const body = await parseJsonBody(request);
      const dto = validateUpdateVariantsDto(body);
      return this.products.updateProductVariants(ctx, id, dto);
    });
  }

  // Categories
  listCategories(request: NextRequest): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => {
      const sp = request.nextUrl?.searchParams || new URL(request.url).searchParams;
      return this.categories.listCategories(ctx, {
        includeArchived: sp.get('includeArchived') === 'true',
      });
    });
  }

  createCategory(request: NextRequest): Promise<NextResponse> {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateCategoryDto(body);
      return this.categories.createCategory(ctx, dto);
    });
  }

  updateCategory(request: NextRequest, categoryId: string): Promise<NextResponse> {
    return this._run(request, { requireWrite: true }, async (ctx) => {
      const id = validateUuid(categoryId, 'categoryId');
      const body = await parseJsonBody(request);
      const dto = validateCategoryDto(body, { isUpdate: true });
      return this.categories.updateCategory(ctx, id, dto);
    });
  }

  archiveCategory(request: NextRequest, categoryId: string): Promise<NextResponse> {
    return this._run(request, { requireWrite: true }, (ctx) => {
      const id = validateUuid(categoryId, 'categoryId');
      return this.categories.archiveCategory(ctx, id);
    });
  }

  assignCategoryProducts(request: NextRequest): Promise<NextResponse> {
    return this._run(request, { requireWrite: true }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateAssignCategoryDto(body);
      return this.categories.assignProducts(ctx, dto);
    });
  }

  // Sizes
  listSizeSets(request: NextRequest): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => this.ops.listSizeSets(ctx));
  }

  createSizeSet(request: NextRequest): Promise<NextResponse> {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateSizeSetDto(body);
      return this.ops.createSizeSet(ctx, dto);
    });
  }

  // Receive Stock
  listReceipts(request: NextRequest): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => {
      const sp = request.nextUrl?.searchParams || new URL(request.url).searchParams;
      return this.ops.listReceipts(ctx, { limit: Number(sp.get('limit')) || 30 });
    });
  }

  receiveStock(request: NextRequest): Promise<NextResponse> {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateReceiveStockDto(body);
      return this.ops.receiveStock(ctx, dto);
    });
  }

  // Stock Operations
  adjustStock(request: NextRequest): Promise<NextResponse> {
    return this._run(request, { requireWrite: true }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateAdjustmentDto(body);
      return this.ops.adjustStock(ctx, dto);
    });
  }

  listMovements(request: NextRequest): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => {
      const sp = request.nextUrl?.searchParams || new URL(request.url).searchParams;
      return this.ops.listMovements(ctx, {
        productId: sp.get('productId') || null,
        variantId: sp.get('variantId') || null,
        movementType: sp.get('movementType') || 'all',
        limit: sp.get('limit') || 60,
      });
    });
  }

  listStockCounts(request: NextRequest): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => this.ops.listStockCounts(ctx));
  }

  createStockCount(request: NextRequest): Promise<NextResponse> {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateStockCountDto(body);
      return this.ops.createStockCount(ctx, dto);
    });
  }

  listTransfers(request: NextRequest): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => this.ops.listTransfers(ctx));
  }

  createTransfer(request: NextRequest): Promise<NextResponse> {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateTransferDto(body);
      return this.ops.createTransfer(ctx, dto);
    });
  }

  listReservationsAndQuarantine(request: NextRequest): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => this.ops.listReservationsAndQuarantine(ctx));
  }

  // Suppliers & Purchase Orders
  listSuppliers(request: NextRequest): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => this.purchases.listSuppliers(ctx));
  }

  createSupplier(request: NextRequest): Promise<NextResponse> {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateSupplierDto(body);
      return this.purchases.createSupplier(ctx, dto);
    });
  }

  listPurchaseOrders(request: NextRequest): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => {
      const sp = request.nextUrl?.searchParams || new URL(request.url).searchParams;
      return this.purchases.listPurchaseOrders(ctx, { status: sp.get('status') || 'all' });
    });
  }

  createPurchaseOrder(request: NextRequest): Promise<NextResponse> {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validatePurchaseOrderDto(body);
      return this.purchases.createPurchaseOrder(ctx, dto);
    });
  }

  getPurchaseOrder(request: NextRequest, poId: string): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => {
      const id = validateUuid(poId, 'purchaseOrderId');
      return this.purchases.getPurchaseOrder(ctx, id);
    });
  }

  updatePurchaseOrder(request: NextRequest, poId: string): Promise<NextResponse> {
    return this._run(request, { requireWrite: true }, async (ctx) => {
      const id = validateUuid(poId, 'purchaseOrderId');
      const body = await parseJsonBody(request);
      return this.purchases.updatePurchaseOrderStatus(ctx, id, body?.status);
    });
  }

  // Barcodes & Labels
  listBarcodes(request: NextRequest): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => {
      const sp = request.nextUrl?.searchParams || new URL(request.url).searchParams;
      return this.labels.listBarcodes(ctx, { q: sp.get('q') || '' });
    });
  }

  generateOrAssignBarcode(request: NextRequest): Promise<NextResponse> {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateBarcodeDto(body);
      return this.labels.generateOrAssignBarcode(ctx, dto);
    });
  }

  listLabelBatches(request: NextRequest): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => {
      const sp = request.nextUrl?.searchParams || new URL(request.url).searchParams;
      return this.labels.listLabelBatches(ctx, { status: sp.get('status') || 'all' });
    });
  }

  createLabelBatch(request: NextRequest): Promise<NextResponse> {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateCreateLabelBatchDto(body);
      return this.labels.createLabelBatch(ctx, dto);
    });
  }

  getLabelBatch(request: NextRequest, batchId: string): Promise<NextResponse> {
    return this._run(request, {}, (ctx) => {
      const id = validateUuid(batchId, 'labelBatchId');
      return this.labels.getLabelBatch(ctx, id);
    });
  }

  updateLabelBatch(request: NextRequest, batchId: string): Promise<NextResponse> {
    return this._run(request, { requireWrite: true }, async (ctx) => {
      const id = validateUuid(batchId, 'labelBatchId');
      const body = await parseJsonBody(request);
      const dto = validateUpdateLabelBatchDto(body);
      return this.labels.updateLabelBatch(ctx, id, dto);
    });
  }
}

Controller('stock')(StockController);
Inject(StockContextGuard)(StockController, undefined, 0);
Inject(ProductsService)(StockController, undefined, 1);
Inject(CategoriesService)(StockController, undefined, 2);
Inject(InventoryOpsService)(StockController, undefined, 3);
Inject(PurchasesService)(StockController, undefined, 4);
Inject(LabelsService)(StockController, undefined, 5);
