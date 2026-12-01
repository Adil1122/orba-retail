import { BadRequestException } from '@nestjs/common';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRODUCT_TYPES = new Set(['shoe', 'bag', 'shoe_care']);
const DEPARTMENTS = new Set(['men', 'women', 'kids', 'bags', 'shoe_care', 'unisex', 'general']);
const ADJUST_OPS = new Set([
  'add',
  'deduct',
  'set',
  'quarantine',
  'release_quarantine',
  'writeoff_quarantine',
  'reserve',
  'release_reserve',
]);
const PAYMENT_METHODS = new Set(['cash', 'bank', 'credit', 'easypaisa', 'jazzcash', 'card', 'other']);
const SAFE_URL_RE = /^(https?:\/\/|\/assets\/|\/images\/|data:image\/(png|jpeg|jpg|webp);base64,)/i;

export type ProductType = 'shoe' | 'bag' | 'shoe_care';

export interface CreateProductVariantDto {
  sku: string | null;
  colourName: string | null;
  sizeName: string;
  variantName: string;
  barcode: string | null;
  costPrice: number;
  sellingPrice: number;
  salePrice: number | null;
  openingQty: number;
  reorderLevel: number;
  metadata: Record<string, any>;
}

export interface CreateProductDto {
  productType: ProductType;
  name: string;
  sku: string | null;
  brand: string | null;
  description: string | null;
  categoryId: string | null;
  subcategoryId: string | null;
  department: string;
  costPrice: number;
  sellingPrice: number;
  salePrice: number | null;
  imageUrl: string | null;
  sizeSystem: string | null;
  sizes: string[];
  coreSizes: string[];
  retailProfile: Record<string, any>;
  variants: CreateProductVariantDto[];
  createPendingLabels: boolean;
  branchId: string | null;
}

export interface UpdateProductDto {
  name?: string;
  sku?: string;
  brand?: string | null;
  description?: string | null;
  categoryId?: string | null;
  subcategoryId?: string | null;
  department?: string;
  costPrice?: number;
  sellingPrice?: number;
  salePrice?: number | null;
  sizeSystem?: string | null;
  sizes?: string[];
  coreSizes?: string[];
  imageUrl?: string | null;
  retailProfile?: Record<string, any>;
  applyPricesToVariants?: boolean;
}

export interface UpdateVariantsDto {
  addVariants: Array<{
    colourName: string | null;
    sizeName: string;
    costPrice?: number;
    sellingPrice?: number;
    reorderLevel: number;
  }>;
  updateVariants: Array<{
    id: string;
    colourName?: string | null;
    sizeName?: string;
    costPrice?: number;
    sellingPrice?: number;
    salePrice?: number | null;
    reorderLevel?: number;
  }>;
  removeVariantIds: string[];
}

export interface CategoryDto {
  name?: string;
  parentId?: string | null;
  categoryType?: string;
  department?: string;
  sortOrder?: number;
  archived?: boolean;
}

export interface AssignCategoryDto {
  productIds: string[];
  categoryId: string | null;
  subcategoryId: string | null;
}

export interface ReceiveStockItemDto {
  variantId: string;
  quantity: number;
  unitCost: number;
  purchaseOrderItemId: string | null;
}

export interface ReceiveStockDto {
  branchId: string | null;
  supplierId: string | null;
  supplierName: string | null;
  purchaseOrderId: string | null;
  supplierInvoiceNumber: string | null;
  paymentMethod: string;
  paidAmount: number;
  notes: string | null;
  createLabelBatch: boolean;
  items: ReceiveStockItemDto[];
}

export interface AdjustmentDto {
  branchId: string | null;
  variantId: string;
  operation: string;
  quantity: number;
  reason: string;
  referenceType: string | null;
}

export interface StockCountDto {
  branchId: string | null;
  scopeMode: string;
  notes: string | null;
  commitNow: boolean;
  items: Array<{
    variantId: string;
    countedQty: number;
    notes: string | null;
  }>;
}

export interface TransferDto {
  fromBranchId: string | null;
  toBranchId: string;
  notes: string | null;
  items: Array<{
    variantId: string;
    quantity: number;
  }>;
}

export interface SupplierDto {
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  address: string | null;
  paymentTermsDays: number;
  notes: string | null;
}

export interface PurchaseOrderDto {
  branchId: string | null;
  supplierId: string | null;
  supplierName: string | null;
  expectedDeliveryDate: string | null;
  notes: string | null;
  items: Array<{
    variantId: string;
    quantityOrdered: number;
    unitCost: number;
  }>;
}

