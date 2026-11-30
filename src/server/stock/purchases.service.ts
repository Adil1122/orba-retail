import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseProvider } from '../common/supabase.provider';
import type { PurchaseOrderDto, SupplierDto } from './dto/stock.dto';
import type { StockContext } from './stock-context.guard';

export class PurchasesService {
  private readonly supabase: SupabaseProvider;

  constructor(supabaseProvider: SupabaseProvider) {
    this.supabase = supabaseProvider;
  }

  async listSuppliers(ctx: StockContext) {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('suppliers')
      .select('id, name, contact_name, phone, email, city, address, payment_terms_days, notes, is_active, created_at')
      .eq('business_id', ctx.businessId)
      .is('deleted_at', null)
      .order('name', { ascending: true });

    if (error) {
      throw new InternalServerErrorException('Could not load suppliers.');
    }

    return {
      suppliers: (data || []).map((s: any) => ({
        id: s.id,
        name: s.name,
        contactName: s.contact_name || null,
        phone: s.phone || null,
        email: s.email || null,
        city: s.city || null,
        address: s.address || null,
        paymentTermsDays: Number(s.payment_terms_days || 14),
        notes: s.notes || null,
        isActive: Boolean(s.is_active),
      })),
    };
  }

  async createSupplier(ctx: StockContext, dto: SupplierDto) {
    const admin = this.supabase.getAdminClient();
    const { data: dup } = await admin
      .from('suppliers')
      .select('id')
      .eq('business_id', ctx.businessId)
      .ilike('name', dto.name)
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();

    if (dup) {
      throw new ConflictException({
        code: 'SUPPLIER_EXISTS',
        message: `Supplier "${dto.name}" already exists.`,
      });
    }

    const { data, error } = await admin
      .from('suppliers')
      .insert({
        business_id: ctx.businessId,
        name: dto.name,
        contact_name: dto.contactName,
        phone: dto.phone,
        email: dto.email,
        city: dto.city,
        address: dto.address,
        payment_terms_days: dto.paymentTermsDays,
        notes: dto.notes,
        is_active: true,
      })
      .select('id, name, contact_name, phone, email, city, address, payment_terms_days, notes, is_active')
      .single();

    if (error || !data) {
      throw new InternalServerErrorException('Could not create supplier.');
    }

    return {
      supplier: {
        id: data.id,
        name: data.name,
        contactName: data.contact_name,
        phone: data.phone,
        email: data.email,
        city: data.city,
        address: data.address,
        paymentTermsDays: Number(data.payment_terms_days || 14),
        notes: data.notes,
        isActive: Boolean(data.is_active),
      },
    };
  }

