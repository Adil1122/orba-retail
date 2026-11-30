import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseProvider } from '../common/supabase.provider';
import { CategoriesService } from '../stock/categories.service';
import { ProductsService } from '../stock/products.service';
import {
  assertUuid,
  type CompleteSaleDto,
  type CreateCustomerDto,
  type HoldBillDto,
} from './dto/sell.dto';
import type { SellContext } from './sell-context.guard';

const METHOD_LABELS: Record<string, string> = {
  cash: 'Cash',
  card: 'Card',
  bank_transfer: 'Bank transfer',
  jazzcash: 'JazzCash',
  easypaisa: 'Easypaisa',
  raast: 'Raast',
  khata: 'Khata',
};

function normalizeProductKind(rawKind: unknown, fallbackCategory?: { name?: string; categoryType?: string } | null): 'shoe' | 'bag' | 'shoe_care' {
  const k = String(rawKind || '').trim().toLowerCase();
  if (k === 'shoe' || k === 'shoes' || k === 'footwear') return 'shoe';
  if (k === 'bag' || k === 'bags' || k === 'handbag' || k === 'handbags' || k === 'accessory' || k === 'accessories') {
    return 'bag';
  }
  if (k === 'shoe_care' || k === 'shoecare' || k === 'care') return 'shoe_care';

  const catType = String(fallbackCategory?.categoryType || '').trim().toLowerCase();
  const catName = String(fallbackCategory?.name || '').trim().toLowerCase();
  if (catType === 'bags' || catType === 'bag' || catType === 'piece' || /\bbag\b|\bbags\b|handbag|clutch|backpack|purse|tote/.test(catName)) {
    return 'bag';
  }
  if (catType === 'shoe_care' || /polish|cleaner|care|brush|insol|lace/.test(catName)) {
    return 'shoe_care';
  }
  return 'shoe';
}

function formatMethodLabel(code: unknown): string {
  return METHOD_LABELS[String(code || '').toLowerCase()] || 'Cash';
}