export interface BarcodeDto {
  variantId: string;
  barcode: string | null;
  barcodeType: string;
  makePrimary: boolean;
}

export interface CreateLabelBatchDto {
  branchId: string | null;
  sourceType: string;
  mediaSize: string;
  dpi: number;
  notes: string | null;
  items: Array<{
    variantId: string;
    requestedQty: number;
  }>;
}

export interface UpdateLabelBatchDto {
  action: string;
  itemIds: string[] | null;
  itemCounts: Array<{ itemId: string; goodCopies: number }> | null;
}

export interface SizeSetDto {
  name: string;
  productType: ProductType;
  department: string;
  sizeSystem: string;
  sizes: string[];
  coreSizes: string[];
}

export function sanitizeStr(raw: unknown, maxLen = 160): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function validateUuid(val: unknown, fieldName?: string, opts?: { required?: true }): string;
export function validateUuid(val: unknown, fieldName: string, opts: { required: false }): string | null;
export function validateUuid(
  val: unknown,
  fieldName = 'id',
  { required = true }: { required?: boolean } = {}
): string | null {
  const s = sanitizeStr(val, 64);
  if (!s) {
    if (required) {
      throw new BadRequestException({
        code: 'INVALID_UUID',
        message: `Missing or invalid ${fieldName}.`,
      });
    }
    return null;
  }
  if (!UUID_RE.test(s)) {
    throw new BadRequestException({
      code: 'INVALID_UUID',
      message: `Invalid ${fieldName} format.`,
    });
  }
  return s;
}

export function toNonNegativeNumber(val: unknown, fieldName = 'value', fallback = 0): number {
  if (val === undefined || val === null || val === '') return fallback;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) {
    throw new BadRequestException({
      code: 'INVALID_NUMBER',
      message: `${fieldName} must be a non-negative number.`,
    });
  }
  return Math.round(n * 100) / 100;
}

export function toNonNegativeInt(val: unknown, fieldName = 'quantity', fallback = 0): number {
  if (val === undefined || val === null || val === '') return fallback;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
    throw new BadRequestException({
      code: 'INVALID_INTEGER',
      message: `${fieldName} must be a non-negative whole number.`,
    });
  }
  return n;
}

export function sanitizeImageUrl(raw: unknown): string | null {
  const s = sanitizeStr(raw, 2000);
  if (!s) return null;
  if (!SAFE_URL_RE.test(s)) {
    throw new BadRequestException({
      code: 'INVALID_IMAGE_URL',
      message: 'Image URL must start with https://, http://, or a valid image data URI.',
    });
  }
  return s;
}

export function normalizeProductType(raw: unknown): ProductType {
  const s = sanitizeStr(raw, 32).toLowerCase();
  if (s === 'shoes' || s === 'footwear') return 'shoe';
  if (s === 'bags') return 'bag';
  if (s === 'shoecare' || s === 'care' || s === 'accessories') return 'shoe_care';
  if (PRODUCT_TYPES.has(s)) return s as ProductType;
  throw new BadRequestException({
    code: 'INVALID_PRODUCT_TYPE',
    message: 'Product type must be shoe, bag, or shoe_care.',
  });
}

export function normalizeDepartment(raw: unknown, productType: string): string {
  const s = sanitizeStr(raw, 32).toLowerCase();
  if (s === 'ladies') return 'women';
  if (DEPARTMENTS.has(s)) return s;
  if (productType === 'bag') return 'bags';
  if (productType === 'shoe_care') return 'shoe_care';
  return 'men';
}