  async listPurchaseOrders(ctx: StockContext, { status = 'all' }: { status?: string } = {}) {
    const admin = this.supabase.getAdminClient();
    let dbQuery = admin
      .from('purchase_orders')
      .select(
        'id, po_number, status, total_amount, expected_delivery_date, notes, created_at, suppliers(id, name, phone), branches(id, name), purchase_order_items(id, variant_id, quantity_ordered, quantity_received, unit_cost, product_variants(id, sku, variant_name, colour_name, size_name, products(id, name, sku)))'
      )
      .eq('business_id', ctx.businessId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(60);

    if (status && status !== 'all') {
      dbQuery = dbQuery.eq('status', status);
    }

    const { data, error } = await dbQuery;
    if (error) {
      throw new InternalServerErrorException('Could not load purchase orders.');
    }

    return {
      purchaseOrders: (data || []).map((po: any) => this._mapPurchaseOrder(po)),
    };
  }

  async getPurchaseOrder(ctx: StockContext, poId: string) {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('purchase_orders')
      .select(
        'id, po_number, status, total_amount, expected_delivery_date, notes, created_at, suppliers(id, name, phone), branches(id, name), purchase_order_items(id, variant_id, quantity_ordered, quantity_received, unit_cost, product_variants(id, sku, variant_name, colour_name, size_name, products(id, name, sku)))'
      )
      .eq('id', poId)
      .eq('business_id', ctx.businessId)
      .is('deleted_at', null)
      .maybeSingle();

    if (error || !data) {
      throw new NotFoundException({
        code: 'PO_NOT_FOUND',
        message: 'Purchase order not found.',
      });
    }

    return { purchaseOrder: this._mapPurchaseOrder(data) };
  }

  async createPurchaseOrder(ctx: StockContext, dto: PurchaseOrderDto) {
    const admin = this.supabase.getAdminClient();
    const branchId = dto.branchId || ctx.branchId;

    let supplierId = dto.supplierId;
    if (!supplierId && dto.supplierName) {
      const { data: existing } = await admin
        .from('suppliers')
        .select('id')
        .eq('business_id', ctx.businessId)
        .ilike('name', dto.supplierName)
        .is('deleted_at', null)
        .limit(1)
        .maybeSingle();
      if (existing?.id) {
        supplierId = existing.id;
      } else {
        const created = await this.createSupplier(ctx, {
          name: dto.supplierName,
          contactName: null,
          phone: null,
          email: null,
          city: null,
          address: null,
          paymentTermsDays: 14,
          notes: null,
        });
        supplierId = created.supplier.id;
      }
    }

    // Verify all variants belong to business
    const varIds = [...new Set(dto.items.map((i) => i.variantId))];
    const { data: validVars } = await admin
      .from('product_variants')
      .select('id')
      .eq('business_id', ctx.businessId)
      .in('id', varIds)
      .is('deleted_at', null);

    if (!validVars || validVars.length !== varIds.length) {
      throw new BadRequestException({
        code: 'INVALID_VARIANT',
        message: 'One or more variants in this PO do not belong to your business.',
      });
    }

    const poNumber = `PO-${Date.now().toString().slice(-6)}`;
    const totalAmount = dto.items.reduce((s, it) => s + it.quantityOrdered * it.unitCost, 0);

    const { data: po, error: poErr } = await admin
      .from('purchase_orders')
      .insert({
        business_id: ctx.businessId,
        branch_id: branchId,
        supplier_id: supplierId,
        po_number: poNumber,
        status: 'ordered',
        total_amount: Math.round(totalAmount * 100) / 100,
        expected_delivery_date: dto.expectedDeliveryDate || null,
        notes: dto.notes,
        created_by: ctx.userId,
      })
      .select('id')
      .single();

    if (poErr || !po) {
      throw new InternalServerErrorException('Could not create purchase order.');
    }

    const { error: itemErr } = await admin.from('purchase_order_items').insert(
      dto.items.map((it) => ({
        business_id: ctx.businessId,
        purchase_order_id: po.id,
        variant_id: it.variantId,
        quantity_ordered: it.quantityOrdered,
        quantity_received: 0,
        unit_cost: it.unitCost,
      }))
    );

    if (itemErr) {
      await admin.from('purchase_orders').delete().eq('id', po.id);
      throw new InternalServerErrorException('Could not save purchase order items.');
    }

    return this.getPurchaseOrder(ctx, po.id);
  }

  async updatePurchaseOrderStatus(ctx: StockContext, poId: string, status: unknown) {
    const allowed = new Set(['draft', 'ordered', 'cancelled']);
    const nextStatus = String(status || '').toLowerCase();
    if (!allowed.has(nextStatus)) {
      throw new BadRequestException({
        code: 'INVALID_STATUS',
        message: 'Status must be draft, ordered, or cancelled. Use Receive Stock to mark items received.',
      });
    }

    const admin = this.supabase.getAdminClient();
    const { data: existing } = await admin
      .from('purchase_orders')
      .select('id, status')
      .eq('id', poId)
      .eq('business_id', ctx.businessId)
      .is('deleted_at', null)
      .maybeSingle();

    if (!existing) {
      throw new NotFoundException({
        code: 'PO_NOT_FOUND',
        message: 'Purchase order not found.',
      });
    }
    if (existing.status === 'received' && nextStatus === 'cancelled') {
      throw new ConflictException({
        code: 'PO_ALREADY_RECEIVED',
        message: 'A fully received purchase order cannot be cancelled.',
      });
    }

    await admin
      .from('purchase_orders')
      .update({ status: nextStatus })
      .eq('id', poId)
      .eq('business_id', ctx.businessId);

    return this.getPurchaseOrder(ctx, poId);
  }

  _mapPurchaseOrder(po: any) {
    const items = (po.purchase_order_items || []).map((li: any) => {
      const ordered = Number(li.quantity_ordered || 0);
      const received = Number(li.quantity_received || 0);
      return {
        id: li.id,
        variantId: li.variant_id,
        productId: li.product_variants?.products?.id || null,
        productName: li.product_variants?.products?.name || 'Article',
        productSku: li.product_variants?.products?.sku || '',
        variantSku: li.product_variants?.sku || '',
        variantLabel: li.product_variants?.variant_name || '',
        quantityOrdered: ordered,
        quantityReceived: received,
        remainingQty: Math.max(0, ordered - received),
        unitCost: Number(li.unit_cost || 0),
      };
    });

    const totalOrdered = items.reduce((s: number, i: any) => s + i.quantityOrdered, 0);
    const totalReceived = items.reduce((s: number, i: any) => s + i.quantityReceived, 0);

    return {
      id: po.id,
      poNumber: po.po_number,
      status: po.status,
      supplierId: po.suppliers?.id || null,
      supplierName: po.suppliers?.name || 'Supplier',
      supplierPhone: po.suppliers?.phone || null,
      branchId: po.branches?.id || null,
      branchName: po.branches?.name || 'Main branch',
      totalAmount: Number(po.total_amount || 0),
      expectedDeliveryDate: po.expected_delivery_date || null,
      notes: po.notes || null,
      createdAt: po.created_at,
      totalOrdered,
      totalReceived,
      remainingTotal: Math.max(0, totalOrdered - totalReceived),
      items,
    };
  }
}

Injectable()(PurchasesService);
Inject(SupabaseProvider)(PurchasesService, undefined, 0);