function formatLastActivity(iso: string | null | undefined): string {
  if (!iso) return 'New customer';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recent';
  const diffDays = Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays} days ago`;
  return d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' });
}

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' });
}

function sanitizePostgrestFilter(str: unknown): string {
  return String(str || '')
    .replace(/[%_,()]/g, ' ')
    .trim()
    .slice(0, 80);
}

export class SellService {
  private readonly supabase: SupabaseProvider;
  private readonly productsService: ProductsService;
  private readonly categoriesService: CategoriesService;

  constructor(
    supabaseProvider: SupabaseProvider,
    productsService: ProductsService,
    categoriesService: CategoriesService
  ) {
    this.supabase = supabaseProvider;
    this.productsService = productsService;
    this.categoriesService = categoriesService;
  }

  /**
   * Returns initial POS register context (shop, branch, cashier, categories, next bill preview).
   */
  async getBootstrap(ctx: SellContext) {
    const admin = this.supabase.getAdminClient();

    const [maxBillRes, heldCountRes, recentCountRes] = await Promise.all([
      admin
        .from('sales')
        .select('bill_number')
        .eq('business_id', ctx.businessId)
        .eq('branch_id', ctx.branchId)
        .order('bill_number', { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin
        .from('held_bills')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', ctx.businessId)
        .eq('branch_id', ctx.branchId)
        .eq('status', 'held'),
      admin
        .from('sales')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', ctx.businessId)
        .eq('branch_id', ctx.branchId),
    ]);

    const nextBillNumber = Number(maxBillRes.data?.bill_number || 1000) + 1;

    return {
      shop: {
        businessId: ctx.businessId,
        name: ctx.businessName,
        currency: ctx.currency,
        branchId: ctx.branchId,
        branchName: ctx.branchName,
        branchAddress: ctx.branchAddress,
        branchCity: ctx.branchCity,
        branchPhone: ctx.branchPhone,
        branches: ctx.branches,
      },
      staff: {
        userId: ctx.userId,
        memberId: ctx.memberId,
        name: ctx.staffName,
        role: ctx.roleName,
        roleDisplay: ctx.roleDisplay,
        canSell: ctx.canSell,
        canHighDiscount: ctx.canHighDiscount,
      },
      businessCategories: ctx.businessCategories,
      businessCategorySlugs: ctx.businessCategorySlugs,
      nextBillNumber,
      heldCount: Number(heldCountRes.count || 0),
      salesCount: Number(recentCountRes.count || 0),
    };
  }

  /**
   * Lists active, non-archived sellable products for the authenticated business & branch,
   * filtered by business's assigned categories plus optional search/category/productType filters.
   */
  async listProducts(ctx: SellContext, query: Record<string, any> = {}) {
    const admin = this.supabase.getAdminClient();
    const page = Math.max(1, Number.parseInt(String(query.page ?? ''), 10) || 1);
    const limit = Math.min(250, Math.max(1, Number.parseInt(String(query.limit ?? ''), 10) || 120));
    const qRaw = String(query.q || '').trim();
    const qLower = qRaw.toLowerCase();
    const categoryId = query.categoryId ? String(query.categoryId).trim() : null;
    const subcategoryId = query.subcategoryId ? String(query.subcategoryId).trim() : null;
    const productTypeFilter = query.productType ? String(query.productType).trim().toLowerCase() : null;

    const dbQuery = admin
      .from('products')
      .select(
        'id, sku, name, brand, description, product_kind, department, category_id, subcategory_id, unit_of_measure, size_system, size_run, core_sizes, retail_profile, base_cost_price, base_selling_price, sale_price, is_active, archived_at, created_at, updated_at'
      )
      .eq('business_id', ctx.businessId)
      .eq('is_active', true)
      .is('deleted_at', null)
      .is('archived_at', null)
      .order('updated_at', { ascending: false });

    const { data: rows, error } = await dbQuery;
    if (error) {
      throw new InternalServerErrorException({
        code: 'SELL_PRODUCTS_LOAD_FAILED',
        message: 'Could not load sellable products.',
      });
    }

    const catHelpers = await this.productsService._getCategoryTreeHelpers(admin, ctx.businessId);

    const normalizedRows = (rows || []).map((p: any) => {
      const catRow = p.category_id ? catHelpers.byId.get(p.category_id) : null;
      const normalizedKind = normalizeProductKind(p.product_kind, catRow ? { name: catRow.name, categoryType: catRow.category_type } : null);
      return {
        ...p,
        product_kind: normalizedKind,
      };
    });

    const activeRows = normalizedRows.filter((p: any) => {
      if (productTypeFilter && productTypeFilter !== 'all' && p.product_kind !== productTypeFilter) return false;
      return true;
    });

    const enriched = await this.productsService._enrichProducts(admin, ctx as any, activeRows);

    // Category hierarchy filtering
    let descendantIds: Set<string> | null = null;
    if (categoryId && categoryId !== 'all') {
      descendantIds = catHelpers.collectDescendants(categoryId);
    }

    const filtered = enriched.filter((p: any) => {
      if (!p.variants || p.variants.length === 0) return false;
      if (descendantIds) {
        const matchCat = p.categoryId && descendantIds.has(p.categoryId);
        const matchSub = p.subcategoryId && descendantIds.has(p.subcategoryId);
        if (!matchCat && !matchSub) return false;
      }
      if (subcategoryId && subcategoryId !== 'all') {
        if (p.subcategoryId !== subcategoryId && p.categoryId !== subcategoryId) return false;
      }
      if (qLower) {
        const inProd =
          String(p.name || '').toLowerCase().includes(qLower) ||
          String(p.sku || '').toLowerCase().includes(qLower) ||
          String(p.brand || '').toLowerCase().includes(qLower) ||
          String(p.categoryPath || '').toLowerCase().includes(qLower);
        const inVar = p.variants.some(
          (v: any) =>
            String(v.sku || '').toLowerCase().includes(qLower) ||
            String(v.variantName || '').toLowerCase().includes(qLower) ||
            String(v.colourName || '').toLowerCase().includes(qLower) ||
            String(v.sizeName || '').toLowerCase().includes(qLower) ||
            String(v.barcode || '').toLowerCase().includes(qLower) ||
            (v.barcodes || []).some((b: any) => String(b.barcode || '').toLowerCase().includes(qLower))
        );
        if (!inProd && !inVar) return false;
      }
      return true;
    });

    // Show in-stock products first on POS counter, then sold-out items
    filtered.sort((a: any, b: any) => {
      const aAvail = Number(a.totalAvailable || 0) > 0 ? 1 : 0;
      const bAvail = Number(b.totalAvailable || 0) > 0 ? 1 : 0;
      if (aAvail !== bAvail) return bAvail - aAvail;
      return new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime();
    });

    const total = filtered.length;
    const start = (page - 1) * limit;
    const paged = filtered.slice(start, start + limit).map((p: any) => ({
      ...p,
      effectivePrice: p.salePrice && p.salePrice > 0 ? p.salePrice : p.sellingPrice,
      variants: p.variants.map((v: any) => ({
        ...v,
        effectivePrice:
          v.salePrice && v.salePrice > 0
            ? v.salePrice
            : v.sellingPrice > 0
              ? v.sellingPrice
              : p.salePrice && p.salePrice > 0
                ? p.salePrice
                : p.sellingPrice,
      })),
    }));

    return {
      products: paged,
      total,
      page,
      limit,
      hasMore: start + limit < total,
      businessCategories: ctx.businessCategories,
    };
  }

  /**
   * Returns a single sellable product with live branch variant quantities.
   */
  async getProduct(ctx: SellContext, productId: string) {
    const id = assertUuid(productId, 'productId');
    const admin = this.supabase.getAdminClient();

    const { data: product, error } = await admin
      .from('products')
      .select(
        'id, sku, name, brand, description, product_kind, department, category_id, subcategory_id, unit_of_measure, size_system, size_run, core_sizes, retail_profile, base_cost_price, base_selling_price, sale_price, is_active, archived_at, created_at, updated_at'
      )
      .eq('business_id', ctx.businessId)
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (error || !product) {
      throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Product not found.' });
    }
    if (product.archived_at || !product.is_active) {
      throw new BadRequestException({
        code: 'PRODUCT_ARCHIVED',
        message: 'This article is archived and cannot be sold.',
      });
    }

    const catHelpers = await this.productsService._getCategoryTreeHelpers(admin, ctx.businessId);
    const catRow = product.category_id ? catHelpers.byId.get(product.category_id) : null;
    const normalizedProduct = {
      ...product,
      product_kind: normalizeProductKind(
        product.product_kind,
        catRow ? { name: catRow.name, categoryType: catRow.category_type } : null
      ),
    };

    const [enriched] = await this.productsService._enrichProducts(admin, ctx as any, [normalizedProduct]);
    return {
      product: {
        ...enriched,
        effectivePrice: enriched.salePrice && enriched.salePrice > 0 ? enriched.salePrice : enriched.sellingPrice,
        variants: (enriched.variants || []).map((v: any) => ({
          ...v,
          effectivePrice:
            v.salePrice && v.salePrice > 0
              ? v.salePrice
              : v.sellingPrice > 0
                ? v.sellingPrice
                : enriched.salePrice && enriched.salePrice > 0
                  ? enriched.salePrice
                  : enriched.sellingPrice,
        })),
      },
    };
  }

  /**
   * Returns live branch stock for a single variant.
   */
  async getVariantStock(ctx: SellContext, variantId: string) {
    const id = assertUuid(variantId, 'variantId');
    const admin = this.supabase.getAdminClient();

    const { data: variant } = await admin
      .from('product_variants')
      .select('id, product_id, sku, variant_name, colour_name, size_name, selling_price, sale_price, is_active, is_archived')
      .eq('business_id', ctx.businessId)
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (!variant) {
      throw new NotFoundException({ code: 'VARIANT_NOT_FOUND', message: 'Variant not found.' });
    }

    const { data: sl } = await admin
      .from('stock_levels')
      .select('quantity_on_hand, quantity_reserved, quantity_quarantined, quantity_in_transit')
      .eq('business_id', ctx.businessId)
      .eq('branch_id', ctx.branchId)
      .eq('variant_id', id)
      .maybeSingle();

    const onHand = Number(sl?.quantity_on_hand || 0);
    const reserved = Number(sl?.quantity_reserved || 0);
    const quarantined = Number(sl?.quantity_quarantined || 0);
    const available = Math.max(0, onHand - reserved - quarantined);

    return {
      variantId: id,
      productId: variant.product_id,
      sku: variant.sku,
      onHand,
      reserved,
      quarantined,
      available,
      isSellable: Boolean(variant.is_active && !variant.is_archived && available > 0),
    };
  }

  /**
   * Looks up a barcode or exact variant SKU scoped to the authenticated business.
   */
  async lookupBarcode(ctx: SellContext, rawCode: string) {
    const code = String(rawCode || '').trim();
    if (!code || code.length > 80) {
      throw new BadRequestException({ code: 'INVALID_BARCODE', message: 'Enter or scan a valid barcode.' });
    }

    const admin = this.supabase.getAdminClient();

    // 1. Exact lookup on active product_barcodes
    let variantId: string | null = null;
    const { data: bcRows } = await admin
      .from('product_barcodes')
      .select('id, variant_id, barcode, is_active')
      .eq('business_id', ctx.businessId)
      .eq('is_active', true)
      .ilike('barcode', code)
      .limit(2);

    if (bcRows && bcRows.length > 1) {
      throw new ConflictException({
        code: 'BARCODE_CONFLICT',
        message: 'Multiple variants share this barcode. Review it in Stock.',
      });
    }
    if (bcRows && bcRows.length === 1) {
      variantId = bcRows[0].variant_id;
    }

    // 2. Fallback exact lookup on variant SKU
    if (!variantId) {
      const { data: varRows } = await admin
        .from('product_variants')
        .select('id')
        .eq('business_id', ctx.businessId)
        .is('deleted_at', null)
        .ilike('sku', code)
        .limit(2);

      if (varRows && varRows.length === 1) {
        variantId = varRows[0].id;
      }
    }

    if (!variantId) {
      throw new NotFoundException({
        code: 'BARCODE_NOT_FOUND',
        message: `Barcode "${code}" is not linked to any product.`,
      });
    }

    const { data: varRow } = await admin
      .from('product_variants')
      .select('id, product_id, is_active, is_archived')
      .eq('business_id', ctx.businessId)
      .eq('id', variantId)
      .is('deleted_at', null)
      .maybeSingle();

    if (!varRow) {
      throw new NotFoundException({ code: 'BARCODE_NOT_FOUND', message: 'Variant no longer exists.' });
    }

    const { data: prodRow } = await admin
      .from('products')
      .select(
        'id, sku, name, brand, description, product_kind, department, category_id, subcategory_id, unit_of_measure, size_system, size_run, core_sizes, retail_profile, base_cost_price, base_selling_price, sale_price, is_active, archived_at, created_at, updated_at'
      )
      .eq('business_id', ctx.businessId)
      .eq('id', varRow.product_id)
      .is('deleted_at', null)
      .maybeSingle();

    if (!prodRow) {
      throw new NotFoundException({ code: 'BARCODE_NOT_FOUND', message: 'Product not found.' });
    }
    if (prodRow.archived_at || !prodRow.is_active || varRow.is_archived || !varRow.is_active) {
      throw new BadRequestException({
        code: 'PRODUCT_ARCHIVED',
        message: `"${prodRow.name}" is archived. Restore it in Stock before selling.`,
      });
    }
    const catHelpers = await this.productsService._getCategoryTreeHelpers(admin, ctx.businessId);
    const catRow = prodRow.category_id ? catHelpers.byId.get(prodRow.category_id) : null;
    const normalizedProdRow = {
      ...prodRow,
      product_kind: normalizeProductKind(
        prodRow.product_kind,
        catRow ? { name: catRow.name, categoryType: catRow.category_type } : null
      ),
    };

    const [enriched] = await this.productsService._enrichProducts(admin, ctx as any, [normalizedProdRow]);
    const matchedVariant = (enriched?.variants || []).find((v: any) => v.id === variantId);
    if (!matchedVariant) {
      throw new NotFoundException({ code: 'BARCODE_NOT_FOUND', message: 'Variant not available for sale.' });
    }

    const effectivePrice =
      matchedVariant.salePrice && matchedVariant.salePrice > 0
        ? matchedVariant.salePrice
        : matchedVariant.sellingPrice > 0
          ? matchedVariant.sellingPrice
          : enriched.salePrice && enriched.salePrice > 0
            ? enriched.salePrice
            : enriched.sellingPrice;

    return {
      barcode: code,
      product: {
        ...enriched,
        effectivePrice: enriched.salePrice && enriched.salePrice > 0 ? enriched.salePrice : enriched.sellingPrice,
      },
      variant: {
        ...matchedVariant,
        effectivePrice,
      },
    };
  }

  /**
   * Lists dynamic categories filtered to the business's assigned categories with active sellable product counts.
   */
  async listCategories(ctx: SellContext) {
    const [catData, prodData] = await Promise.all([
      this.categoriesService.listCategories(ctx as any),
      this.listProducts(ctx, { limit: 250 }),
    ]);

    const products: any[] = prodData.products || [];
    const allowedSlugs = new Set(ctx.businessCategorySlugs || ['footwear']);

    const allCats: any[] = catData.categories || [];

    // Build descendant map so parent category counts include subcategory products
    const childrenByParent = new Map<string, string[]>();
    for (const c of allCats) {
      if (c.parentId) {
        const arr = childrenByParent.get(c.parentId) || [];
        arr.push(c.id);
        childrenByParent.set(c.parentId, arr);
      }
    }

    const collectSubtree = (rootId: string): Set<string> => {
      const set = new Set<string>([rootId]);
      const q = [rootId];
      while (q.length) {
        const cur = q.shift()!;
        for (const kid of childrenByParent.get(cur) || []) {
          if (!set.has(kid)) {
            set.add(kid);
            q.push(kid);
          }
        }
      }
      return set;
    };

    const categories = allCats
      .map((c: any) => {
        const subtree = collectSubtree(c.id);
        const sellableCount = products.filter(
          (p) => (p.categoryId && subtree.has(p.categoryId)) || (p.subcategoryId && subtree.has(p.subcategoryId))
        ).length;
        return {
          ...c,
          sellableCount,
        };
      })
      .filter((c: any) => {
        if (c.sellableCount > 0) return true;
        const grp = String(c.categoryType || c.productGroup || 'footwear').toLowerCase();
        if (grp === 'shoe_care' || grp === 'footwear') return allowedSlugs.has('footwear');
        if (grp === 'bags') return allowedSlugs.has('bags');
        return true;
      });

    return {
      categories,
      totalSellableProducts: products.length,
      businessCategories: ctx.businessCategories,
    };
  }

  /**
   * Searches or lists customers belonging to the authenticated business.
   */
  async listCustomers(ctx: SellContext, query: Record<string, any> = {}) {
    const admin = this.supabase.getAdminClient();
    const q = sanitizePostgrestFilter(query.q || '');
    const limit = Math.min(50, Math.max(1, Number.parseInt(String(query.limit ?? ''), 10) || 25));

    let dbQuery = admin
      .from('customers')
      .select('id, full_name, phone, email, city, notes, khata_balance, refund_owed, last_activity_at, created_at')
      .eq('business_id', ctx.businessId)
      .eq('is_active', true)
      .is('deleted_at', null)
      .order('last_activity_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(limit);

    if (q) {
      const digitsOnly = q.replace(/\D/g, '');
      const phoneSearch = digitsOnly.length >= 3 ? digitsOnly.replace(/^92/, '').replace(/^0/, '') : null;
      if (phoneSearch) {
        dbQuery = dbQuery.or(`phone.ilike.%${phoneSearch}%,full_name.ilike.%${q}%`);
      } else {
        dbQuery = dbQuery.or(`full_name.ilike.%${q}%,phone.ilike.%${q}%`);
      }
    }

    const { data, error } = await dbQuery;
    if (error) {
      throw new InternalServerErrorException({
        code: 'CUSTOMERS_LOAD_FAILED',
        message: 'Could not load customers.',
      });
    }

    const customers = (data || []).map((c: any) => ({
      id: c.id,
      name: c.full_name,
      fullName: c.full_name,
      phone: c.phone || '',
      email: c.email || null,
      city: c.city || null,
      notes: c.notes || null,
      khata: Number(c.khata_balance || 0),
      khataBalance: Number(c.khata_balance || 0),
      refundOwed: Number(c.refund_owed || 0),
      last: formatLastActivity(c.last_activity_at || c.created_at),
      lastActivityAt: c.last_activity_at || c.created_at,
    }));

    return { customers };
  }

  /**
   * Creates a customer scoped to the authenticated business, enforcing phone uniqueness.
   */
  async createCustomer(ctx: SellContext, dto: CreateCustomerDto) {
    const admin = this.supabase.getAdminClient();

    const { data: existing } = await admin
      .from('customers')
      .select('id, full_name, phone, khata_balance, last_activity_at')
      .eq('business_id', ctx.businessId)
      .eq('phone', dto.phone)
      .is('deleted_at', null)
      .maybeSingle();

    if (existing) {
      throw new ConflictException({
        code: 'CUSTOMER_PHONE_EXISTS',
        message: `A customer with ${dto.phone} (${existing.full_name}) already exists.`,
        existingCustomer: {
          id: existing.id,
          name: existing.full_name,
          fullName: existing.full_name,
          phone: existing.phone,
          khata: Number(existing.khata_balance || 0),
          khataBalance: Number(existing.khata_balance || 0),
          last: formatLastActivity(existing.last_activity_at),
        },
      });
    }

    const notesWithConsent = dto.whatsappConsent
      ? [dto.notes, 'WhatsApp receipts consented'].filter(Boolean).join(' · ')
      : dto.notes;

    const { data: created, error } = await admin
      .from('customers')
      .insert({
        business_id: ctx.businessId,
        branch_id: ctx.branchId,
        full_name: dto.fullName,
        phone: dto.phone,
        email: dto.email,
        city: dto.city,
        notes: notesWithConsent || null,
        khata_balance: 0,
        last_activity_at: new Date().toISOString(),
        is_active: true,
      })
      .select('id, full_name, phone, email, city, notes, khata_balance, last_activity_at, created_at')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new ConflictException({
          code: 'CUSTOMER_PHONE_EXISTS',
          message: 'A customer with this phone number already exists.',
        });
      }
      throw new InternalServerErrorException({
        code: 'CUSTOMER_CREATE_FAILED',
        message: 'Could not save customer. Please try again.',
      });
    }

    return {
      customer: {
        id: created.id,
        name: created.full_name,
        fullName: created.full_name,
        phone: created.phone || '',
        email: created.email || null,
        city: created.city || null,
        notes: created.notes || null,
        khata: Number(created.khata_balance || 0),
        khataBalance: Number(created.khata_balance || 0),
        last: 'Today',
        whatsapp: dto.whatsappConsent,
      },
    };
  }

  /**
   * Lists active held/parked bills for the current branch.
   */
  async listHeldBills(ctx: SellContext) {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('held_bills')
      .select(
        'id, hold_number, customer_id, cart_payload, discount_payload, note, status, held_at, customers(id, full_name, phone, khata_balance)'
      )
      .eq('business_id', ctx.businessId)
      .eq('branch_id', ctx.branchId)
      .eq('status', 'held')
      .order('held_at', { ascending: false })
      .limit(30);

    if (error) {
      throw new InternalServerErrorException({
        code: 'HELD_BILLS_LOAD_FAILED',
        message: 'Could not load held bills.',
      });
    }

    const heldBills = (data || []).map((row: any) => {
      const items: any[] = Array.isArray(row.cart_payload) ? row.cart_payload : [];
      const subtotal = items.reduce(
        (sum, it) =>
          sum + Math.max(0, Number(it.unitPrice || 0) * Number(it.quantity || 0) - Number(it.lineDiscount || 0)),
        0
      );
      const disc = row.discount_payload || null;
      let discAmt = 0;
      if (disc && Number(disc.value) > 0) {
        discAmt =
          disc.mode === 'pct' || disc.mode === 'percent'
            ? Math.round((subtotal * Math.min(Number(disc.value), 100)) / 100)
            : Math.min(subtotal, Number(disc.value));
      }
      const total = Math.max(0, Math.round((subtotal - discAmt) * 100) / 100);
      const count = items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);

      return {
        id: row.id,
        holdNumber: row.hold_number,
        billNo: row.hold_number,
        customerId: row.customer_id || null,
        customer: row.customers
          ? {
              id: row.customers.id,
              name: row.customers.full_name,
              phone: row.customers.phone || '',
              khata: Number(row.customers.khata_balance || 0),
            }
          : null,
        customerName: row.customers?.full_name || 'Walk-in',
        items,
        itemsSummary: items
          .map((it) => `${it.name || 'Item'}${Number(it.quantity) > 1 ? ` ×${it.quantity}` : ''}`)
          .join(', '),
        discount: disc,
        note: row.note || '',
        count,
        total,
        heldAt: row.held_at,
        time: formatRelativeTime(row.held_at),
      };
    });

    return { heldBills };
  }

  /**
   * Persists a held/parked bill in public.held_bills.
   */
  async holdBill(ctx: SellContext, dto: HoldBillDto) {
    const admin = this.supabase.getAdminClient();

    if (dto.customerId) {
      const { data: cust } = await admin
        .from('customers')
        .select('id')
        .eq('business_id', ctx.businessId)
        .eq('id', dto.customerId)
        .is('deleted_at', null)
        .maybeSingle();
      if (!cust) {
        throw new BadRequestException({ code: 'INVALID_CUSTOMER', message: 'Selected customer not found.' });
      }
    }

    const { data: lastHold } = await admin
      .from('held_bills')
      .select('hold_number')
      .eq('business_id', ctx.businessId)
      .eq('branch_id', ctx.branchId)
      .order('hold_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    const holdNumber = Number(lastHold?.hold_number || 0) + 1;

    const { data: inserted, error } = await admin
      .from('held_bills')
      .insert({
        business_id: ctx.businessId,
        branch_id: ctx.branchId,
        cashier_member_id: ctx.memberId,
        customer_id: dto.customerId,
        hold_number: holdNumber,
        cart_payload: dto.items,
        discount_payload: dto.discount,
        note: dto.note,
        status: 'held',
        held_at: new Date().toISOString(),
      })
      .select('id, hold_number, held_at')
      .single();

    if (error) {
      throw new InternalServerErrorException({
        code: 'HOLD_BILL_FAILED',
        message: 'Could not hold bill right now.',
      });
    }

    return {
      heldBill: {
        id: inserted.id,
        holdNumber: inserted.hold_number,
        heldAt: inserted.held_at,
      },
    };
  }

  /**
   * Restores a held bill with refreshed live product/variant pricing and stock availability.
   */
  async restoreHeldBill(ctx: SellContext, heldBillId: string) {
    const id = assertUuid(heldBillId, 'heldBillId');
    const admin = this.supabase.getAdminClient();

    const { data: held, error } = await admin
      .from('held_bills')
      .select(
        'id, hold_number, customer_id, cart_payload, discount_payload, note, status, held_at, customers(id, full_name, phone, khata_balance)'
      )
      .eq('business_id', ctx.businessId)
      .eq('branch_id', ctx.branchId)
      .eq('id', id)
      .eq('status', 'held')
      .maybeSingle();

    if (error || !held) {
      throw new NotFoundException({
        code: 'HELD_BILL_NOT_FOUND',
        message: 'Held bill was not found or has already been recalled.',
      });
    }

    const rawItems: any[] = Array.isArray(held.cart_payload) ? held.cart_payload : [];
    const variantIds = [...new Set<string>(rawItems.map((it) => it.variantId).filter(Boolean))];

    let variantsById = new Map<string, any>();
    let stockByVar = new Map<string, any>();

    if (variantIds.length > 0) {
      const [varRes, slRes] = await Promise.all([
        admin
          .from('product_variants')
          .select(
            'id, product_id, sku, variant_name, colour_name, size_name, selling_price, sale_price, is_active, is_archived, products(id, name, sku, product_kind, base_selling_price, sale_price, is_active, archived_at)'
          )
          .eq('business_id', ctx.businessId)
          .in('id', variantIds)
          .is('deleted_at', null),
        admin
          .from('stock_levels')
          .select('variant_id, quantity_on_hand, quantity_reserved, quantity_quarantined')
          .eq('business_id', ctx.businessId)
          .eq('branch_id', ctx.branchId)
          .in('variant_id', variantIds),
      ]);

      variantsById = new Map((varRes.data || []).map((v: any) => [v.id, v]));
      stockByVar = new Map((slRes.data || []).map((s: any) => [s.variant_id, s]));
    }

    const restoredItems: any[] = [];
    const warnings: string[] = [];

    for (const it of rawItems) {
      const v = variantsById.get(it.variantId);
      if (!v || !v.products || v.is_archived || !v.is_active || v.products.archived_at || !v.products.is_active) {
        warnings.push(`Removed "${it.name || 'item'}" because it is no longer active.`);
        continue;
      }
      const sl = stockByVar.get(v.id);
      const available = Math.max(
        0,
        Number(sl?.quantity_on_hand || 0) - Number(sl?.quantity_reserved || 0) - Number(sl?.quantity_quarantined || 0)
      );
      if (available <= 0) {
        warnings.push(`"${v.products.name}" (${v.variant_name || v.size_name || 'Standard'}) is now out of stock.`);
        continue;
      }
      const qty = Math.min(Number(it.quantity || 1), available);
      if (qty < Number(it.quantity || 1)) {
        warnings.push(`Adjusted "${v.products.name}" quantity to ${qty} (available stock).`);
      }

      const unitPrice = Number(
        v.sale_price ?? v.selling_price ?? v.products.sale_price ?? v.products.base_selling_price ?? it.unitPrice ?? 0
      );

      restoredItems.push({
        variantId: v.id,
        productId: v.product_id,
        productType: v.products.product_kind || 'shoe',
        name: v.products.name,
        variantLabel: v.variant_name || [v.colour_name, v.size_name].filter(Boolean).join(' · ') || 'Standard',
        sku: v.sku || v.products.sku || '',
        unitPrice,
        quantity: qty,
        availableStock: available,
        lineDiscount: Math.min(Number(it.lineDiscount || 0), unitPrice * qty),
        note: it.note || '',
      });
    }

    // Mark held bill resumed
    await admin
      .from('held_bills')
      .update({ status: 'resumed', resumed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('business_id', ctx.businessId);

    const heldCustomer: any = held.customers;

    return {
      restored: {
        id: held.id,
        holdNumber: held.hold_number,
        customer: heldCustomer
          ? {
              id: heldCustomer.id,
              name: heldCustomer.full_name,
              phone: heldCustomer.phone || '',
              khata: Number(heldCustomer.khata_balance || 0),
            }
          : null,
        items: restoredItems,
        discount: held.discount_payload || null,
        note: held.note || '',
      },
      warnings,
    };
  }

  /**
   * Discards a held bill.
   */
  async discardHeldBill(ctx: SellContext, heldBillId: string) {
    const id = assertUuid(heldBillId, 'heldBillId');
    const admin = this.supabase.getAdminClient();

    const { data, error } = await admin
      .from('held_bills')
      .update({ status: 'discarded', updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('business_id', ctx.businessId)
      .eq('branch_id', ctx.branchId)
      .eq('status', 'held')
      .select('id')
      .maybeSingle();

    if (error || !data) {
      throw new NotFoundException({ code: 'HELD_BILL_NOT_FOUND', message: 'Held bill not found.' });
    }

    return { discarded: true, id };
  }

  /**
   * Completes a POS sale atomically using pos_complete_sale_tx RPC (with safe fallback if migration 0015 hasn't been applied yet).
   */
  async completeSale(ctx: SellContext, dto: CompleteSaleDto) {
    const admin = this.supabase.getAdminClient();

    const rpcPayload = {
      business_id: ctx.businessId,
      branch_id: ctx.branchId,
      cashier_member_id: ctx.memberId,
      customer_id: dto.customerId,
      held_bill_id: dto.heldBillId,
      shift_id: dto.shiftId,
      client_sync_id: dto.clientSyncId,
      notes: dto.notes,
      can_high_discount: ctx.canHighDiscount,
      render_format: dto.renderFormat,
      items: dto.items,
      payments: dto.payments,
      bill_discount: dto.billDiscount,
    };

    const { data: rpcResult, error: rpcErr } = await admin.rpc('pos_complete_sale_tx', {
      p_payload: rpcPayload,
    });

    if (!rpcErr && rpcResult?.sale_id) {
      const fullSale = await this.getSale(ctx, rpcResult.sale_id);
      return {
        ...fullSale,
        idempotent: Boolean(rpcResult.idempotent),
      };
    }

    // Distinguish real domain validation/stock errors from missing RPC function
    if (rpcErr) {
      const msg = String(rpcErr.message || '');
      const isMissingRpc =
        rpcErr.code === '42883' ||
        rpcErr.code === 'PGRST202' ||
        msg.includes('Could not find the function public.pos_complete_sale_tx');

      const isOutdatedPaymentStatusRpc = msg.includes('sale_payments_status_check');

      if (!isMissingRpc && !isOutdatedPaymentStatusRpc) {
        if (msg.includes('INSUFFICIENT_STOCK')) {
          throw new ConflictException({
            code: 'INSUFFICIENT_STOCK',
            message: msg.replace(/^.*INSUFFICIENT_STOCK:\s*/i, ''),
          });
        }
        throw new BadRequestException({
          code: 'CHECKOUT_REJECTED',
          message: msg || 'Checkout could not be completed. Verify stock and payment amounts.',
        });
      }

      // Safe fallback when migration 0015 hasn't been applied/updated yet in the connected Supabase instance
      return this._completeSaleFallback(ctx, dto);
    }

    throw new InternalServerErrorException({
      code: 'CHECKOUT_FAILED',
      message: 'Could not finalize sale.',
    });
  }

  /**
   * Fallback checkout if migration 0015_sell_pos_atomic_checkout.sql has not been applied yet.
   * Performs server-side price lookup, stock verification, idempotency check, stock deduction,
   * stock_movements, sale_items, sale_discounts, sale_payments, customer khata update, and receipts.
   */
  async _completeSaleFallback(ctx: SellContext, dto: CompleteSaleDto) {
    const admin = this.supabase.getAdminClient();

    // 1. Idempotency check
    if (dto.clientSyncId) {
      const { data: existing } = await admin
        .from('sales')
        .select('id')
        .eq('business_id', ctx.businessId)
        .eq('client_sync_id', dto.clientSyncId)
        .maybeSingle();
      if (existing?.id) {
        const full = await this.getSale(ctx, existing.id);
        return { ...full, idempotent: true };
      }
    }

    // 2. Verify customer if attached
    let customerRow: any = null;
    if (dto.customerId) {
      const { data: c } = await admin
        .from('customers')
        .select('id, full_name, phone, khata_balance')
        .eq('business_id', ctx.businessId)
        .eq('id', dto.customerId)
        .is('deleted_at', null)
        .maybeSingle();
      if (!c) {
        throw new BadRequestException({ code: 'INVALID_CUSTOMER', message: 'Selected customer not found.' });
      }
      customerRow = c;
    }

    // 3. Aggregate by variant_id and verify active products + stock
    const grouped = new Map<
      string,
      { variant_id: string; quantity: number; line_discount: number; notes: string[] }
    >();
    for (const it of dto.items) {
      const cur = grouped.get(it.variant_id) || {
        variant_id: it.variant_id,
        quantity: 0,
        line_discount: 0,
        notes: [],
      };
      cur.quantity += it.quantity;
      cur.line_discount += it.line_discount;
      if (it.note) cur.notes.push(it.note);
      grouped.set(it.variant_id, cur);
    }
    const variantIds = [...grouped.keys()].sort();

    const [varRes, slRes] = await Promise.all([
      admin
        .from('product_variants')
        .select(
          'id, product_id, sku, variant_name, colour_name, size_name, cost_price, selling_price, sale_price, is_active, is_archived, products(id, name, sku, base_cost_price, base_selling_price, sale_price, is_active, archived_at)'
        )
        .eq('business_id', ctx.businessId)
        .in('id', variantIds)
        .is('deleted_at', null),
      admin
        .from('stock_levels')
        .select('id, variant_id, quantity_on_hand, quantity_reserved, quantity_quarantined, average_cost')
        .eq('business_id', ctx.businessId)
        .eq('branch_id', ctx.branchId)
        .in('variant_id', variantIds),
    ]);

    const varMap = new Map<string, any>((varRes.data || []).map((v: any) => [v.id, v]));
    const slMap = new Map<string, any>((slRes.data || []).map((s: any) => [s.variant_id, s]));

    const computedLines: any[] = [];
    let netSubtotal = 0;
    let lineDiscTotal = 0;

    for (const vid of variantIds) {
      const reqLine = grouped.get(vid)!;
      const v = varMap.get(vid);
      if (!v || !v.products) {
        throw new BadRequestException({ code: 'VARIANT_NOT_FOUND', message: 'One of the cart items no longer exists.' });
      }
      if (v.is_archived || !v.is_active || v.products.archived_at || !v.products.is_active) {
        throw new BadRequestException({
          code: 'PRODUCT_ARCHIVED',
          message: `"${v.products.name}" is archived or inactive.`,
        });
      }
      const sl = slMap.get(vid);
      const available = Math.max(
        0,
        Number(sl?.quantity_on_hand || 0) - Number(sl?.quantity_reserved || 0) - Number(sl?.quantity_quarantined || 0)
      );
      if (!sl || available < reqLine.quantity) {
        throw new ConflictException({
          code: 'INSUFFICIENT_STOCK',
          message: `"${v.products.name}" (${v.variant_name || v.size_name || 'Standard'}) only has ${available} available.`,
        });
      }

      const origPrice = Number(v.selling_price ?? v.products.base_selling_price ?? 0);
      const unitPrice = Number(
        v.sale_price ?? v.selling_price ?? v.products.sale_price ?? v.products.base_selling_price ?? 0
      );
      if (unitPrice <= 0) {
        throw new BadRequestException({
          code: 'INVALID_PRICE',
          message: `"${v.products.name}" has no valid selling price.`,
        });
      }
      const gross = Math.round(unitPrice * reqLine.quantity * 100) / 100;
      if (reqLine.line_discount > gross) {
        throw new BadRequestException({
          code: 'INVALID_DISCOUNT',
          message: `Line discount exceeds line total for "${v.products.name}".`,
        });
      }
      if (!ctx.canHighDiscount && reqLine.line_discount > 200) {
        throw new BadRequestException({
          code: 'DISCOUNT_LIMIT',
          message: 'Line discount above Rs 200 requires owner or manager role.',
        });
      }

      const lineTotal = Math.round((gross - reqLine.line_discount) * 100) / 100;
      netSubtotal += lineTotal;
      lineDiscTotal += reqLine.line_discount;

      computedLines.push({
        stockLevelId: sl.id,
        currentOnHand: Number(sl.quantity_on_hand || 0),
        productId: v.product_id,
        variantId: v.id,
        productName: v.products.name,
        variantLabel: v.variant_name || [v.colour_name, v.size_name].filter(Boolean).join(' · ') || 'Standard',
        sku: v.sku || v.products.sku || '',
        unitCost: Number(sl.average_cost || v.cost_price || v.products.base_cost_price || 0),
        originalPrice: origPrice,
        unitPrice,
        quantity: reqLine.quantity,
        lineDiscount: reqLine.line_discount,
        lineTotal,
        note: reqLine.notes.join(' · ') || null,
      });
    }

    // 4. Bill discount
    let billDiscAmt = 0;
    if (dto.billDiscount && dto.billDiscount.value > 0) {
      if (dto.billDiscount.mode === 'percent') {
        if (!ctx.canHighDiscount && dto.billDiscount.value > 10) {
          throw new BadRequestException({
            code: 'DISCOUNT_LIMIT',
            message: 'Discounts above 10% require owner or manager role.',
          });
        }
        billDiscAmt = Math.round(((netSubtotal * dto.billDiscount.value) / 100) * 100) / 100;
      } else {
        if (dto.billDiscount.value > netSubtotal) {
          throw new BadRequestException({
            code: 'INVALID_DISCOUNT',
            message: 'Bill discount cannot exceed subtotal.',
          });
        }
        if (!ctx.canHighDiscount && dto.billDiscount.value > 1000) {
          throw new BadRequestException({
            code: 'DISCOUNT_LIMIT',
            message: 'Discounts above Rs 1,000 require owner or manager role.',
          });
        }
        billDiscAmt = Math.round(dto.billDiscount.value * 100) / 100;
      }
    }

    const totalDiscount = Math.round((lineDiscTotal + billDiscAmt) * 100) / 100;
    const totalAmount = Math.max(0, Math.round((netSubtotal - billDiscAmt) * 100) / 100);

    // 5. Payments
    let paidNonKhata = 0;
    let khataAmt = 0;
    let cashAlloc = 0;
    let cashTend = 0;
    for (const p of dto.payments) {
      if (p.method_code === 'khata') {
        khataAmt += p.amount;
      } else {
        paidNonKhata += p.amount;
        if (p.method_code === 'cash') {
          cashAlloc += p.amount;
          cashTend += Math.max(p.tendered_amount ?? p.amount, p.amount);
        }
      }
    }

    if (Math.round((paidNonKhata + khataAmt) * 100) / 100 < totalAmount) {
      throw new BadRequestException({
        code: 'INSUFFICIENT_PAYMENT',
        message: 'Payment amount is less than bill total.',
      });
    }

    const dueAmount = Math.round(khataAmt * 100) / 100;
    const paidAmount = Math.min(Math.round(paidNonKhata * 100) / 100, Math.max(0, totalAmount - dueAmount));
    const changeGiven = Math.max(0, Math.round((cashTend - cashAlloc) * 100) / 100);

    // 6. Generate bill_number
    const { data: maxSale } = await admin
      .from('sales')
      .select('bill_number')
      .eq('branch_id', ctx.branchId)
      .order('bill_number', { ascending: false })
      .limit(1)
      .maybeSingle();
    const billNumber = Number(maxSale?.bill_number || 1000) + 1;
    const soldAt = new Date().toISOString();

    const { data: saleRow, error: saleErr } = await admin
      .from('sales')
      .insert({
        business_id: ctx.businessId,
        branch_id: ctx.branchId,
        shift_id: dto.shiftId,
        customer_id: dto.customerId,
        cashier_member_id: ctx.memberId,
        bill_number: billNumber,
        status: 'completed',
        subtotal_amount: Math.round((netSubtotal + lineDiscTotal) * 100) / 100,
        discount_amount: totalDiscount,
        tax_amount: 0,
        total_amount: totalAmount,
        paid_amount: paidAmount,
        due_amount: dueAmount,
        change_given: changeGiven,
        refunded_amount: 0,
        fbr_status: 'not_required',
        client_sync_id: dto.clientSyncId,
        offline_pending: false,
        notes: dto.notes,
        sold_at: soldAt,
      })
      .select('id')
      .single();

    if (saleErr || !saleRow?.id) {
      throw new InternalServerErrorException({ code: 'SALE_INSERT_FAILED', message: 'Could not save sale.' });
    }

    const saleId: string = saleRow.id;
    const deductedStock: any[] = [];

    try {
      // Optimistically guarded stock deduction + sale items + stock movements
      for (const ln of computedLines) {
        const { data: updatedSl, error: slErr } = await admin
          .from('stock_levels')
          .update({
            quantity_on_hand: ln.currentOnHand - ln.quantity,
            updated_at: soldAt,
          })
          .eq('id', ln.stockLevelId)
          .eq('quantity_on_hand', ln.currentOnHand)
          .select('id')
          .maybeSingle();

        if (slErr || !updatedSl) {
          throw new ConflictException({
            code: 'STOCK_CONCURRENCY_CONFLICT',
            message: `Stock changed while checking out "${ln.productName}". Please refresh and try again.`,
          });
        }
        deductedStock.push(ln);
      }

      const { data: insertedItems, error: itemsErr } = await admin
        .from('sale_items')
        .insert(
          computedLines.map((ln) => ({
            business_id: ctx.businessId,
            sale_id: saleId,
            product_id: ln.productId,
            variant_id: ln.variantId,
            product_name_snapshot: ln.productName,
            variant_label_snapshot: ln.variantLabel,
            sku_snapshot: ln.sku,
            unit_cost_snapshot: ln.unitCost,
            unit_price: ln.unitPrice,
            original_unit_price: ln.originalPrice,
            quantity: ln.quantity,
            line_discount_amount: ln.lineDiscount,
            tax_amount: 0,
            line_total: ln.lineTotal,
            note: ln.note,
          }))
        )
        .select('id, variant_id');

      if (itemsErr) throw itemsErr;

      await admin.from('stock_movements').insert(
        computedLines.map((ln) => ({
          business_id: ctx.businessId,
          branch_id: ctx.branchId,
          variant_id: ln.variantId,
          movement_type: 'sale',
          quantity_delta: -ln.quantity,
          unit_cost: ln.unitCost,
          reference_type: 'sale',
          reference_id: saleId,
          reason: `POS Sale Bill #${billNumber}`,
          performed_by: ctx.memberId,
        }))
      );

      const discountRows: any[] = [];
      const itemIdByVar = new Map<string, string>(
        (insertedItems || []).map((i: any) => [i.variant_id, i.id])
      );
      for (const ln of computedLines) {
        if (ln.lineDiscount > 0) {
          discountRows.push({
            business_id: ctx.businessId,
            sale_id: saleId,
            sale_item_id: itemIdByVar.get(ln.variantId) || null,
            discount_scope: 'item',
            discount_mode: 'fixed',
            discount_value: ln.lineDiscount,
            discount_amount: ln.lineDiscount,
            reason: ln.note || 'Line discount',
            applied_by: ctx.memberId,
          });
        }
      }
      if (billDiscAmt > 0 && dto.billDiscount) {
        discountRows.push({
          business_id: ctx.businessId,
          sale_id: saleId,
          sale_item_id: null,
          discount_scope: 'bill',
          discount_mode: dto.billDiscount.mode,
          discount_value: dto.billDiscount.value,
          discount_amount: billDiscAmt,
          reason: dto.billDiscount.reason,
          applied_by: ctx.memberId,
        });
      }
      if (discountRows.length > 0) {
        await admin.from('sale_discounts').insert(discountRows);
      }

      const { error: payErr } = await admin.from('sale_payments').insert(
        dto.payments.map((p) => ({
          business_id: ctx.businessId,
          branch_id: ctx.branchId,
          sale_id: saleId,
          shift_id: dto.shiftId,
          method_code: p.method_code,
          amount: p.amount,
          tendered_amount: p.method_code === 'cash' ? (p.tendered_amount ?? p.amount) : p.amount,
          reference_no: p.reference_no,
          status: 'settled',
          recorded_by: ctx.memberId,
          paid_at: soldAt,
        }))
      );
      if (payErr) throw payErr;

      if (customerRow) {
        await admin
          .from('customers')
          .update({
            khata_balance: Number(customerRow.khata_balance || 0) + dueAmount,
            last_activity_at: soldAt,
            updated_at: soldAt,
          })
          .eq('id', customerRow.id)
          .eq('business_id', ctx.businessId);
      }

      if (dto.heldBillId) {
        await admin
          .from('held_bills')
          .update({ status: 'resumed', resumed_at: soldAt, updated_at: soldAt })
          .eq('id', dto.heldBillId)
          .eq('business_id', ctx.businessId);
      }

      const receiptNumber = `RCP-${billNumber}`;
      await admin.from('receipts').insert({
        business_id: ctx.businessId,
        branch_id: ctx.branchId,
        sale_id: saleId,
        receipt_number: receiptNumber,
        render_format: dto.renderFormat,
        payload: {
          bill_number: billNumber,
          receipt_number: receiptNumber,
          shop: {
            name: ctx.businessName,
            branch: ctx.branchName,
            address: ctx.branchAddress,
            city: ctx.branchCity,
            phone: ctx.branchPhone,
            currency: ctx.currency,
          },
          customer: customerRow
            ? { id: customerRow.id, name: customerRow.full_name, phone: customerRow.phone }
            : null,
          items: computedLines.map((ln) => ({
            name: ln.productName,
            variant: ln.variantLabel,
            sku: ln.sku,
            quantity: ln.quantity,
            unit_price: ln.unitPrice,
            line_discount: ln.lineDiscount,
            line_total: ln.lineTotal,
          })),
          payments: dto.payments,
          subtotal_amount: Math.round((netSubtotal + lineDiscTotal) * 100) / 100,
          discount_amount: totalDiscount,
          total_amount: totalAmount,
          paid_amount: paidAmount,
          due_amount: dueAmount,
          change_given: changeGiven,
          notes: dto.notes,
          sold_at: soldAt,
        },
        generated_at: soldAt,
      });
    } catch (err) {
      // Compensating rollback for any deducted stock & orphan sale header
      for (const ln of deductedStock) {
        await admin
          .from('stock_levels')
          .update({ quantity_on_hand: ln.currentOnHand })
          .eq('id', ln.stockLevelId);
      }
      await admin.from('sales').delete().eq('id', saleId).eq('business_id', ctx.businessId);
      if (err instanceof ConflictException || err instanceof BadRequestException) throw err;
      throw new InternalServerErrorException({
        code: 'CHECKOUT_ROLLBACK',
        message: 'Checkout failed safely without modifying stock. Please try again.',
      });
    }

    const fullSale = await this.getSale(ctx, saleId);
    return { ...fullSale, idempotent: false };
  }

  /**
   * Lists recent sales for the authenticated business & branch.
   */
  async listSales(ctx: SellContext, query: Record<string, any> = {}) {
    const admin = this.supabase.getAdminClient();
    const limit = Math.min(50, Math.max(1, Number.parseInt(String(query.limit ?? ''), 10) || 20));
    const q = sanitizePostgrestFilter(query.q || '');

    let dbQuery = admin
      .from('sales')
      .select(
        'id, bill_number, status, subtotal_amount, discount_amount, tax_amount, total_amount, paid_amount, due_amount, change_given, notes, sold_at, customer_id, customers(id, full_name, phone), sale_payments(method_code, amount, reference_no), sale_items(id, quantity)'
      )
      .eq('business_id', ctx.businessId)
      .eq('branch_id', ctx.branchId)
      .order('sold_at', { ascending: false })
      .limit(limit);

    if (q && /^\d+$/.test(q)) {
      dbQuery = dbQuery.eq('bill_number', Number(q));
    }

    const { data, error } = await dbQuery;
    if (error) {
      throw new InternalServerErrorException({
        code: 'SALES_LIST_FAILED',
        message: 'Could not load recent sales.',
      });
    }

    const sales = (data || []).map((s: any) => {
      const payments = Array.isArray(s.sale_payments) ? s.sale_payments : [];
      const primaryMethod =
        payments.length > 1
          ? 'Split'
          : payments[0]
            ? formatMethodLabel(payments[0].method_code)
            : 'Cash';
      const itemCount = (s.sale_items || []).reduce((acc: number, i: any) => acc + Number(i.quantity || 0), 0);

      return {
        id: s.id,
        billNo: Number(s.bill_number),
        billNumber: Number(s.bill_number),
        status: s.status,
        subtotal: Number(s.subtotal_amount || 0),
        discount: Number(s.discount_amount || 0),
        tax: Number(s.tax_amount || 0),
        total: Number(s.total_amount || 0),
        paidAmount: Number(s.paid_amount || 0),
        dueAmount: Number(s.due_amount || 0),
        change: Number(s.change_given || 0),
        itemCount,
        method: primaryMethod,
        customer: s.customers
          ? { id: s.customers.id, name: s.customers.full_name, phone: s.customers.phone || '' }
          : null,
        notes: s.notes || '',
        soldAt: s.sold_at,
        time: formatRelativeTime(s.sold_at),
      };
    });

    return { sales };
  }

  /**
   * Fetches full persisted sale & receipt detail by ID scoped to ctx.businessId.
   */
  async getSale(ctx: SellContext, saleId: string) {
    const id = assertUuid(saleId, 'saleId');
    const admin = this.supabase.getAdminClient();

    const { data: sale, error } = await admin
      .from('sales')
      .select(
        'id, business_id, branch_id, bill_number, status, subtotal_amount, discount_amount, tax_amount, total_amount, paid_amount, due_amount, change_given, fbr_status, fbr_invoice_no, notes, sold_at, customer_id, cashier_member_id, customers(id, full_name, phone, khata_balance)'
      )
      .eq('business_id', ctx.businessId)
      .eq('id', id)
      .maybeSingle();

    if (error || !sale) {
      throw new NotFoundException({ code: 'SALE_NOT_FOUND', message: 'Sale record not found.' });
    }

    const [itemsRes, discountsRes, paymentsRes, receiptRes, cashierRes] = await Promise.all([
      admin
        .from('sale_items')
        .select(
          'id, product_id, variant_id, product_name_snapshot, variant_label_snapshot, sku_snapshot, unit_price, original_unit_price, quantity, line_discount_amount, tax_amount, line_total, note'
        )
        .eq('business_id', ctx.businessId)
        .eq('sale_id', id)
        .order('created_at', { ascending: true }),
      admin
        .from('sale_discounts')
        .select('id, sale_item_id, discount_scope, discount_mode, discount_value, discount_amount, reason')
        .eq('business_id', ctx.businessId)
        .eq('sale_id', id),
      admin
        .from('sale_payments')
        .select('id, method_code, amount, tendered_amount, reference_no, status, paid_at')
        .eq('business_id', ctx.businessId)
        .eq('sale_id', id)
        .order('created_at', { ascending: true }),
      admin
        .from('receipts')
        .select('id, receipt_number, render_format, payload, generated_at')
        .eq('business_id', ctx.businessId)
        .eq('sale_id', id)
        .order('generated_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      sale.cashier_member_id
        ? admin
            .from('business_members')
            .select('user_id, user_profiles:user_id(full_name)')
            .eq('id', sale.cashier_member_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const items = (itemsRes.data || []).map((i: any) => ({
      id: i.id,
      productId: i.product_id,
      variantId: i.variant_id,
      name: i.product_name_snapshot,
      variant: i.variant_label_snapshot || '',
      sku: i.sku_snapshot || '',
      price: Number(i.unit_price || 0),
      originalPrice: Number(i.original_unit_price || i.unit_price || 0),
      qty: Number(i.quantity || 0),
      disc: Number(i.line_discount_amount || 0),
      total: Number(i.line_total || 0),
      note: i.note || '',
    }));

    const payments = (paymentsRes.data || []).map((p: any) => ({
      id: p.id,
      methodCode: p.method_code,
      method: formatMethodLabel(p.method_code),
      amount: Number(p.amount || 0),
      tenderedAmount: Number(p.tendered_amount ?? p.amount ?? 0),
      ref: p.reference_no || '',
    }));

    const method = payments.length > 1 ? 'Split' : payments[0]?.method || 'Cash';
    const received = payments.reduce(
      (sum: number, p: any) => sum + (p.methodCode === 'cash' ? p.tenderedAmount : p.amount),
      0
    );
    const count = items.reduce((sum: number, i: any) => sum + i.qty, 0);
    const cashierData: any = cashierRes.data;
    const cashierName = cashierData?.user_profiles?.full_name || ctx.staffName || 'Cashier';
    const saleCustomer: any = sale.customers;

    return {
      sale: {
        id: sale.id,
        billNo: Number(sale.bill_number),
        billNumber: Number(sale.bill_number),
        receiptNumber: receiptRes.data?.receipt_number || `RCP-${sale.bill_number}`,
        receiptId: receiptRes.data?.id || null,
        status: sale.status,
        shop: {
          name: ctx.businessName,
          branch: ctx.branchName,
          address: ctx.branchAddress || '',
          city: ctx.branchCity || '',
          phone: ctx.branchPhone || '',
          currency: ctx.currency,
        },
        staff: cashierName,
        customer: saleCustomer
          ? {
              id: saleCustomer.id,
              name: saleCustomer.full_name,
              phone: saleCustomer.phone || '',
              khata: Number(saleCustomer.khata_balance || 0),
            }
          : null,
        lines: items,
        discounts: discountsRes.data || [],
        parts: payments,
        method,
        count,
        subtotal: Number(sale.subtotal_amount || 0),
        discount: Number(sale.discount_amount || 0),
        goods: Math.max(0, Number(sale.total_amount || 0) - Number(sale.tax_amount || 0)),
        fee: 0,
        tax: Number(sale.tax_amount || 0),
        total: Number(sale.total_amount || 0),
        paidAmount: Number(sale.paid_amount || 0),
        dueAmount: Number(sale.due_amount || 0),
        received,
        change: Number(sale.change_given || 0),
        notes: sale.notes || '',
        soldAt: sale.sold_at,
        dateLabel: new Date(sale.sold_at).toLocaleDateString('en-PK', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
        time: formatRelativeTime(sale.sold_at),
        receiptPayload: receiptRes.data?.payload || null,
      },
    };
  }
}

Injectable()(SellService);
Inject(SupabaseProvider)(SellService, undefined, 0);
Inject(ProductsService)(SellService, undefined, 1);
Inject(CategoriesService)(SellService, undefined, 2);