export function validateCreateProductDto(body: any): CreateProductDto {
  const productType = normalizeProductType(body?.productType || body?.product_kind || 'shoe');
  const name = sanitizeStr(body?.name, 140);
  if (name.length < 2) {
    throw new BadRequestException({
      code: 'INVALID_PRODUCT_NAME',
      message: 'Enter a product name (at least 2 characters).',
    });
  }

  const sku = sanitizeStr(body?.sku || body?.articleNo || body?.article, 64).toUpperCase();
  const brand = sanitizeStr(body?.brand, 80) || null;
  const description = sanitizeStr(body?.description, 1000) || null;
  const categoryId = validateUuid(body?.categoryId, 'categoryId', { required: false });
  const subcategoryId = validateUuid(body?.subcategoryId, 'subcategoryId', { required: false });
  const department = normalizeDepartment(body?.department, productType);
  const costPrice = toNonNegativeNumber(body?.costPrice ?? body?.baseCostPrice, 'Cost price', 0);
  const sellingPrice = toNonNegativeNumber(
    body?.sellingPrice ?? body?.baseSellingPrice ?? body?.price,
    'Selling price',
    0
  );
  if (sellingPrice <= 0) {
    throw new BadRequestException({
      code: 'INVALID_PRICE',
      message: 'Selling price must be greater than 0.',
    });
  }
  const salePriceRaw = body?.salePrice;
  const salePrice =
    salePriceRaw !== undefined && salePriceRaw !== null && salePriceRaw !== '' && Number(salePriceRaw) > 0
      ? toNonNegativeNumber(salePriceRaw, 'Sale price', 0)
      : null;

  const imageUrl = sanitizeImageUrl(body?.imageUrl);
  const sizeSystem =
    productType === 'shoe'
      ? sanitizeStr(body?.sizeSystem || 'EU', 24)
      : productType === 'bag'
        ? sanitizeStr(body?.sizeSystem || 'BAG', 24)
        : null;

  const sizes: string[] = Array.isArray(body?.sizes)
    ? [...new Set<string>(body.sizes.map((s: unknown) => sanitizeStr(s, 24)).filter(Boolean))]
    : [];
  const coreSizes: string[] = Array.isArray(body?.coreSizes)
    ? [...new Set<string>(body.coreSizes.map((s: unknown) => sanitizeStr(s, 24)).filter(Boolean))]
    : [];
  const colors: string[] = Array.isArray(body?.colors)
    ? [...new Set<string>(body.colors.map((c: unknown) => sanitizeStr(c, 48)).filter(Boolean))]
    : [];

  const retailProfile: Record<string, any> =
    body?.retailProfile && typeof body.retailProfile === 'object' && !Array.isArray(body.retailProfile)
      ? body.retailProfile
      : {};

  // Parse explicit variants array if supplied
  const rawVariants = Array.isArray(body?.variants) ? body.variants : [];
  const variants: CreateProductVariantDto[] = [];

  if (rawVariants.length > 0) {
    if (rawVariants.length > 250) {
      throw new BadRequestException({
        code: 'TOO_MANY_VARIANTS',
        message: 'A single product cannot exceed 250 variants.',
      });
    }
    for (const v of rawVariants) {
      const colourName = sanitizeStr(v?.colourName ?? v?.color ?? '', 48) || null;
      const sizeName =
        productType === 'shoe_care'
          ? sanitizeStr(v?.packagingLabel ?? v?.sizeName ?? v?.size ?? 'Standard', 48)
          : sanitizeStr(v?.sizeName ?? v?.size ?? 'One Size', 32);
      const vSku = sanitizeStr(v?.sku, 72).toUpperCase() || null;
      const barcode = sanitizeStr(v?.barcode, 64) || null;
      const vCost = toNonNegativeNumber(v?.costPrice ?? costPrice, 'Variant cost price', costPrice);
      const vSell = toNonNegativeNumber(
        v?.sellingPrice ?? sellingPrice,
        'Variant selling price',
        sellingPrice
      );
      const vSale =
        v?.salePrice !== undefined && v?.salePrice !== null && v?.salePrice !== '' && Number(v.salePrice) > 0
          ? toNonNegativeNumber(v.salePrice, 'Variant sale price', 0)
          : salePrice;
      const openingQty = toNonNegativeInt(v?.openingQty ?? v?.qty ?? 0, 'Opening stock', 0);
      const reorderLevel = toNonNegativeInt(v?.reorderLevel ?? 2, 'Reorder level', 2);
      variants.push({
        sku: vSku,
        colourName,
        sizeName,
        variantName:
          sanitizeStr(v?.variantName, 120) ||
          [colourName, sizeName].filter(Boolean).join(' · ') ||
          'Default',
        barcode,
        costPrice: vCost,
        sellingPrice: vSell,
        salePrice: vSale,
        openingQty,
        reorderLevel,
        metadata: v?.metadata && typeof v.metadata === 'object' ? v.metadata : {},
      });
    }
  } else {
    // Auto-build variants from product type rules
    if (productType === 'shoe') {
      const useColors = colors.length > 0 ? colors : ['Black'];
      const useSizes = sizes.length > 0 ? sizes : ['40', '41', '42', '43', '44'];
      const qtyMap = body?.openingQtyMap && typeof body.openingQtyMap === 'object' ? body.openingQtyMap : {};
      for (const col of useColors) {
        for (const sz of useSizes) {
          const mapKey = `${col}::${sz}`;
          const openingQty = toNonNegativeInt(
            qtyMap[mapKey] ?? qtyMap[sz] ?? body?.defaultOpeningQty ?? 0,
            `Opening stock (${col} ${sz})`,
            0
          );
          variants.push({
            sku: null,
            colourName: col,
            sizeName: sz,
            variantName: `${col} · ${sz}`,
            barcode: null,
            costPrice,
            sellingPrice,
            salePrice,
            openingQty,
            reorderLevel: toNonNegativeInt(body?.reorderLevel ?? 2, 'Reorder level', 2),
            metadata: {},
          });
        }
      }
    } else if (productType === 'bag') {
      const useColors = colors.length > 0 ? colors : ['Black'];
      const useSizes = sizes.length > 0 ? sizes : ['One Size'];
      const qtyMap = body?.openingQtyMap && typeof body.openingQtyMap === 'object' ? body.openingQtyMap : {};
      for (const col of useColors) {
        for (const sz of useSizes) {
          const mapKey = `${col}::${sz}`;
          const openingQty = toNonNegativeInt(
            qtyMap[mapKey] ?? qtyMap[col] ?? body?.openingQty ?? 0,
            `Opening stock (${col} ${sz})`,
            0
          );
          variants.push({
            sku: null,
            colourName: col,
            sizeName: sz,
            variantName: sz === 'One Size' ? col : `${col} · ${sz}`,
            barcode: null,
            costPrice,
            sellingPrice,
            salePrice,
            openingQty,
            reorderLevel: toNonNegativeInt(body?.reorderLevel ?? 2, 'Reorder level', 2),
            metadata: {
              material: sanitizeStr(body?.material || retailProfile.material, 80) || null,
              dimensions: sanitizeStr(body?.dimensions || retailProfile.dimensions, 80) || null,
            },
          });
        }
      }
    } else {
      // Shoe Care — single or packaging variant, never forced into shoe size matrix
      const packagingLabel =
        sanitizeStr(body?.packagingLabel || body?.volume || body?.weight || 'Standard Pack', 64) ||
        'Standard Pack';
      variants.push({
        sku: null,
        colourName: sanitizeStr(body?.colourName || body?.color, 48) || null,
        sizeName: packagingLabel,
        variantName: packagingLabel,
        barcode: sanitizeStr(body?.barcode, 64) || null,
        costPrice,
        sellingPrice,
        salePrice,
        openingQty: toNonNegativeInt(body?.openingQty ?? 0, 'Opening stock', 0),
        reorderLevel: toNonNegativeInt(body?.reorderLevel ?? 3, 'Reorder level', 3),
        metadata: {
          careType: sanitizeStr(body?.careType || retailProfile.careType, 64) || null,
          packagingLabel,
        },
      });
    }
  }

  return {
    productType,
    name,
    sku: sku || null,
    brand,
    description,
    categoryId,
    subcategoryId,
    department,
    costPrice,
    sellingPrice,
    salePrice,
    imageUrl,
    sizeSystem,
    sizes: productType === 'shoe_care' ? [] : sizes,
    coreSizes: productType === 'shoe' ? coreSizes : [],
    retailProfile: {
      ...retailProfile,
      material: sanitizeStr(body?.material ?? retailProfile.material, 80) || undefined,
      dimensions: sanitizeStr(body?.dimensions ?? retailProfile.dimensions, 80) || undefined,
      packagingLabel: sanitizeStr(body?.packagingLabel ?? retailProfile.packagingLabel, 80) || undefined,
      careType: sanitizeStr(body?.careType ?? retailProfile.careType, 64) || undefined,
      season: sanitizeStr(body?.season ?? retailProfile.season, 48) || undefined,
      soleType: sanitizeStr(body?.soleType ?? retailProfile.soleType, 64) || undefined,
    },
    variants,
    createPendingLabels: Boolean(body?.createPendingLabels ?? true),
    branchId: validateUuid(body?.branchId, 'branchId', { required: false }),
  };
}

