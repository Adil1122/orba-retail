import { Controller, Inject } from '@nestjs/common';
import { NextResponse } from 'next/server';
import {
  formatExceptionResponse,
  parseJsonBody,
} from '../common/http-exception.filter.js';
import { CategoriesService } from './categories.service.js';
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
} from './dto/stock.dto.js';
import { InventoryOpsService } from './inventory-ops.service.js';
import { LabelsService } from './labels.service.js';
import { ProductsService } from './products.service.js';
import { PurchasesService } from './purchases.service.js';
import { StockContextGuard } from './stock-context.guard.js';

function okJson(data, status = 200) {
  return NextResponse.json(
    { ok: true, data },
    {
      status,
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
    }
  );
}

export class StockController {
  constructor(
    stockContextGuard,
    productsService,
    categoriesService,
    inventoryOpsService,
    purchasesService,
    labelsService
  ) {
    this.guard = stockContextGuard;
    this.products = productsService;
    this.categories = categoriesService;
    this.ops = inventoryOpsService;
    this.purchases = purchasesService;
    this.labels = labelsService;
  }

  async _run(request, options, handler) {
    try {
      const ctx = await this.guard.resolveContext(request, options);
      const data = await handler(ctx);
      return okJson(data, options.status || 200);
    } catch (err) {
      return formatExceptionResponse(err);
    }
  }

  // Overview
  getOverview(request) {
    return this._run(request, {}, (ctx) => this.products.getOverview(ctx));
  }

