import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseProvider } from '../common/supabase.provider';
import type { AssignCategoryDto, CategoryDto } from './dto/stock.dto';
import type { StockContext } from './stock-context.guard';

const VALID_DB_CATEGORY_TYPES = new Set([
  'sc',
  'piece',
  'batch',
  'pack',
  'shade',
  'serial',
  'simple',
]);

/**
 * Maps UI product groups ('footwear', 'bags', 'shoe_care', 'general') to valid
 * public.categories.category_type values compatible with the base CHECK constraint.
 */
function toDbCategoryType(productGroup: unknown): string {
  const g = String(productGroup || 'footwear').trim().toLowerCase();
  if (VALID_DB_CATEGORY_TYPES.has(g)) return g;
  if (g === 'footwear' || g === 'shoe' || g === 'shoes') return 'sc';
  if (g === 'bags' || g === 'bag') return 'piece';
  return 'simple';
}

function fromDbCategory(row: any): string {
  const schema =
    row?.attribute_schema && typeof row.attribute_schema === 'object'
      ? row.attribute_schema
      : {};
  if (schema.product_group) return String(schema.product_group);
  const raw = String(row?.category_type || '').toLowerCase();
  if (raw === 'footwear' || raw === 'bags' || raw === 'shoe_care' || raw === 'general') {
    return raw;
  }
  if (raw === 'sc') return 'footwear';
  if (raw === 'piece') return 'bags';
  return 'shoe_care';
}

function isMissingColumnError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return code === '42703' || code === 'PGRST204' || (msg.includes('column') && msg.includes('does not exist'));
}

export class CategoriesService {
  private readonly supabase: SupabaseProvider;

  constructor(supabaseProvider: SupabaseProvider) {
    this.supabase = supabaseProvider;
  }

  async listCategories(ctx: StockContext, { includeArchived = false }: { includeArchived?: boolean } = {}) {
    const admin = this.supabase.getAdminClient();

    const fetchCategories = async (extendedCols: boolean) => {
      const cols = extendedCols
        ? 'id, parent_id, name, category_type, department, attribute_schema, sort_order, is_active, archived_at, created_at'
        : 'id, parent_id, name, category_type, attribute_schema, sort_order, is_active, created_at';
      let query = admin
        .from('categories')
        .select(cols)
        .eq('business_id', ctx.businessId)
        .is('deleted_at', null)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true });