export function validateUpdateProductDto(body: any): UpdateProductDto {
  const out: UpdateProductDto = {};
  if (body?.name !== undefined) {
    const name = sanitizeStr(body.name, 140);
    if (name.length < 2) {
      throw new BadRequestException({
        code: 'INVALID_PRODUCT_NAME',
        message: 'Product name must be at least 2 characters.',
      });
    }
    out.name = name;
  }
  if (body?.sku !== undefined) {
    out.sku = sanitizeStr(body.sku, 64).toUpperCase();
  }
  if (body?.brand !== undefined) out.brand = sanitizeStr(body.brand, 80) || null;
  if (body?.description !== undefined) out.description = sanitizeStr(body.description, 1000) || null;
  if (body?.categoryId !== undefined) {
    out.categoryId = validateUuid(body.categoryId, 'categoryId', { required: false });
  }
  if (body?.subcategoryId !== undefined) {
    out.subcategoryId = validateUuid(body.subcategoryId, 'subcategoryId', { required: false });
  }
  if (body?.department !== undefined) {
    out.department = sanitizeStr(body.department, 32).toLowerCase();
  }
  if (body?.costPrice !== undefined) {
    out.costPrice = toNonNegativeNumber(body.costPrice, 'Cost price', 0);
  }
  if (body?.sellingPrice !== undefined) {
    const sp = toNonNegativeNumber(body.sellingPrice, 'Selling price', 0);
    if (sp <= 0) {
      throw new BadRequestException({
        code: 'INVALID_PRICE',
        message: 'Selling price must be greater than 0.',
      });
    }
    out.sellingPrice = sp;
  }
  if (body?.salePrice !== undefined) {
    out.salePrice =
      body.salePrice === null || body.salePrice === '' || Number(body.salePrice) <= 0
        ? null
        : toNonNegativeNumber(body.salePrice, 'Sale price', 0);
  }
  if (body?.sizeSystem !== undefined) out.sizeSystem = sanitizeStr(body.sizeSystem, 24) || null;
  if (Array.isArray(body?.sizes)) {
    out.sizes = [...new Set<string>(body.sizes.map((s: unknown) => sanitizeStr(s, 24)).filter(Boolean))];
  }
  if (Array.isArray(body?.coreSizes)) {
    out.coreSizes = [...new Set<string>(body.coreSizes.map((s: unknown) => sanitizeStr(s, 24)).filter(Boolean))];
  }
  if (body?.imageUrl !== undefined) {
    out.imageUrl = body.imageUrl ? sanitizeImageUrl(body.imageUrl) : null;
  }
  if (body?.retailProfile && typeof body.retailProfile === 'object' && !Array.isArray(body.retailProfile)) {
    out.retailProfile = body.retailProfile;
  }
  if (body?.applyPricesToVariants !== undefined) {
    out.applyPricesToVariants = Boolean(body.applyPricesToVariants);
  }
  return out;
}

