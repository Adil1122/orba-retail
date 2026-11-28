import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseProvider } from '../common/supabase.provider.js';

export class CategoriesService {
  constructor(supabaseProvider) {
    this.supabase = supabaseProvider;
  }

  async listCategories(ctx, { includeArchived = false } = {}) {
    const admin = this.supabase.getAdminClient();
    let query = admin
      .from('categories')
      .select(
        'id, parent_id, name, category_type, department, sort_order, is_active, archived_at, created_at'
      )
      .eq('business_id', ctx.businessId)
      .is('deleted_at', null)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });

    if (!includeArchived) {
      query = query.is('archived_at', null).eq('is_active', true);
    }

    const [catRes, prodRes] = await Promise.all([
      query,
      admin
        .from('products')
        .select('id, category_id, subcategory_id, archived_at')
        .eq('business_id', ctx.businessId)
        .is('deleted_at', null)
        .is('archived_at', null),
    ]);

    if (catRes.error) {
      throw new InternalServerErrorException('Could not load categories.');
    }

    const rows = catRes.data || [];
    const products = prodRes.data || [];

    // Direct product counts per category/subcategory
    const directCount = new Map();
    for (const p of products) {
      if (p.category_id) {
        directCount.set(p.category_id, (directCount.get(p.category_id) || 0) + 1);
      }
      if (p.subcategory_id && p.subcategory_id !== p.category_id) {
        directCount.set(p.subcategory_id, (directCount.get(p.subcategory_id) || 0) + 1);
      }
    }

    const byId = new Map(rows.map((r) => [r.id, r]));
    const childrenByParent = new Map();
    for (const r of rows) {
      if (r.parent_id) {
        const list = childrenByParent.get(r.parent_id) || [];
        list.push(r.id);
        childrenByParent.set(r.parent_id, list);
      }
    }

    const computeSubtreeCount = (catId, visited = new Set()) => {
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
      categoryType: r.category_type || 'footwear',
      department: r.department || 'men',
      sortOrder: r.sort_order ?? 0,
      isActive: Boolean(r.is_active),
      archivedAt: r.archived_at || null,
      directProductCount: directCount.get(r.id) || 0,
      productCount: computeSubtreeCount(r.id),
    }));

    return { categories };
  }

  async createCategory(ctx, dto) {
    const admin = this.supabase.getAdminClient();

    if (dto.parentId) {
      const { data: parent } = await admin
        .from('categories')
        .select('id, business_id, category_type, department')
        .eq('id', dto.parentId)
        .eq('business_id', ctx.businessId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!parent) {
        throw new BadRequestException({
          code: 'PARENT_NOT_FOUND',
          message: 'Selected parent category does not exist in your business.',
        });
      }
      if (!dto.categoryType) dto.categoryType = parent.category_type || 'footwear';
      if (!dto.department) dto.department = parent.department || 'men';
    }

    // Check duplicate sibling name within business
    let dupQuery = admin
      .from('categories')
      .select('id')
      .eq('business_id', ctx.businessId)
      .ilike('name', dto.name)
      .is('deleted_at', null)
      .is('archived_at', null);

    dupQuery = dto.parentId ? dupQuery.eq('parent_id', dto.parentId) : dupQuery.is('parent_id', null);
    const { data: existing } = await dupQuery.limit(1).maybeSingle();
    if (existing) {
      throw new ConflictException({
        code: 'CATEGORY_EXISTS',
        message: `A category named "${dto.name}" already exists here.`,
      });
    }

    const { data: created, error } = await admin
      .from('categories')
      .insert({
        business_id: ctx.businessId,
        parent_id: dto.parentId || null,
        name: dto.name,
        category_type: dto.categoryType || 'footwear',
        department: dto.department || 'men',
        sort_order: dto.sortOrder ?? 10,
        is_active: true,
      })
      .select('id, parent_id, name, category_type, department, sort_order, is_active, archived_at')
      .single();

    if (error) {
      throw new InternalServerErrorException('Could not create category.');
    }

    return {
      category: {
        id: created.id,
        parentId: created.parent_id || null,
        name: created.name,
        categoryType: created.category_type,
        department: created.department,
        sortOrder: created.sort_order ?? 0,
        isActive: Boolean(created.is_active),
        archivedAt: created.archived_at || null,
        productCount: 0,
      },
    };
  }

  async updateCategory(ctx, categoryId, dto) {
    const admin = this.supabase.getAdminClient();
    const { data: current } = await admin
      .from('categories')
      .select('id, parent_id, name')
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

      const parentMap = new Map((allCats || []).map((c) => [c.id, c.parent_id]));
      if (!parentMap.has(dto.parentId)) {
        throw new BadRequestException({
          code: 'PARENT_NOT_FOUND',
          message: 'Parent category does not belong to your business.',
        });
      }
      let cursor = dto.parentId;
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

    const patch = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.parentId !== undefined) patch.parent_id = dto.parentId;
    if (dto.categoryType !== undefined) patch.category_type = dto.categoryType;
    if (dto.department !== undefined) patch.department = dto.department;
    if (dto.sortOrder !== undefined) patch.sort_order = dto.sortOrder;
    if (dto.archived !== undefined) {
      patch.archived_at = dto.archived ? new Date().toISOString() : null;
      patch.is_active = !dto.archived;
    }

    const { data: updated, error } = await admin
      .from('categories')
      .update(patch)
      .eq('id', categoryId)
      .eq('business_id', ctx.businessId)
      .select('id, parent_id, name, category_type, department, sort_order, is_active, archived_at')
      .single();

    if (error) {
      throw new InternalServerErrorException('Could not update category.');
    }

    return {
      category: {
        id: updated.id,
        parentId: updated.parent_id || null,
        name: updated.name,
        categoryType: updated.category_type,
        department: updated.department,
        sortOrder: updated.sort_order ?? 0,
        isActive: Boolean(updated.is_active),
        archivedAt: updated.archived_at || null,
      },
    };
  }

  async archiveCategory(ctx, categoryId) {
    return this.updateCategory(ctx, categoryId, { archived: true });
  }

  async assignProducts(ctx, dto) {
    const admin = this.supabase.getAdminClient();

    let resolvedCategoryId = dto.categoryId;
    let resolvedSubcategoryId = dto.subcategoryId;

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

    const { data: updated, error } = await admin
      .from('products')
      .update({
        category_id: resolvedCategoryId || null,
        subcategory_id: resolvedSubcategoryId || null,
      })
      .eq('business_id', ctx.businessId)
      .in('id', dto.productIds)
      .select('id');

    if (error) {
      throw new InternalServerErrorException('Could not assign products to category.');
    }

    return {
      updatedCount: (updated || []).length,
      categoryId: resolvedCategoryId || null,
      subcategoryId: resolvedSubcategoryId || null,
    };
  }
}

Injectable()(CategoriesService);
Inject(SupabaseProvider)(CategoriesService, undefined, 0);