      if (!includeArchived) {
        query = query.eq('is_active', true);
        if (extendedCols) {
          query = query.is('archived_at', null);
        }
      }
      return query;
    };

    const fetchProducts = async (extendedCols: boolean) => {
      const cols = extendedCols
        ? 'id, category_id, subcategory_id, archived_at'
        : 'id, category_id';
      let q = admin
        .from('products')
        .select(cols)
        .eq('business_id', ctx.businessId)
        .is('deleted_at', null);
      if (extendedCols) {
        q = q.is('archived_at', null);
      }
      return q;
    };

    let [catRes, prodRes]: [any, any] = await Promise.all([fetchCategories(true), fetchProducts(true)]);

    if (catRes.error && isMissingColumnError(catRes.error)) {
      catRes = await fetchCategories(false);
    }
    if (prodRes.error && isMissingColumnError(prodRes.error)) {
      prodRes = await fetchProducts(false);
    }

    if (catRes.error) {
      console.error('[CategoriesService.listCategories]', catRes.error.code, catRes.error.message);
      throw new InternalServerErrorException('Could not load categories.');
    }

    const rows: any[] = catRes.data || [];
    const products: any[] = prodRes.data || [];

    // Direct product counts per category/subcategory
    const directCount = new Map<string, number>();
    for (const p of products) {
      if (p.category_id) {
        directCount.set(p.category_id, (directCount.get(p.category_id) || 0) + 1);
      }
      if (p.subcategory_id && p.subcategory_id !== p.category_id) {
        directCount.set(p.subcategory_id, (directCount.get(p.subcategory_id) || 0) + 1);
      }
    }

    const byId = new Map<string, any>(rows.map((r) => [r.id, r]));
    const childrenByParent = new Map<string, string[]>();
    for (const r of rows) {
      if (r.parent_id) {
        const list = childrenByParent.get(r.parent_id) || [];
        list.push(r.id);
        childrenByParent.set(r.parent_id, list);
      }
    }

    const computeSubtreeCount = (catId: string, visited = new Set<string>()): number => {
      if (visited.has(catId)) return 0;
      visited.add(catId);
      const kids = childrenByParent.get(catId) || [];
      let total = directCount.get(catId) || 0;
      for (const kidId of kids) {
        total += computeSubtreeCount(kidId, visited);
      }
      return total;
    };

    const categories = rows.map((r) => ({
      id: r.id,
      parentId: r.parent_id || null,
      parentName: r.parent_id && byId.has(r.parent_id) ? byId.get(r.parent_id).name : null,
      name: r.name,
      categoryType: fromDbCategory(r),
      department: r.department || r.attribute_schema?.department || 'men',
      sortOrder: r.sort_order ?? 0,
      isActive: Boolean(r.is_active),
      archivedAt: r.archived_at || null,
      directProductCount: directCount.get(r.id) || 0,
      productCount: computeSubtreeCount(r.id),
    }));

    return { categories };
  }

  async createCategory(ctx: StockContext, dto: CategoryDto) {
    const admin = this.supabase.getAdminClient();

    let productGroup = dto.categoryType || 'footwear';
    let department = dto.department || 'men';

    if (dto.parentId) {
      let parentRes: any = await admin
        .from('categories')
        .select('id, business_id, category_type, department, attribute_schema')
        .eq('id', dto.parentId)
        .eq('business_id', ctx.businessId)
        .is('deleted_at', null)
        .maybeSingle();

      if (parentRes.error && isMissingColumnError(parentRes.error)) {
        parentRes = await admin
          .from('categories')
          .select('id, business_id, category_type, attribute_schema')
          .eq('id', dto.parentId)
          .eq('business_id', ctx.businessId)
          .is('deleted_at', null)
          .maybeSingle();
      }

      const parent = parentRes.data;
      if (!parent) {
        throw new BadRequestException({
          code: 'PARENT_NOT_FOUND',
          message: 'Selected parent category does not exist in your business.',
        });
      }
      if (!dto.categoryType) productGroup = fromDbCategory(parent);
      if (!dto.department) {
        department = parent.department || parent.attribute_schema?.department || 'men';
      }
    }

    // Check duplicate name within business (matches uq_categories_business_name on (business_id, lower(name)))
    let dupRes: any = await admin
      .from('categories')
      .select('id, name, is_active, archived_at')
      .eq('business_id', ctx.businessId)
      .ilike('name', dto.name || '')
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();

    if (dupRes.error && isMissingColumnError(dupRes.error)) {
      dupRes = await admin
        .from('categories')
        .select('id, name, is_active')
        .eq('business_id', ctx.businessId)
        .ilike('name', dto.name || '')
        .is('deleted_at', null)
        .limit(1)
        .maybeSingle();
    }

    const existing = dupRes.data;
    if (existing) {
      // If it was previously archived/inactive, reactivate it smoothly instead of failing on unique constraint
      if (!existing.is_active || existing.archived_at) {
        const reactivatePatch: Record<string, any> = {
          parent_id: dto.parentId || null,
          name: dto.name,
          category_type: toDbCategoryType(productGroup),
          attribute_schema: { product_group: productGroup, department },
          sort_order: dto.sortOrder ?? 10,
          is_active: true,
          archived_at: null,
        };
        let reactRes: any = await admin
          .from('categories')
          .update(reactivatePatch)
          .eq('id', existing.id)
          .eq('business_id', ctx.businessId)
          .select('id, parent_id, name, category_type, attribute_schema, sort_order, is_active')
          .single();

        if (reactRes.error && isMissingColumnError(reactRes.error)) {
          const { archived_at: _omit, ...basePatch } = reactivatePatch;
          void _omit;
          reactRes = await admin
            .from('categories')
            .update(basePatch)
            .eq('id', existing.id)
            .eq('business_id', ctx.businessId)
            .select('id, parent_id, name, category_type, attribute_schema, sort_order, is_active')
            .single();
        }

        if (!reactRes.error && reactRes.data) {
          const row = reactRes.data;
          return {
            category: {
              id: row.id,
              parentId: row.parent_id || null,
              name: row.name,
              categoryType: fromDbCategory(row),
              department,
              sortOrder: row.sort_order ?? 0,
              isActive: Boolean(row.is_active),
              archivedAt: null,
              productCount: 0,
            },
          };
        }
      }

      throw new ConflictException({
        code: 'CATEGORY_EXISTS',
        message: `A category named "${existing.name}" already exists.`,
      });
    }

    const dbCategoryType = toDbCategoryType(productGroup);
    const basePayload = {
      business_id: ctx.businessId,
      parent_id: dto.parentId || null,
      name: dto.name,
      category_type: dbCategoryType,
      attribute_schema: {
        product_group: productGroup,
        department,
      },
      sort_order: dto.sortOrder ?? 10,
      is_active: true,
    };

    // Try with extended `department` column first, falling back to base columns if 0011 wasn't applied
    let insertRes: any = await admin
      .from('categories')
      .insert({ ...basePayload, department })
      .select('id, parent_id, name, category_type, department, attribute_schema, sort_order, is_active')
      .single();

    if (insertRes.error && isMissingColumnError(insertRes.error)) {
      insertRes = await admin
        .from('categories')
        .insert(basePayload)
        .select('id, parent_id, name, category_type, attribute_schema, sort_order, is_active')
        .single();
    }

    if (insertRes.error) {
      console.error(
        '[CategoriesService.createCategory]',
        insertRes.error.code,
        insertRes.error.message,
        insertRes.error.details
      );
      if (insertRes.error.code === '23505') {
        throw new ConflictException({
          code: 'CATEGORY_EXISTS',
          message: `A category named "${dto.name}" already exists.`,
        });
      }
      throw new InternalServerErrorException('Could not create category.');
    }

    const created = insertRes.data;
    return {
      category: {
        id: created.id,
        parentId: created.parent_id || null,
        name: created.name,
        categoryType: fromDbCategory(created),
        department: created.department || department,
        sortOrder: created.sort_order ?? 0,
        isActive: Boolean(created.is_active),
        archivedAt: null,
        productCount: 0,
      },
    };
  }

  async updateCategory(ctx: StockContext, categoryId: string, dto: CategoryDto) {
    const admin = this.supabase.getAdminClient();
    const { data: current } = await admin
      .from('categories')
      .select('id, parent_id, name, attribute_schema')
      .eq('id', categoryId)
      .eq('business_id', ctx.businessId)
      .is('deleted_at', null)
      .maybeSingle();

    if (!current) {
      throw new NotFoundException({
        code: 'CATEGORY_NOT_FOUND',
        message: 'Category not found.',
      });
    }

    if (dto.parentId !== undefined && dto.parentId !== null) {
      if (dto.parentId === categoryId) {
        throw new BadRequestException({
          code: 'INVALID_PARENT',
          message: 'A category cannot be its own parent.',
        });
      }
      // Prevent circular nesting
      const { data: allCats } = await admin
        .from('categories')
        .select('id, parent_id')
        .eq('business_id', ctx.businessId)
        .is('deleted_at', null);

      const parentMap = new Map<string, string | null>(
        (allCats || []).map((c: any) => [c.id, c.parent_id])
      );
      if (!parentMap.has(dto.parentId)) {
        throw new BadRequestException({
          code: 'PARENT_NOT_FOUND',
          message: 'Parent category does not belong to your business.',
        });
      }
      let cursor: string | null = dto.parentId;
      let depth = 0;
      while (cursor && depth < 20) {
        if (cursor === categoryId) {
          throw new BadRequestException({
            code: 'CIRCULAR_CATEGORY',
            message: 'Cannot move a category inside its own subcategory.',
          });
        }
        cursor = parentMap.get(cursor) || null;
        depth++;
      }
    }

    const curSchema: Record<string, any> =
      current.attribute_schema && typeof current.attribute_schema === 'object'
        ? { ...current.attribute_schema }
        : {};

    const patch: Record<string, any> = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.parentId !== undefined) patch.parent_id = dto.parentId;
    if (dto.categoryType !== undefined) {
      patch.category_type = toDbCategoryType(dto.categoryType);
      curSchema.product_group = dto.categoryType;
      patch.attribute_schema = curSchema;
    }
    if (dto.department !== undefined) {
      patch.department = dto.department;
      curSchema.department = dto.department;
      patch.attribute_schema = curSchema;
    }
    if (dto.sortOrder !== undefined) patch.sort_order = dto.sortOrder;
    if (dto.archived !== undefined) {
      patch.archived_at = dto.archived ? new Date().toISOString() : null;
      patch.is_active = !dto.archived;
    }

    let updateRes: any = await admin
      .from('categories')
      .update(patch)
      .eq('id', categoryId)
      .eq('business_id', ctx.businessId)
      .select('id, parent_id, name, category_type, department, attribute_schema, sort_order, is_active, archived_at')
      .single();

    if (updateRes.error && isMissingColumnError(updateRes.error)) {
      const { department: _d, archived_at: _a, ...basePatch } = patch;
      void _d;
      void _a;
      updateRes = await admin
        .from('categories')
        .update(basePatch)
        .eq('id', categoryId)
        .eq('business_id', ctx.businessId)
        .select('id, parent_id, name, category_type, attribute_schema, sort_order, is_active')
        .single();
    }

    if (updateRes.error) {
      console.error('[CategoriesService.updateCategory]', updateRes.error.code, updateRes.error.message);
      if (updateRes.error.code === '23505') {
        throw new ConflictException({
          code: 'CATEGORY_EXISTS',
          message: `A category named "${dto.name}" already exists.`,
        });
      }
      throw new InternalServerErrorException('Could not update category.');
    }

    const updated = updateRes.data;
    return {
      category: {
        id: updated.id,
        parentId: updated.parent_id || null,
        name: updated.name,
        categoryType: fromDbCategory(updated),
        department: updated.department || updated.attribute_schema?.department || 'men',
        sortOrder: updated.sort_order ?? 0,
        isActive: Boolean(updated.is_active),
        archivedAt: updated.archived_at || null,
      },
    };
  }

  async archiveCategory(ctx: StockContext, categoryId: string) {
    return this.updateCategory(ctx, categoryId, { archived: true });
  }

  async assignProducts(ctx: StockContext, dto: AssignCategoryDto) {
    const admin = this.supabase.getAdminClient();

    let resolvedCategoryId = dto.categoryId;
    const resolvedSubcategoryId = dto.subcategoryId;

    if (dto.subcategoryId) {
      const { data: sub } = await admin
        .from('categories')
        .select('id, parent_id')
        .eq('id', dto.subcategoryId)
        .eq('business_id', ctx.businessId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!sub) {
        throw new BadRequestException({
          code: 'SUBCATEGORY_NOT_FOUND',
          message: 'Subcategory not found in your business.',
        });
      }
      if (!resolvedCategoryId && sub.parent_id) {
        resolvedCategoryId = sub.parent_id;
      }
    }

    if (resolvedCategoryId) {
      const { data: cat } = await admin
        .from('categories')
        .select('id')
        .eq('id', resolvedCategoryId)
        .eq('business_id', ctx.businessId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!cat) {
        throw new BadRequestException({
          code: 'CATEGORY_NOT_FOUND',
          message: 'Category not found in your business.',
        });
      }
    }

    let assignRes: any = await admin
      .from('products')
      .update({
        category_id: resolvedCategoryId || null,
        subcategory_id: resolvedSubcategoryId || null,
      })
      .eq('business_id', ctx.businessId)
      .in('id', dto.productIds)
      .select('id');

    if (assignRes.error && isMissingColumnError(assignRes.error)) {
      assignRes = await admin
        .from('products')
        .update({
          category_id: resolvedSubcategoryId || resolvedCategoryId || null,
        })
        .eq('business_id', ctx.businessId)
        .in('id', dto.productIds)
        .select('id');
    }

    if (assignRes.error) {
      console.error('[CategoriesService.assignProducts]', assignRes.error.code, assignRes.error.message);
      throw new InternalServerErrorException('Could not assign products to category.');
    }

    return {
      updatedCount: (assignRes.data || []).length,
      categoryId: resolvedCategoryId || null,
      subcategoryId: resolvedSubcategoryId || null,
    };
  }
}

Injectable()(CategoriesService);
Inject(SupabaseProvider)(CategoriesService, undefined, 0);