export function validateUpdateVariantsDto(body: any): UpdateVariantsDto {
  const addVariants = Array.isArray(body?.addVariants)
    ? body.addVariants.map((v: any) => ({
        colourName: sanitizeStr(v?.colourName ?? v?.color, 48) || null,
        sizeName: sanitizeStr(v?.sizeName ?? v?.size ?? 'One Size', 48),
        costPrice:
          v?.costPrice !== undefined ? toNonNegativeNumber(v.costPrice, 'Cost price', 0) : undefined,
        sellingPrice:
          v?.sellingPrice !== undefined
            ? toNonNegativeNumber(v.sellingPrice, 'Selling price', 0)
            : undefined,
        reorderLevel:
          v?.reorderLevel !== undefined ? toNonNegativeInt(v.reorderLevel, 'Reorder level', 2) : 2,
      }))
    : [];

  const updateVariants = Array.isArray(body?.updateVariants)
    ? body.updateVariants.map((v: any) => ({
        id: validateUuid(v?.id, 'variantId'),
        colourName:
          v?.colourName !== undefined ? sanitizeStr(v.colourName, 48) || null : undefined,
        sizeName: v?.sizeName !== undefined ? sanitizeStr(v.sizeName, 48) : undefined,
        costPrice:
          v?.costPrice !== undefined ? toNonNegativeNumber(v.costPrice, 'Cost price', 0) : undefined,
        sellingPrice:
          v?.sellingPrice !== undefined
            ? toNonNegativeNumber(v.sellingPrice, 'Selling price', 0)
            : undefined,
        salePrice:
          v?.salePrice !== undefined
            ? v.salePrice === null || v.salePrice === '' || Number(v.salePrice) <= 0
              ? null
              : toNonNegativeNumber(v.salePrice, 'Sale price', 0)
            : undefined,
        reorderLevel:
          v?.reorderLevel !== undefined
            ? toNonNegativeInt(v.reorderLevel, 'Reorder level', 2)
            : undefined,
      }))
    : [];

  const removeVariantIds = Array.isArray(body?.removeVariantIds)
    ? body.removeVariantIds.map((id: unknown) => validateUuid(id, 'removeVariantId'))
    : [];

  return { addVariants, updateVariants, removeVariantIds };
}

