import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseProvider } from '../common/supabase.provider';
import type { CreateProductDto, UpdateProductDto, UpdateVariantsDto } from './dto/stock.dto';
import type { StockContext } from './stock-context.guard';

function generateAutoSku(prefix = 'ART'): string {
  const rand = crypto.randomInt(10000, 99999);
  return `${prefix}-${rand}`;
}

function generateAutoBarcode(): string {
  const ts = String(Date.now()).slice(-7);
  const rand = String(crypto.randomInt(10000, 99999));
  return `89${ts}${rand}`;
}

function slugToken(str: unknown, len = 4): string {
  return String(str || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, len);
}

export class ProductsService {
  private readonly supabase: SupabaseProvider;

  constructor(supabaseProvider: SupabaseProvider) {
    this.supabase = supabaseProvider;
  }

  async _getCategoryTreeHelpers(admin: SupabaseClient, businessId: string) {
    const { data: cats } = await admin
      .from('categories')
      .select('id, parent_id, name, category_type')
      .eq('business_id', businessId)
      .is('deleted_at', null);

    const list: any[] = cats || [];
    const byId = new Map<string, any>(list.map((c) => [c.id, c]));
    const childrenByParent = new Map<string, string[]>();
    for (const c of list) {
      if (c.parent_id) {
        const arr = childrenByParent.get(c.parent_id) || [];
        arr.push(c.id);
        childrenByParent.set(c.parent_id, arr);
      }
    }

    const collectDescendants = (rootId: string): Set<string> => {
      const ids = new Set<string>([rootId]);
      const queue = [rootId];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const kid of childrenByParent.get(cur) || []) {
          if (!ids.has(kid)) {
            ids.add(kid);
            queue.push(kid);
          }
        }
      }
      return ids;
    };

    const getCategoryPath = (categoryId: string | null, subcategoryId: string | null): string => {
      const cat = categoryId ? byId.get(categoryId) : null;
      const sub = subcategoryId ? byId.get(subcategoryId) : null;
      if (cat && sub && cat.id !== sub.id) return `${cat.name} / ${sub.name}`;
      if (sub) {
        const parent = sub.parent_id ? byId.get(sub.parent_id) : null;
        return parent ? `${parent.name} / ${sub.name}` : sub.name;
      }
      return cat ? cat.name : 'Uncategorized';
    };

    return { byId, collectDescendants, getCategoryPath };
  }

  async _enrichProducts(admin: SupabaseClient, ctx: StockContext, productRows: any[]) {
    if (!productRows || productRows.length === 0) return [];

    const chunk = <T,>(arr: T[], size = 80): T[][] => {
      const out: T[][] = [];
      for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
      return out;
    };

    const productIds = productRows.map((p) => p.id);
    const prodChunks = chunk(productIds, 80);

    const [catHelpers, varChunkResults, imgChunkResults] = await Promise.all([
      this._getCategoryTreeHelpers(admin, ctx.businessId),
      Promise.all(
        prodChunks.map((ids) =>
          admin
            .from('product_variants')
            .select(
              'id, product_id, sku, variant_name, colour_name, size_name, cost_price, selling_price, sale_price, reorder_level, is_default, is_active, is_archived, metadata'
            )
            .eq('business_id', ctx.businessId)
            .in('product_id', ids)
            .is('deleted_at', null)
            .order('created_at', { ascending: true })
        )
      ),
      Promise.all(
        prodChunks.map((ids) =>
          admin
            .from('product_images')
            .select('id, product_id, image_url, is_primary, sort_order')
            .eq('business_id', ctx.businessId)
            .in('product_id', ids)
            .order('is_primary', { ascending: false })
            .order('sort_order', { ascending: true })
        )
      ),
    ]);

    const allVariantsRaw: any[] = varChunkResults.flatMap((r) => r.data || []);
    const allImagesRaw: any[] = imgChunkResults.flatMap((r) => r.data || []);
    const variants: any[] = allVariantsRaw.filter((v: any) => !v.is_archived);
    const variantIds = variants.map((v) => v.id);

    let stockRows: any[] = [];
    let barcodeRows: any[] = [];
    let pendingLabelRows: any[] = [];

    if (variantIds.length > 0) {
      const varChunks = chunk(variantIds, 80);
      const [slChunks, bcChunks, lblChunks] = await Promise.all([
        Promise.all(
          varChunks.map((ids) =>
            admin
              .from('stock_levels')
              .select(
                'variant_id, branch_id, quantity_on_hand, quantity_reserved, quantity_quarantined, quantity_in_transit, reorder_level, average_cost'
              )
              .eq('business_id', ctx.businessId)
              .eq('branch_id', ctx.branchId)
              .in('variant_id', ids)
          )
        ),
        Promise.all(
          varChunks.map((ids) =>
            admin
              .from('product_barcodes')
              .select('id, variant_id, barcode, barcode_type, is_primary, is_active')
              .eq('business_id', ctx.businessId)
              .eq('is_active', true)
              .in('variant_id', ids)
              .order('is_primary', { ascending: false })
          )
        ),
        Promise.all(
          varChunks.map((ids) =>
            admin
              .from('label_batch_items')
              .select('variant_id, requested_qty, printed_qty, cancelled_qty, label_batches!inner(status)')
              .eq('business_id', ctx.businessId)
              .in('variant_id', ids)
              .in('label_batches.status', ['pending', 'partially_printed'])
          )
        ),
      ]);

      stockRows = slChunks.flatMap((r) => r.data || []);
      barcodeRows = bcChunks.flatMap((r) => r.data || []);
      pendingLabelRows = lblChunks.flatMap((r) => r.data || []);
    }

    const stockByVar = new Map<string, any>(stockRows.map((s) => [s.variant_id, s]));
    const barcodesByVar = new Map<string, any[]>();
    for (const b of barcodeRows) {
      const arr = barcodesByVar.get(b.variant_id) || [];
      arr.push({
        id: b.id,
        barcode: b.barcode,
        barcodeType: b.barcode_type || 'code128',
        isPrimary: Boolean(b.is_primary),
      });
      barcodesByVar.set(b.variant_id, arr);
    }

    const pendingLabelsByVar = new Map<string, number>();
    for (const l of pendingLabelRows) {
      const rem = Math.max(
        0,
        Number(l.requested_qty || 0) - Number(l.printed_qty || 0) - Number(l.cancelled_qty || 0)
      );
      if (rem > 0) {
        pendingLabelsByVar.set(l.variant_id, (pendingLabelsByVar.get(l.variant_id) || 0) + rem);
      }
    }

    const imagesByProd = new Map<string, any[]>();
    for (const img of allImagesRaw) {
      const arr = imagesByProd.get(img.product_id) || [];
      arr.push(img);
      imagesByProd.set(img.product_id, arr);
    }

    const variantsByProd = new Map<string, any[]>();
    for (const v of variants) {
      const sl = stockByVar.get(v.id);
      const onHand = Number(sl?.quantity_on_hand || 0);
      const reserved = Number(sl?.quantity_reserved || 0);
      const quarantined = Number(sl?.quantity_quarantined || 0);
      const inTransit = Number(sl?.quantity_in_transit || 0);
      const available = Math.max(0, onHand - reserved - quarantined);
      const reorderLevel = Number(sl?.reorder_level ?? v.reorder_level ?? 2);
      const bcs = barcodesByVar.get(v.id) || [];
      const primaryBarcode = bcs.find((x) => x.isPrimary)?.barcode || bcs[0]?.barcode || null;
      const pendingLabels = pendingLabelsByVar.get(v.id) || 0;

      const enrichedVar = {
        id: v.id,
        productId: v.product_id,
        sku: v.sku,
        variantName: v.variant_name || [v.colour_name, v.size_name].filter(Boolean).join(' · '),
        colourName: v.colour_name || null,
        sizeName: v.size_name || 'One Size',
        costPrice: Number(sl?.average_cost || v.cost_price || 0),
        sellingPrice: Number(v.selling_price || 0),
        salePrice: v.sale_price ? Number(v.sale_price) : null,
        reorderLevel,
        onHand,
        reserved,
        quarantined,
        inTransit,
        available,
        pendingLabels,
        barcode: primaryBarcode,
        barcodes: bcs,
        isLow: available > 0 && available <= reorderLevel,
        isOut: available <= 0,
        metadata: v.metadata || {},
      };

      const arr = variantsByProd.get(v.product_id) || [];
      arr.push(enrichedVar);
      variantsByProd.set(v.product_id, arr);
    }

    return productRows.map((p) => {
      const pVars = variantsByProd.get(p.id) || [];
      const imgs = imagesByProd.get(p.id) || [];
      const totalOnHand = pVars.reduce((acc, v) => acc + v.onHand, 0);
      const totalReserved = pVars.reduce((acc, v) => acc + v.reserved, 0);
      const totalQuarantined = pVars.reduce((acc, v) => acc + v.quarantined, 0);
      const totalInTransit = pVars.reduce((acc, v) => acc + v.inTransit, 0);
      const totalAvailable = pVars.reduce((acc, v) => acc + v.available, 0);
      const totalPendingLabels = pVars.reduce((acc, v) => acc + v.pendingLabels, 0);
      const lowVariantCount = pVars.filter((v) => v.isLow).length;
      const outVariantCount = pVars.filter((v) => v.isOut).length;
      const colors = [...new Set(pVars.map((v) => v.colourName).filter(Boolean))];
      const sizes = [...new Set(pVars.map((v) => v.sizeName).filter(Boolean))];
      const coreSizes = Array.isArray(p.core_sizes) ? p.core_sizes : [];
      const hasOffer =
        Boolean(p.sale_price && Number(p.sale_price) > 0 && Number(p.sale_price) < Number(p.base_selling_price || 0)) ||
        pVars.some((v) => v.salePrice && v.salePrice < v.sellingPrice);

      return {
        id: p.id,
        sku: p.sku || '',
        name: p.name,
        brand: p.brand || null,
        description: p.description || null,
        productType:
          p.product_kind && p.product_kind !== 'standard' ? p.product_kind : 'shoe',
        department: p.department || 'men',
        categoryId: p.category_id || null,
        subcategoryId: p.subcategory_id || null,
        categoryPath: catHelpers.getCategoryPath(p.category_id, p.subcategory_id),
        unitOfMeasure:
          p.unit_of_measure ||
          ((p.product_kind && p.product_kind !== 'standard' ? p.product_kind : 'shoe') === 'shoe'
            ? 'pair'
            : 'piece'),
        sizeSystem: p.size_system || null,
        sizeRun: Array.isArray(p.size_run) ? p.size_run : sizes,
        coreSizes,
        costPrice: Number(p.base_cost_price || 0),
        sellingPrice: Number(p.base_selling_price || 0),
        salePrice: p.sale_price ? Number(p.sale_price) : null,
        hasOffer,
        imageUrl: imgs[0]?.image_url || p.retail_profile?.imageUrl || null,
        retailProfile: p.retail_profile || {},
        isActive: Boolean(p.is_active),
        archivedAt: p.archived_at || null,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
        colors,
        sizes,
        variantCount: pVars.length,
        totalOnHand,
        totalReserved,
        totalQuarantined,
        totalInTransit,
        totalAvailable,
        totalPendingLabels,
        lowVariantCount,
        outVariantCount,
        isLow: totalAvailable > 0 && (lowVariantCount > 0 || totalAvailable <= 3),
        isOut: totalAvailable <= 0,
        variants: pVars,
      };
    });
  }

  async getOverview(ctx: StockContext) {
    const admin = this.supabase.getAdminClient();
    const [prodRes, lblRes] = await Promise.all([
      admin
        .from('products')
        .select('id, product_kind, department, archived_at, base_cost_price, base_selling_price')
        .eq('business_id', ctx.businessId)
        .is('deleted_at', null),
      admin
        .from('label_batch_items')
        .select('requested_qty, printed_qty, cancelled_qty, label_batches!inner(status)')
        .eq('business_id', ctx.businessId)
        .in('label_batches.status', ['pending', 'partially_printed']),
    ]);

    if (prodRes.error) {
      throw new InternalServerErrorException('Could not load stock overview.');
    }

    const allProducts: any[] = prodRes.data || [];
    const activeProducts = allProducts.filter((p) => !p.archived_at);
    const archivedProducts = allProducts.filter((p) => Boolean(p.archived_at));
    const activeProdIds = activeProducts.map((p) => p.id);
    const kindByProdId = new Map<string, string>(activeProducts.map((p) => [p.id, p.product_kind || 'shoe']));

    let availableShoePairs = 0;
    let availableBagPieces = 0;
    let availableShoeCarePieces = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let quarantinedCount = 0;
    let reservedCount = 0;
    let totalStockValue = 0;

    if (activeProdIds.length > 0) {
      const { data: varRows } = await admin
        .from('product_variants')
        .select('id, product_id, cost_price, reorder_level')
        .eq('business_id', ctx.businessId)
        .in('product_id', activeProdIds)
        .eq('is_archived', false)
        .is('deleted_at', null);

      const variants: any[] = varRows || [];
      const varIds = variants.map((v) => v.id);

      if (varIds.length > 0) {
        const { data: slRows } = await admin
          .from('stock_levels')
          .select(
            'variant_id, quantity_on_hand, quantity_reserved, quantity_quarantined, reorder_level, average_cost'
          )
          .eq('business_id', ctx.businessId)
          .eq('branch_id', ctx.branchId)
          .in('variant_id', varIds);

        const slByVar = new Map<string, any>((slRows || []).map((s: any) => [s.variant_id, s]));

        for (const v of variants) {
          const sl = slByVar.get(v.id);
          const onHand = Number(sl?.quantity_on_hand || 0);
          const resv = Number(sl?.quantity_reserved || 0);
          const quar = Number(sl?.quantity_quarantined || 0);
          const avail = Math.max(0, onHand - resv - quar);
          const reorder = Number(sl?.reorder_level ?? v.reorder_level ?? 2);
          const avgCost = Number(sl?.average_cost || v.cost_price || 0);
          const kind = kindByProdId.get(v.product_id) || 'shoe';

          if (kind === 'bag') availableBagPieces += avail;
          else if (kind === 'shoe_care') availableShoeCarePieces += avail;
          else availableShoePairs += avail;

          reservedCount += resv;
          quarantinedCount += quar;
          totalStockValue += onHand * avgCost;

          if (avail <= 0) outOfStockCount += 1;
          else if (avail <= reorder) lowStockCount += 1;
        }
      }
    }

    const pendingLabelsCount = (lblRes.data || []).reduce((acc: number, r: any) => {
      const rem = Math.max(
        0,
        Number(r.requested_qty || 0) - Number(r.printed_qty || 0) - Number(r.cancelled_qty || 0)
      );
      return acc + rem;
    }, 0);

    return {
      business: {
        id: ctx.businessId,
        name: ctx.businessName,
        currency: ctx.currency,
        categories: ctx.businessCategories,
        categorySlugs: ctx.businessCategorySlugs,
      },
      branch: {
        id: ctx.branchId,
        name: ctx.branchName,
      },
      branches: ctx.branches,
      canWrite: ctx.canWrite,
      stats: {
        availableShoePairs,
        availableBagPieces,
        availableShoeCarePieces,
        totalAvailableUnits: availableShoePairs + availableBagPieces + availableShoeCarePieces,
        pendingLabelsCount,
        activeProductsCount: activeProducts.length,
        archivedProductsCount: archivedProducts.length,
        lowStockCount,
        outOfStockCount,
        quarantinedCount,
        reservedCount,
        totalStockValue: Math.round(totalStockValue),
      },
    };
  }

  async listProducts(ctx: StockContext, query: Record<string, any> = {}) {
    const admin = this.supabase.getAdminClient();
    const status = String(query.status || 'active').toLowerCase();
    const productType = String(query.productType || 'all').toLowerCase();
    const department = String(query.department || 'all').toLowerCase();
    const categoryId = query.categoryId || null;
    const health = String(query.health || 'all').toLowerCase();
    const sort = String(query.sort || 'catalogue').toLowerCase();
    const search = String(query.q || query.search || '').trim().toLowerCase();
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 24));

    let dbQuery = admin
      .from('products')
      .select(
        'id, category_id, subcategory_id, sku, name, brand, description, unit_of_measure, base_cost_price, base_selling_price, sale_price, product_kind, department, size_system, size_run, core_sizes, retail_profile, is_active, archived_at, created_at, updated_at'
      )
      .eq('business_id', ctx.businessId)
      .is('deleted_at', null);

    if (status === 'active') {
      dbQuery = dbQuery.is('archived_at', null);
    } else if (status === 'archived') {
      dbQuery = dbQuery.not('archived_at', 'is', null);
    }

    if (productType !== 'all' && ['shoe', 'bag', 'shoe_care'].includes(productType)) {
      dbQuery = dbQuery.eq('product_kind', productType);
    }

    if (department !== 'all') {
      dbQuery = dbQuery.eq('department', department);
    }

    const { data: rawRows, error } = await dbQuery.order('created_at', { ascending: false });
    if (error) {
      throw new InternalServerErrorException('Could not load products.');
    }

    let enriched = await this._enrichProducts(admin, ctx, rawRows || []);

    // Hierarchical category filter (matches category or any descendant subcategory)
    if (categoryId) {
      const { collectDescendants } = await this._getCategoryTreeHelpers(admin, ctx.businessId);
      const allowedIds = collectDescendants(categoryId);
      enriched = enriched.filter(
        (p) =>
          (p.categoryId && allowedIds.has(p.categoryId)) ||
          (p.subcategoryId && allowedIds.has(p.subcategoryId))
      );
    }

    // Search across name, SKU/article, brand, category path, colour, size, variant SKU, and barcode
    if (search) {
      enriched = enriched.filter((p) => {
        if (
          p.name.toLowerCase().includes(search) ||
          p.sku.toLowerCase().includes(search) ||
          (p.brand && p.brand.toLowerCase().includes(search)) ||
          p.categoryPath.toLowerCase().includes(search)
        ) {
          return true;
        }
        return p.variants.some(
          (v: any) =>
            (v.sku && v.sku.toLowerCase().includes(search)) ||
            (v.barcode && v.barcode.toLowerCase().includes(search)) ||
            (v.colourName && v.colourName.toLowerCase().includes(search)) ||
            (v.sizeName && v.sizeName.toLowerCase().includes(search)) ||
            v.barcodes.some((b: any) => b.barcode.toLowerCase().includes(search))
        );
      });
    }

    // Health filters
    if (health === 'low') {
      enriched = enriched.filter((p) => p.isLow || p.lowVariantCount > 0);
    } else if (health === 'out') {
      enriched = enriched.filter((p) => p.isOut || p.outVariantCount > 0);
    } else if (health === 'labels') {
      enriched = enriched.filter((p) => p.totalPendingLabels > 0);
    } else if (health === 'held') {
      enriched = enriched.filter((p) => p.totalReserved > 0);
    } else if (health === 'quarantined') {
      enriched = enriched.filter((p) => p.totalQuarantined > 0);
    } else if (health === 'transit') {
      enriched = enriched.filter((p) => p.totalInTransit > 0);
    } else if (health === 'offer') {
      enriched = enriched.filter((p) => p.hasOffer);
    }

    // Sorting
    if (sort === 'name') {
      enriched.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sort === 'low') {
      enriched.sort((a, b) => a.totalAvailable - b.totalAvailable);
    } else if (sort === 'newest') {
      enriched.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else {
      // catalogue: in-stock first, then newest
      enriched.sort((a, b) => {
        if (a.totalAvailable === 0 && b.totalAvailable > 0) return 1;
        if (b.totalAvailable === 0 && a.totalAvailable > 0) return -1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }

    const total = enriched.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    const paginated = enriched.slice(offset, offset + limit);

    return {
      products: paginated,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async getProductDetail(ctx: StockContext, productId: string) {
    const admin = this.supabase.getAdminClient();
    const { data: product, error } = await admin
      .from('products')
      .select(
        'id, category_id, subcategory_id, sku, name, brand, description, unit_of_measure, base_cost_price, base_selling_price, sale_price, product_kind, department, size_system, size_run, core_sizes, retail_profile, is_active, archived_at, created_at, updated_at'
      )
      .eq('id', productId)
      .eq('business_id', ctx.businessId)
      .is('deleted_at', null)
      .maybeSingle();

    if (error || !product) {
      throw new NotFoundException({
        code: 'PRODUCT_NOT_FOUND',
        message: 'Product not found.',
      });
    }

    const [enriched] = await this._enrichProducts(admin, ctx, [product]);
    const variantIds = enriched.variants.map((v: any) => v.id);

    let movements: any[] = [];
    let receipts: any[] = [];
    if (variantIds.length > 0) {
      const [movRes, recRes] = await Promise.all([
        admin
          .from('stock_movements')
          .select('id, variant_id, branch_id, movement_type, quantity_delta, unit_cost, reference_type, reason, created_at')
          .eq('business_id', ctx.businessId)
          .in('variant_id', variantIds)
          .order('created_at', { ascending: false })
          .limit(50),
        admin
          .from('goods_receipt_items')
          .select(
            'id, variant_id, quantity_received, unit_cost, created_at, goods_receipts!inner(id, receipt_number, supplier_invoice_number, received_at, suppliers(name))'
          )
          .eq('business_id', ctx.businessId)
          .in('variant_id', variantIds)
          .order('created_at', { ascending: false })
          .limit(25),
      ]);

      const varLabel = new Map<string, string>(enriched.variants.map((v: any) => [v.id, v.variantName]));
      movements = (movRes.data || []).map((m: any) => ({
        id: m.id,
        variantId: m.variant_id,
        variantLabel: varLabel.get(m.variant_id) || 'Variant',
        movementType: m.movement_type,
        quantityDelta: Number(m.quantity_delta),
        unitCost: m.unit_cost !== null ? Number(m.unit_cost) : null,
        referenceType: m.reference_type,
        reason: m.reason,
        createdAt: m.created_at,
      }));

      receipts = (recRes.data || []).map((r: any) => ({
        id: r.id,
        variantId: r.variant_id,
        variantLabel: varLabel.get(r.variant_id) || 'Variant',
        quantityReceived: Number(r.quantity_received),
        unitCost: Number(r.unit_cost || 0),
        receiptNumber: r.goods_receipts?.receipt_number || null,
        invoiceNumber: r.goods_receipts?.supplier_invoice_number || null,
        supplierName: r.goods_receipts?.suppliers?.name || 'Direct Supplier',
        receivedAt: r.goods_receipts?.received_at || r.created_at,
      }));
    }

    return {
      product: enriched,
      movements,
      receipts,
    };
  }

  async createProduct(ctx: StockContext, dto: CreateProductDto) {
    const admin = this.supabase.getAdminClient();
    const branchId = dto.branchId || ctx.branchId;

    // Validate category/subcategory ownership
    let categoryId = dto.categoryId;
    const subcategoryId = dto.subcategoryId;
    if (subcategoryId) {
      const { data: sub } = await admin
        .from('categories')
        .select('id, parent_id')
        .eq('id', subcategoryId)
        .eq('business_id', ctx.businessId)
        .is('deleted_at', null)
        .maybeSingle();
      if (!sub) {
        throw new BadRequestException({
          code: 'INVALID_SUBCATEGORY',
          message: 'Selected subcategory does not exist in your business.',
        });
      }
      if (!categoryId && sub.parent_id) categoryId = sub.parent_id;
    }
    if (categoryId) {
      const { data: cat } = await admin
        .from('categories')
        .select('id')
        .eq('id', categoryId)
        .eq('business_id', ctx.businessId)
        .is('deleted_at', null)
        .maybeSingle();
      if (!cat) {
        throw new BadRequestException({
          code: 'INVALID_CATEGORY',
          message: 'Selected category does not exist in your business.',
        });
      }
    }

    const prefix = dto.productType === 'bag' ? 'BAG' : dto.productType === 'shoe_care' ? 'CARE' : 'SH';
    const sku = dto.sku || generateAutoSku(prefix);

    // Check duplicate product SKU within business
    const { data: existingSku } = await admin
      .from('products')
      .select('id')
      .eq('business_id', ctx.businessId)
      .ilike('sku', sku)
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();

    if (existingSku) {
      throw new ConflictException({
        code: 'DUPLICATE_SKU',
        message: `Article / SKU "${sku}" already exists in your catalogue.`,
      });
    }

    // Check duplicate explicit barcodes within business
    const explicitBarcodes = dto.variants.map((v) => v.barcode).filter((b): b is string => Boolean(b));
    if (explicitBarcodes.length > 0) {
      const { data: existingBcs } = await admin
        .from('product_barcodes')
        .select('barcode')
        .eq('business_id', ctx.businessId)
        .eq('is_active', true)
        .in('barcode', explicitBarcodes);
      if (existingBcs && existingBcs.length > 0) {
        throw new ConflictException({
          code: 'DUPLICATE_BARCODE',
          message: `Barcode "${existingBcs[0].barcode}" is already assigned to another item.`,
        });
      }
    }

    const sizeRun =
      dto.productType === 'shoe_care'
        ? []
        : dto.sizes.length > 0
          ? dto.sizes
          : [...new Set(dto.variants.map((v) => v.sizeName).filter(Boolean))];

    const { data: createdProduct, error: prodErr } = await admin
      .from('products')
      .insert({
        business_id: ctx.businessId,
        category_id: categoryId || null,
        subcategory_id: subcategoryId || null,
        sku,
        name: dto.name,
        brand: dto.brand,
        description: dto.description,
        unit_of_measure: dto.productType === 'shoe' ? 'pair' : 'piece',
        has_variants: dto.variants.length > 1 || dto.productType !== 'shoe_care',
        track_inventory: true,
        allow_negative_stock: false,
        base_cost_price: dto.costPrice,
        base_selling_price: dto.sellingPrice,
        sale_price: dto.salePrice,
        product_kind: dto.productType,
        department: dto.department,
        size_system: dto.sizeSystem,
        size_run: sizeRun,
        core_sizes: dto.coreSizes,
        retail_profile: {
          ...dto.retailProfile,
          ...(dto.imageUrl ? { imageUrl: dto.imageUrl } : {}),
        },
        is_active: true,
      })
      .select('id, sku, name')
      .single();

    if (prodErr || !createdProduct) {
      console.error('[ZYRO Stock Create Product Error]', prodErr?.code, prodErr?.message);
      throw new InternalServerErrorException('Could not save product.');
    }

    const productId: string = createdProduct.id;

    // Optional product image record
    if (dto.imageUrl) {
      try {
        await admin.from('product_images').insert({
          business_id: ctx.businessId,
          product_id: productId,
          image_url: dto.imageUrl,
          is_primary: true,
          sort_order: 0,
        });
      } catch {
        // Ignore non-fatal image metadata insert failures
      }
    }

    // Create variants
    const variantPayload = dto.variants.map((v, idx) => {
      const colTok = slugToken(v.colourName || '', 3);
      const szTok = slugToken(v.sizeName || '', 4);
      const varSku =
        v.sku ||
        [sku, colTok, szTok].filter(Boolean).join('-') +
          (idx > 0 && !colTok && !szTok ? `-${idx + 1}` : '');
      return {
        business_id: ctx.businessId,
        product_id: productId,
        sku: varSku,
        variant_name: v.variantName,
        colour_name: v.colourName,
        size_name: v.sizeName,
        cost_price: v.costPrice,
        selling_price: v.sellingPrice,
        sale_price: v.salePrice,
        reorder_level: v.reorderLevel,
        is_default: idx === 0,
        is_active: true,
        is_archived: false,
        metadata: v.metadata || {},
      };
    });

    const { data: insertedVariants, error: varErr } = await admin
      .from('product_variants')
      .insert(variantPayload)
      .select('id, sku, variant_name, colour_name, size_name, cost_price, selling_price, sale_price, reorder_level');

    if (varErr || !insertedVariants) {
      // Roll back orphan product
      await admin.from('products').delete().eq('id', productId);
      console.error('[ZYRO Stock Create Variants Error]', varErr?.code, varErr?.message);
      throw new InternalServerErrorException('Could not create product variants.');
    }

    // Create barcodes, stock levels, and opening stock movements
    const barcodeInserts: any[] = [];
    const stockLevelInserts: any[] = [];
    const movementInserts: any[] = [];
    const labelItems: any[] = [];

    insertedVariants.forEach((iv: any, idx: number) => {
      const src = dto.variants[idx];
      const bc = src?.barcode || generateAutoBarcode();
      const openingQty = Number(src?.openingQty || 0);

      barcodeInserts.push({
        business_id: ctx.businessId,
        variant_id: iv.id,
        barcode: bc,
        barcode_type: 'code128',
        barcode_source: src?.barcode ? 'manual' : 'generated',
        is_primary: true,
        is_active: true,
      });

      stockLevelInserts.push({
        business_id: ctx.businessId,
        branch_id: branchId,
        variant_id: iv.id,
        quantity_on_hand: openingQty,
        quantity_reserved: 0,
        quantity_quarantined: 0,
        quantity_in_transit: 0,
        reorder_level: iv.reorder_level ?? 2,
        average_cost: Number(iv.cost_price || dto.costPrice || 0),
      });

      if (openingQty > 0) {
        movementInserts.push({
          business_id: ctx.businessId,
          branch_id: branchId,
          variant_id: iv.id,
          movement_type: 'opening_stock',
          quantity_delta: openingQty,
          unit_cost: Number(iv.cost_price || dto.costPrice || 0),
          reference_type: 'product_create',
          reference_id: productId,
          reason: `Opening stock on creation of ${dto.name}`,
          performed_by: ctx.userId,
        });

        if (dto.createPendingLabels) {
          labelItems.push({
            variantId: iv.id,
            qty: openingQty,
            barcode: bc,
            sku: iv.sku,
            variantLabel: iv.variant_name,
            price: Number(iv.selling_price || dto.sellingPrice),
            salePrice: iv.sale_price ? Number(iv.sale_price) : null,
          });
        }
      }
    });

    await Promise.all([
      admin.from('product_barcodes').insert(barcodeInserts),
      admin.from('stock_levels').insert(stockLevelInserts),
      movementInserts.length > 0 ? admin.from('stock_movements').insert(movementInserts) : Promise.resolve(),
    ]);

    // Queue pending labels if requested and opening stock > 0
    let labelBatchId: string | null = null;
    if (dto.createPendingLabels && labelItems.length > 0) {
      const batchNo = `LBL-${Date.now().toString().slice(-6)}`;
      const { data: batch, error: batchErr } = await admin
        .from('label_batches')
        .insert({
          business_id: ctx.businessId,
          branch_id: branchId,
          batch_number: batchNo,
          source_type: 'carton',
          source_id: productId,
          media_size: '38x25',
          dpi: 203,
          status: 'pending',
          notes: `New article ${sku} (${dto.name})`,
          created_by: ctx.memberId,
        })
        .select('id')
        .single();

      if (batchErr) {
        console.error('[ZYRO Stock Create Product Label Batch Error]', batchErr.code, batchErr.message);
      } else if (batch?.id) {
        labelBatchId = batch.id;
        const { error: itemsErr } = await admin.from('label_batch_items').insert(
          labelItems.map((li) => ({
            business_id: ctx.businessId,
            label_batch_id: batch.id,
            variant_id: li.variantId,
            requested_qty: li.qty,
            printed_qty: 0,
            cancelled_qty: 0,
            barcode_snapshot: li.barcode,
            sku_snapshot: li.sku,
            product_name_snapshot: dto.name,
            variant_label_snapshot: li.variantLabel,
            price_snapshot: li.price,
            sale_price_snapshot: li.salePrice,
          }))
        );
        if (itemsErr) {
          console.error('[ZYRO Stock Create Product Label Items Error]', itemsErr.code, itemsErr.message);
        }
      }
    }

    const detail = await this.getProductDetail(ctx, productId);
    return { ...detail, labelBatchId };
  }

  async updateProduct(ctx: StockContext, productId: string, dto: UpdateProductDto) {
    const admin = this.supabase.getAdminClient();
    const { data: existing } = await admin
      .from('products')
      .select('id, sku, retail_profile')
      .eq('id', productId)
      .eq('business_id', ctx.businessId)
      .is('deleted_at', null)
      .maybeSingle();

    if (!existing) {
      throw new NotFoundException({
        code: 'PRODUCT_NOT_FOUND',
        message: 'Product not found.',
      });
    }

    if (dto.sku && dto.sku !== existing.sku) {
      const { data: dup } = await admin
        .from('products')
        .select('id')
        .eq('business_id', ctx.businessId)
        .ilike('sku', dto.sku)
        .neq('id', productId)
        .is('deleted_at', null)
        .limit(1)
        .maybeSingle();
      if (dup) {
        throw new ConflictException({
          code: 'DUPLICATE_SKU',
          message: `Article / SKU "${dto.sku}" is already used by another product.`,
        });
      }
    }

    const patch: Record<string, any> = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.sku !== undefined) patch.sku = dto.sku;
    if (dto.brand !== undefined) patch.brand = dto.brand;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.categoryId !== undefined) patch.category_id = dto.categoryId;
    if (dto.subcategoryId !== undefined) patch.subcategory_id = dto.subcategoryId;
    if (dto.department !== undefined) patch.department = dto.department;
    if (dto.costPrice !== undefined) patch.base_cost_price = dto.costPrice;
    if (dto.sellingPrice !== undefined) patch.base_selling_price = dto.sellingPrice;
    if (dto.salePrice !== undefined) patch.sale_price = dto.salePrice;
    if (dto.sizeSystem !== undefined) patch.size_system = dto.sizeSystem;
    if (dto.sizes !== undefined) patch.size_run = dto.sizes;
    if (dto.coreSizes !== undefined) patch.core_sizes = dto.coreSizes;
    if (dto.retailProfile !== undefined || dto.imageUrl !== undefined) {
      patch.retail_profile = {
        ...(existing.retail_profile || {}),
        ...(dto.retailProfile || {}),
        ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl } : {}),
      };
    }

    if (Object.keys(patch).length > 0) {
      const { error } = await admin
        .from('products')
        .update(patch)
        .eq('id', productId)
        .eq('business_id', ctx.businessId);
      if (error) {
        throw new InternalServerErrorException('Could not update product.');
      }
    }

    if (dto.imageUrl) {
      await admin
        .from('product_images')
        .update({ is_primary: false })
        .eq('business_id', ctx.businessId)
        .eq('product_id', productId);
      await admin.from('product_images').insert({
        business_id: ctx.businessId,
        product_id: productId,
        image_url: dto.imageUrl,
        is_primary: true,
        sort_order: 0,
      });
    }

    if (dto.applyPricesToVariants) {
      const varPatch: Record<string, any> = {};
      if (dto.costPrice !== undefined) varPatch.cost_price = dto.costPrice;
      if (dto.sellingPrice !== undefined) varPatch.selling_price = dto.sellingPrice;
      if (dto.salePrice !== undefined) varPatch.sale_price = dto.salePrice;
      if (Object.keys(varPatch).length > 0) {
        await admin
          .from('product_variants')
          .update(varPatch)
          .eq('business_id', ctx.businessId)
          .eq('product_id', productId);
      }
    }

    return this.getProductDetail(ctx, productId);
  }

  async updateProductVariants(ctx: StockContext, productId: string, dto: UpdateVariantsDto) {
    const admin = this.supabase.getAdminClient();
    const { data: product } = await admin
      .from('products')
      .select('id, sku, base_cost_price, base_selling_price, sale_price')
      .eq('id', productId)
      .eq('business_id', ctx.businessId)
      .is('deleted_at', null)
      .maybeSingle();

    if (!product) {
      throw new NotFoundException({
        code: 'PRODUCT_NOT_FOUND',
        message: 'Product not found.',
      });
    }

    // 1. Validate removals: NEVER remove/archive a variant with non-zero stock
    if (dto.removeVariantIds.length > 0) {
      const { data: slRows } = await admin
        .from('stock_levels')
        .select('variant_id, quantity_on_hand, quantity_reserved, quantity_quarantined')
        .eq('business_id', ctx.businessId)
        .in('variant_id', dto.removeVariantIds);

      const stocked = (slRows || []).find(
        (s: any) =>
          Number(s.quantity_on_hand || 0) > 0 ||
          Number(s.quantity_reserved || 0) > 0 ||
          Number(s.quantity_quarantined || 0) > 0
      );

      if (stocked) {
        throw new ConflictException({
          code: 'VARIANT_HAS_STOCK',
          message:
            'Cannot remove a size or colour variant that still has stock on hand, reserved, or quarantined. Adjust its stock to 0 first.',
        });
      }

      await admin
        .from('product_variants')
        .update({ is_archived: true, is_active: false })
        .eq('business_id', ctx.businessId)
        .eq('product_id', productId)
        .in('id', dto.removeVariantIds);
    }

    // 2. Update existing variants
    for (const uv of dto.updateVariants) {
      const patch: Record<string, any> = {};
      if (uv.colourName !== undefined) patch.colour_name = uv.colourName;
      if (uv.sizeName !== undefined) patch.size_name = uv.sizeName;
      if (uv.colourName !== undefined || uv.sizeName !== undefined) {
        patch.variant_name = [uv.colourName, uv.sizeName].filter(Boolean).join(' · ') || 'Variant';
      }
      if (uv.costPrice !== undefined) patch.cost_price = uv.costPrice;
      if (uv.sellingPrice !== undefined) patch.selling_price = uv.sellingPrice;
      if (uv.salePrice !== undefined) patch.sale_price = uv.salePrice;
      if (uv.reorderLevel !== undefined) patch.reorder_level = uv.reorderLevel;

      if (Object.keys(patch).length > 0) {
        await admin
          .from('product_variants')
          .update(patch)
          .eq('id', uv.id)
          .eq('product_id', productId)
          .eq('business_id', ctx.businessId);
      }

      if (uv.reorderLevel !== undefined) {
        await admin
          .from('stock_levels')
          .update({ reorder_level: uv.reorderLevel })
          .eq('variant_id', uv.id)
          .eq('business_id', ctx.businessId);
      }
    }

    // 3. Add new variants (always starting at 0 stock with auto-generated barcode)
    if (dto.addVariants.length > 0) {
      const toInsert = dto.addVariants.map((av) => {
        const varSku = `${product.sku}-${slugToken(av.colourName || '', 3)}-${slugToken(av.sizeName, 4)}-${crypto.randomInt(10, 99)}`;
        return {
          business_id: ctx.businessId,
          product_id: productId,
          sku: varSku,
          variant_name: [av.colourName, av.sizeName].filter(Boolean).join(' · ') || av.sizeName,
          colour_name: av.colourName,
          size_name: av.sizeName,
          cost_price: av.costPrice ?? Number(product.base_cost_price || 0),
          selling_price: av.sellingPrice ?? Number(product.base_selling_price || 0),
          sale_price: product.sale_price ? Number(product.sale_price) : null,
          reorder_level: av.reorderLevel ?? 2,
          is_default: false,
          is_active: true,
          is_archived: false,
        };
      });

      const { data: added, error: addErr } = await admin
        .from('product_variants')
        .insert(toInsert)
        .select('id, cost_price, reorder_level');

      if (addErr) {
        throw new InternalServerErrorException('Could not add new variants.');
      }

      if (added && added.length > 0) {
        await Promise.all([
          admin.from('product_barcodes').insert(
            added.map((v: any) => ({
              business_id: ctx.businessId,
              variant_id: v.id,
              barcode: generateAutoBarcode(),
              barcode_type: 'code128',
              barcode_source: 'generated',
              is_primary: true,
              is_active: true,
            }))
          ),
          admin.from('stock_levels').insert(
            added.map((v: any) => ({
              business_id: ctx.businessId,
              branch_id: ctx.branchId,
              variant_id: v.id,
              quantity_on_hand: 0,
              quantity_reserved: 0,
              quantity_quarantined: 0,
              quantity_in_transit: 0,
              reorder_level: v.reorder_level ?? 2,
              average_cost: Number(v.cost_price || 0),
            }))
          ),
        ]);
      }
    }

    // Sync product.size_run with active variants
    const { data: activeVars } = await admin
      .from('product_variants')
      .select('size_name')
      .eq('business_id', ctx.businessId)
      .eq('product_id', productId)
      .eq('is_archived', false)
      .is('deleted_at', null);

    const nextSizeRun = [...new Set((activeVars || []).map((v: any) => v.size_name).filter(Boolean))];
    await admin
      .from('products')
      .update({ size_run: nextSizeRun })
      .eq('id', productId)
      .eq('business_id', ctx.businessId);

    return this.getProductDetail(ctx, productId);
  }

  async archiveProduct(ctx: StockContext, productId: string) {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('products')
      .update({ archived_at: new Date().toISOString(), is_active: false })
      .eq('id', productId)
      .eq('business_id', ctx.businessId)
      .is('deleted_at', null)
      .select('id, name, archived_at')
      .maybeSingle();

    if (error || !data) {
      throw new NotFoundException({
        code: 'PRODUCT_NOT_FOUND',
        message: 'Product not found.',
      });
    }

    return { archived: true, productId: data.id, name: data.name, archivedAt: data.archived_at };
  }

  async restoreProduct(ctx: StockContext, productId: string) {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('products')
      .update({ archived_at: null, is_active: true })
      .eq('id', productId)
      .eq('business_id', ctx.businessId)
      .is('deleted_at', null)
      .select('id, name')
      .maybeSingle();

    if (error || !data) {
      throw new NotFoundException({
        code: 'PRODUCT_NOT_FOUND',
        message: 'Archived product not found.',
      });
    }

    return { restored: true, productId: data.id, name: data.name };
  }
}

Injectable()(ProductsService);
Inject(SupabaseProvider)(ProductsService, undefined, 0);