  // Products
  listProducts(request) {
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

  createProduct(request) {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateCreateProductDto(body);
      return this.products.createProduct(ctx, dto);
    });
  }

  getProductDetail(request, productId) {
    return this._run(request, {}, (ctx) => {
      const id = validateUuid(productId, 'productId');
      return this.products.getProductDetail(ctx, id);
    });
  }

  updateProduct(request, productId) {
    return this._run(request, { requireWrite: true }, async (ctx) => {
      const id = validateUuid(productId, 'productId');
      const body = await parseJsonBody(request);
      const dto = validateUpdateProductDto(body);
      return this.products.updateProduct(ctx, id, dto);
    });
  }

  archiveProduct(request, productId) {
    return this._run(request, { requireWrite: true }, (ctx) => {
      const id = validateUuid(productId, 'productId');
      return this.products.archiveProduct(ctx, id);
    });
  }

  restoreProduct(request, productId) {
    return this._run(request, { requireWrite: true }, (ctx) => {
      const id = validateUuid(productId, 'productId');
      return this.products.restoreProduct(ctx, id);
    });
  }

  updateProductVariants(request, productId) {
    return this._run(request, { requireWrite: true }, async (ctx) => {
      const id = validateUuid(productId, 'productId');
      const body = await parseJsonBody(request);
      const dto = validateUpdateVariantsDto(body);
      return this.products.updateProductVariants(ctx, id, dto);
    });
  }

  // Categories
  listCategories(request) {
    return this._run(request, {}, (ctx) => {
      const sp = request.nextUrl?.searchParams || new URL(request.url).searchParams;
      return this.categories.listCategories(ctx, {
        includeArchived: sp.get('includeArchived') === 'true',
      });
    });
  }

  createCategory(request) {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateCategoryDto(body);
      return this.categories.createCategory(ctx, dto);
    });
  }

  updateCategory(request, categoryId) {
    return this._run(request, { requireWrite: true }, async (ctx) => {
      const id = validateUuid(categoryId, 'categoryId');
      const body = await parseJsonBody(request);
      const dto = validateCategoryDto(body, { isUpdate: true });
      return this.categories.updateCategory(ctx, id, dto);
    });
  }

  archiveCategory(request, categoryId) {
    return this._run(request, { requireWrite: true }, (ctx) => {
      const id = validateUuid(categoryId, 'categoryId');
      return this.categories.archiveCategory(ctx, id);
    });
  }

  assignCategoryProducts(request) {
    return this._run(request, { requireWrite: true }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateAssignCategoryDto(body);
      return this.categories.assignProducts(ctx, dto);
    });
  }

  // Sizes
  listSizeSets(request) {
    return this._run(request, {}, (ctx) => this.ops.listSizeSets(ctx));
  }

  createSizeSet(request) {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateSizeSetDto(body);
      return this.ops.createSizeSet(ctx, dto);
    });
  }

  // Receive Stock
  listReceipts(request) {
    return this._run(request, {}, (ctx) => {
      const sp = request.nextUrl?.searchParams || new URL(request.url).searchParams;
      return this.ops.listReceipts(ctx, { limit: sp.get('limit') || 30 });
    });
  }

  receiveStock(request) {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateReceiveStockDto(body);
      return this.ops.receiveStock(ctx, dto);
    });
  }

  // Stock Operations
  adjustStock(request) {
    return this._run(request, { requireWrite: true }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateAdjustmentDto(body);
      return this.ops.adjustStock(ctx, dto);
    });
  }

  listMovements(request) {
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

  listStockCounts(request) {
    return this._run(request, {}, (ctx) => this.ops.listStockCounts(ctx));
  }

  createStockCount(request) {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateStockCountDto(body);
      return this.ops.createStockCount(ctx, dto);
    });
  }

  listTransfers(request) {
    return this._run(request, {}, (ctx) => this.ops.listTransfers(ctx));
  }

  createTransfer(request) {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateTransferDto(body);
      return this.ops.createTransfer(ctx, dto);
    });
  }

  listReservationsAndQuarantine(request) {
    return this._run(request, {}, (ctx) => this.ops.listReservationsAndQuarantine(ctx));
  }

  // Suppliers & Purchase Orders
  listSuppliers(request) {
    return this._run(request, {}, (ctx) => this.purchases.listSuppliers(ctx));
  }

  createSupplier(request) {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateSupplierDto(body);
      return this.purchases.createSupplier(ctx, dto);
    });
  }

  listPurchaseOrders(request) {
    return this._run(request, {}, (ctx) => {
      const sp = request.nextUrl?.searchParams || new URL(request.url).searchParams;
      return this.purchases.listPurchaseOrders(ctx, { status: sp.get('status') || 'all' });
    });
  }

  createPurchaseOrder(request) {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validatePurchaseOrderDto(body);
      return this.purchases.createPurchaseOrder(ctx, dto);
    });
  }

  getPurchaseOrder(request, poId) {
    return this._run(request, {}, (ctx) => {
      const id = validateUuid(poId, 'purchaseOrderId');
      return this.purchases.getPurchaseOrder(ctx, id);
    });
  }

  updatePurchaseOrder(request, poId) {
    return this._run(request, { requireWrite: true }, async (ctx) => {
      const id = validateUuid(poId, 'purchaseOrderId');
      const body = await parseJsonBody(request);
      return this.purchases.updatePurchaseOrderStatus(ctx, id, body?.status);
    });
  }

  // Barcodes & Labels
  listBarcodes(request) {
    return this._run(request, {}, (ctx) => {
      const sp = request.nextUrl?.searchParams || new URL(request.url).searchParams;
      return this.labels.listBarcodes(ctx, { q: sp.get('q') || '' });
    });
  }

  generateOrAssignBarcode(request) {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateBarcodeDto(body);
      return this.labels.generateOrAssignBarcode(ctx, dto);
    });
  }

  listLabelBatches(request) {
    return this._run(request, {}, (ctx) => {
      const sp = request.nextUrl?.searchParams || new URL(request.url).searchParams;
      return this.labels.listLabelBatches(ctx, { status: sp.get('status') || 'all' });
    });
  }

  createLabelBatch(request) {
    return this._run(request, { requireWrite: true, status: 201 }, async (ctx) => {
      const body = await parseJsonBody(request);
      const dto = validateCreateLabelBatchDto(body);
      return this.labels.createLabelBatch(ctx, dto);
    });
  }

  getLabelBatch(request, batchId) {
    return this._run(request, {}, (ctx) => {
      const id = validateUuid(batchId, 'labelBatchId');
      return this.labels.getLabelBatch(ctx, id);
    });
  }

  updateLabelBatch(request, batchId) {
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