export function validateCategoryDto(
  body: any,
  { isUpdate = false }: { isUpdate?: boolean } = {}
): CategoryDto {
  const out: CategoryDto = {};
  if (!isUpdate || body?.name !== undefined) {
    const name = sanitizeStr(body?.name, 80);
    if (name.length < 2) {
      throw new BadRequestException({
        code: 'INVALID_CATEGORY_NAME',
        message: 'Category name must be at least 2 characters.',
      });
    }
    out.name = name;
  }
  if (body?.parentId !== undefined) {
    out.parentId = validateUuid(body.parentId, 'parentId', { required: false });
  }
  if (body?.categoryType !== undefined || !isUpdate) {
    const ct = sanitizeStr(body?.categoryType || 'footwear', 32).toLowerCase();
    out.categoryType = ['footwear', 'bags', 'shoe_care', 'general'].includes(ct) ? ct : 'footwear';
  }
  if (body?.department !== undefined || !isUpdate) {
    const dep = sanitizeStr(body?.department || '', 32).toLowerCase();
    out.department =
      dep ||
      (out.categoryType === 'bags'
        ? 'bags'
        : out.categoryType === 'shoe_care'
          ? 'shoe_care'
          : 'men');
  }
  if (body?.sortOrder !== undefined) {
    out.sortOrder = toNonNegativeInt(body.sortOrder, 'Sort order', 0);
  }
  if (body?.archived !== undefined) {
    out.archived = Boolean(body.archived);
  }
  return out;
}

export function validateAssignCategoryDto(body: any): AssignCategoryDto {
  const productIds: string[] = Array.isArray(body?.productIds)
    ? [...new Set<string>(body.productIds.map((id: unknown) => validateUuid(id, 'productId')))]
    : body?.productId
      ? [validateUuid(body.productId, 'productId')]
      : [];

  if (productIds.length === 0) {
    throw new BadRequestException({
      code: 'NO_PRODUCTS_SELECTED',
      message: 'Select at least one product to assign.',
    });
  }

  const categoryId = validateUuid(body?.categoryId, 'categoryId', { required: false });
  const subcategoryId = validateUuid(body?.subcategoryId, 'subcategoryId', { required: false });
  if (!categoryId && !subcategoryId) {
    throw new BadRequestException({
      code: 'CATEGORY_REQUIRED',
      message: 'Select a category or subcategory.',
    });
  }

  return { productIds, categoryId, subcategoryId };
}

export function validateReceiveStockDto(body: any): ReceiveStockDto {
  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) {
    throw new BadRequestException({
      code: 'EMPTY_RECEIPT',
      message: 'Add at least one variant with a positive quantity to receive stock.',
    });
  }

  const parsedItems: ReceiveStockItemDto[] = items.map((it: any) => {
    const variantId = validateUuid(it?.variantId, 'variantId');
    const quantity = toNonNegativeInt(it?.quantity ?? it?.qty, 'Quantity', 0);
    if (quantity <= 0) {
      throw new BadRequestException({
        code: 'INVALID_QUANTITY',
        message: 'Every received line must have a quantity greater than 0.',
      });
    }
    const unitCost = toNonNegativeNumber(it?.unitCost ?? it?.costPrice, 'Unit cost', 0);
    const purchaseOrderItemId = validateUuid(it?.purchaseOrderItemId, 'purchaseOrderItemId', {
      required: false,
    });
    return { variantId, quantity, unitCost, purchaseOrderItemId };
  });

  const paymentMethodRaw = sanitizeStr(body?.paymentMethod || 'credit', 24).toLowerCase();
  return {
    branchId: validateUuid(body?.branchId, 'branchId', { required: false }),
    supplierId: validateUuid(body?.supplierId, 'supplierId', { required: false }),
    supplierName: sanitizeStr(body?.supplierName, 120) || null,
    purchaseOrderId: validateUuid(body?.purchaseOrderId, 'purchaseOrderId', { required: false }),
    supplierInvoiceNumber: sanitizeStr(body?.supplierInvoiceNumber || body?.invoiceNumber, 64) || null,
    paymentMethod: PAYMENT_METHODS.has(paymentMethodRaw) ? paymentMethodRaw : 'credit',
    paidAmount: toNonNegativeNumber(body?.paidAmount, 'Paid amount', 0),
    notes: sanitizeStr(body?.notes, 500) || null,
    createLabelBatch: Boolean(body?.createLabelBatch ?? true),
    items: parsedItems,
  };
}

export function validateAdjustmentDto(body: any): AdjustmentDto {
  const variantId = validateUuid(body?.variantId, 'variantId');
  const operation = sanitizeStr(body?.operation, 32).toLowerCase();
  if (!ADJUST_OPS.has(operation)) {
    throw new BadRequestException({
      code: 'INVALID_OPERATION',
      message: `Unsupported stock operation: ${operation}.`,
    });
  }
  const quantity = toNonNegativeInt(body?.quantity ?? body?.qty, 'Quantity', 0);
  if (operation !== 'set' && quantity <= 0) {
    throw new BadRequestException({
      code: 'INVALID_QUANTITY',
      message: 'Quantity must be greater than 0.',
    });
  }
  const reason = sanitizeStr(body?.reason || body?.notes, 240);
  if (!reason) {
    throw new BadRequestException({
      code: 'REASON_REQUIRED',
      message: 'Provide a reason for this stock operation.',
    });
  }
  return {
    branchId: validateUuid(body?.branchId, 'branchId', { required: false }),
    variantId,
    operation,
    quantity,
    reason,
    referenceType: sanitizeStr(body?.referenceType, 48) || null,
  };
}

export function validateStockCountDto(body: any): StockCountDto {
  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) {
    throw new BadRequestException({
      code: 'EMPTY_STOCK_COUNT',
      message: 'Include at least one counted variant.',
    });
  }
  return {
    branchId: validateUuid(body?.branchId, 'branchId', { required: false }),
    scopeMode: sanitizeStr(body?.scopeMode || 'spot', 32).toLowerCase(),
    notes: sanitizeStr(body?.notes, 500) || null,
    commitNow: Boolean(body?.commitNow ?? true),
    items: items.map((it: any) => ({
      variantId: validateUuid(it?.variantId, 'variantId'),
      countedQty: toNonNegativeInt(it?.countedQty, 'Counted quantity', 0),
      notes: sanitizeStr(it?.notes, 200) || null,
    })),
  };
}

export function validateTransferDto(body: any): TransferDto {
  const fromBranchId = validateUuid(body?.fromBranchId, 'fromBranchId', { required: false });
  const toBranchId = validateUuid(body?.toBranchId, 'toBranchId');
  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) {
    throw new BadRequestException({
      code: 'EMPTY_TRANSFER',
      message: 'Add at least one variant to transfer.',
    });
  }
  return {
    fromBranchId,
    toBranchId,
    notes: sanitizeStr(body?.notes, 500) || null,
    items: items.map((it: any) => {
      const qty = toNonNegativeInt(it?.quantity ?? it?.qty, 'Quantity', 0);
      if (qty <= 0) {
        throw new BadRequestException({
          code: 'INVALID_QUANTITY',
          message: 'Transfer quantity must be greater than 0.',
        });
      }
      return {
        variantId: validateUuid(it?.variantId, 'variantId'),
        quantity: qty,
      };
    }),
  };
}

export function validateSupplierDto(body: any): SupplierDto {
  const name = sanitizeStr(body?.name, 120);
  if (name.length < 2) {
    throw new BadRequestException({
      code: 'INVALID_SUPPLIER_NAME',
      message: 'Enter a supplier name (at least 2 characters).',
    });
  }
  return {
    name,
    contactName: sanitizeStr(body?.contactName, 100) || null,
    phone: sanitizeStr(body?.phone, 32) || null,
    email: sanitizeStr(body?.email, 120).toLowerCase() || null,
    city: sanitizeStr(body?.city, 80) || null,
    address: sanitizeStr(body?.address, 240) || null,
    paymentTermsDays: toNonNegativeInt(body?.paymentTermsDays ?? 14, 'Payment terms days', 14),
    notes: sanitizeStr(body?.notes, 400) || null,
  };
}

export function validatePurchaseOrderDto(body: any): PurchaseOrderDto {
  const supplierId = validateUuid(body?.supplierId, 'supplierId', { required: false });
  const supplierName = sanitizeStr(body?.supplierName, 120) || null;
  if (!supplierId && !supplierName) {
    throw new BadRequestException({
      code: 'SUPPLIER_REQUIRED',
      message: 'Select a supplier or enter a new supplier name.',
    });
  }
  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) {
    throw new BadRequestException({
      code: 'EMPTY_PO',
      message: 'Add at least one item to the purchase order.',
    });
  }
  return {
    branchId: validateUuid(body?.branchId, 'branchId', { required: false }),
    supplierId,
    supplierName,
    expectedDeliveryDate: sanitizeStr(body?.expectedDeliveryDate, 32) || null,
    notes: sanitizeStr(body?.notes, 500) || null,
    items: items.map((it: any) => {
      const qty = toNonNegativeInt(it?.quantity ?? it?.quantityOrdered, 'Order quantity', 0);
      if (qty <= 0) {
        throw new BadRequestException({
          code: 'INVALID_QUANTITY',
          message: 'Every PO line must have quantity greater than 0.',
        });
      }
      return {
        variantId: validateUuid(it?.variantId, 'variantId'),
        quantityOrdered: qty,
        unitCost: toNonNegativeNumber(it?.unitCost, 'Unit cost', 0),
      };
    }),
  };
}

export function validateBarcodeDto(body: any): BarcodeDto {
  const variantId = validateUuid(body?.variantId, 'variantId');
  const barcode = sanitizeStr(body?.barcode, 64) || null;
  const barcodeType = sanitizeStr(body?.barcodeType || 'code128', 24).toLowerCase();
  return {
    variantId,
    barcode,
    barcodeType: ['code128', 'ean13', 'ean8', 'upc', 'qr', 'custom'].includes(barcodeType)
      ? barcodeType
      : 'code128',
    makePrimary: Boolean(body?.makePrimary ?? true),
  };
}

export function validateCreateLabelBatchDto(body: any): CreateLabelBatchDto {
  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) {
    throw new BadRequestException({
      code: 'EMPTY_LABEL_BATCH',
      message: 'Select at least one variant to queue labels.',
    });
  }
  return {
    branchId: validateUuid(body?.branchId, 'branchId', { required: false }),
    sourceType: ['receive', 'carton', 'manual', 'price_change', 'reprint'].includes(
      String(body?.sourceType || 'manual')
    )
      ? String(body.sourceType || 'manual')
      : 'manual',
    mediaSize: sanitizeStr(body?.mediaSize || '50x25', 24) || '50x25',
    dpi: toNonNegativeInt(body?.dpi ?? 203, 'DPI', 203) || 203,
    notes: sanitizeStr(body?.notes, 300) || null,
    items: items.map((it: any) => {
      const qty = toNonNegativeInt(it?.quantity ?? it?.requestedQty, 'Label quantity', 0);
      if (qty <= 0) {
        throw new BadRequestException({
          code: 'INVALID_QUANTITY',
          message: 'Label quantity must be greater than 0.',
        });
      }
      return {
        variantId: validateUuid(it?.variantId, 'variantId'),
        requestedQty: qty,
      };
    }),
  };
}

export function validateUpdateLabelBatchDto(body: any): UpdateLabelBatchDto {
  const action = sanitizeStr(body?.action, 32).toLowerCase();
  if (!['mark_printed', 'mark_cancelled', 'reconcile'].includes(action)) {
    throw new BadRequestException({
      code: 'INVALID_LABEL_ACTION',
      message: 'Action must be mark_printed, mark_cancelled, or reconcile.',
    });
  }
  const itemIds = Array.isArray(body?.itemIds)
    ? body.itemIds.map((id: unknown) => validateUuid(id, 'labelBatchItemId'))
    : null;
  const itemCounts = Array.isArray(body?.itemCounts)
    ? body.itemCounts.map((entry: any) => ({
        itemId: validateUuid(entry?.itemId, 'labelBatchItemId'),
        goodCopies: toNonNegativeInt(entry?.goodCopies, 'Good copies', 0),
      }))
    : null;
  return { action, itemIds, itemCounts };
}

export function validateSizeSetDto(body: any): SizeSetDto {
  const name = sanitizeStr(body?.name, 80);
  if (name.length < 2) {
    throw new BadRequestException({
      code: 'INVALID_SIZE_SET',
      message: 'Enter a size set name (at least 2 characters).',
    });
  }
  const sizes: string[] = Array.isArray(body?.sizes)
    ? [...new Set<string>(body.sizes.map((s: unknown) => sanitizeStr(s, 24)).filter(Boolean))]
    : [];
  if (sizes.length === 0) {
    throw new BadRequestException({
      code: 'SIZES_REQUIRED',
      message: 'Add at least one size to the size set.',
    });
  }
  const coreSizes: string[] = Array.isArray(body?.coreSizes)
    ? [
        ...new Set<string>(
          body.coreSizes.map((s: unknown) => sanitizeStr(s, 24)).filter((s: string) => sizes.includes(s))
        ),
      ]
    : [];
  const productType = normalizeProductType(body?.productType || 'shoe');
  return {
    name,
    productType,
    department: normalizeDepartment(body?.department, productType),
    sizeSystem: sanitizeStr(body?.sizeSystem || (productType === 'shoe' ? 'EU' : 'BAG'), 24),
    sizes,
    coreSizes,
  };
}
