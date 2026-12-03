import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseProvider } from '../common/supabase.provider';
import type {
  AdjustmentDto,
  ReceiveStockDto,
  SizeSetDto,
  StockCountDto,
  TransferDto,
} from './dto/stock.dto';
import type { StockContext } from './stock-context.guard';

const DEFAULT_SIZE_SETS = [
  {
    id: 'default-eu-men',
    name: 'EU Men (39–46)',
    productType: 'shoe',
    department: 'men',
    sizeSystem: 'EU',
    sizes: ['39', '40', '41', '42', '43', '44', '45', '46'],
    coreSizes: ['41', '42', '43', '44'],
    isSystem: true,
  },
  {
    id: 'default-eu-women',
    name: 'EU Ladies (36–41)',
    productType: 'shoe',
    department: 'women',
    sizeSystem: 'EU',
    sizes: ['36', '37', '38', '39', '40', '41'],
    coreSizes: ['37', '38', '39', '40'],
    isSystem: true,
  },
  {
    id: 'default-eu-kids',
    name: 'EU Kids (28–35)',
    productType: 'shoe',
    department: 'kids',
    sizeSystem: 'EU',
    sizes: ['28', '29', '30', '31', '32', '33', '34', '35'],
    coreSizes: ['30', '31', '32', '33'],
    isSystem: true,
  },
  {
    id: 'default-uk-men',
    name: 'UK Men (6–12)',
    productType: 'shoe',
    department: 'men',
    sizeSystem: 'UK',
    sizes: ['6', '7', '8', '9', '10', '11', '12'],
    coreSizes: ['8', '9', '10'],
    isSystem: true,
  },
  {
    id: 'default-bag-one',
    name: 'Bag — One Size',
    productType: 'bag',
    department: 'bags',
    sizeSystem: 'BAG',
    sizes: ['One Size'],
    coreSizes: ['One Size'],
    isSystem: true,
  },
  {
    id: 'default-bag-sml',
    name: 'Bag — Small / Medium / Large',
    productType: 'bag',
    department: 'bags',
    sizeSystem: 'BAG',
    sizes: ['Small', 'Medium', 'Large'],
    coreSizes: ['Medium'],
    isSystem: true,
  },
];

export class InventoryOpsService {
  private readonly supabase: SupabaseProvider;

  constructor(supabaseProvider: SupabaseProvider) {
    this.supabase = supabaseProvider;
  }

  async _resolveBranch(ctx: StockContext, requestedBranchId: string | null | undefined): Promise<string> {
    const branchId = requestedBranchId || ctx.branchId;
    const ok = ctx.branches.some((b) => b.id === branchId);
    if (!ok) {
      throw new BadRequestException({
        code: 'INVALID_BRANCH',
        message: 'Selected branch does not belong to your business.',
      });
    }
    return branchId;
  }

  async _ensureVariantsBelongToBusiness(
    admin: SupabaseClient,
    businessId: string,
    variantIds: string[]
  ): Promise<Map<string, any>> {
    const uniqueIds = [...new Set(variantIds)];
    const { data: rows } = await admin
      .from('product_variants')
      .select('id, product_id, sku, variant_name, colour_name, size_name, cost_price, selling_price, sale_price, products(id, name, sku)')
      .eq('business_id', businessId)
      .in('id', uniqueIds)
      .is('deleted_at', null);

    if (!rows || rows.length !== uniqueIds.length) {
      throw new BadRequestException({
        code: 'INVALID_VARIANT',
        message: 'One or more selected product variants do not belong to your business.',
      });
    }
    return new Map(rows.map((r: any) => [r.id, r]));
  }

  async receiveStock(ctx: StockContext, dto: ReceiveStockDto) {
    const admin = this.supabase.getAdminClient();
    const branchId = await this._resolveBranch(ctx, dto.branchId);
    const variantMap = await this._ensureVariantsBelongToBusiness(
      admin,
      ctx.businessId,
      dto.items.map((i) => i.variantId)
    );

    // Resolve or create supplier if supplierName provided
    let supplierId = dto.supplierId || null;
    if (!supplierId && dto.supplierName) {
      const { data: existingSup } = await admin
        .from('suppliers')
        .select('id')
        .eq('business_id', ctx.businessId)
        .ilike('name', dto.supplierName)
        .is('deleted_at', null)
        .limit(1)
        .maybeSingle();

      if (existingSup?.id) {
        supplierId = existingSup.id;
      } else {
        const { data: createdSup } = await admin
          .from('suppliers')
          .insert({
            business_id: ctx.businessId,
            name: dto.supplierName,
            is_active: true,
          })
          .select('id')
          .single();
        supplierId = createdSup?.id || null;
      }
    }

    // Duplicate supplier invoice guard
    if (supplierId && dto.supplierInvoiceNumber) {
      const { data: dupInv } = await admin
        .from('goods_receipts')
        .select('id, receipt_number')
        .eq('business_id', ctx.businessId)
        .eq('supplier_id', supplierId)
        .ilike('supplier_invoice_number', dto.supplierInvoiceNumber)
        .limit(1)
        .maybeSingle();
      if (dupInv) {
        throw new ConflictException({
          code: 'DUPLICATE_INVOICE',
          message: `Invoice "${dto.supplierInvoiceNumber}" has already been received (Receipt ${dupInv.receipt_number}).`,
        });
      }
    }

    // Validate PO & prevent over-receiving / double-counting
    if (dto.purchaseOrderId) {
      const { data: po } = await admin
        .from('purchase_orders')
        .select('id, status, supplier_id, purchase_order_items(id, variant_id, quantity_ordered, quantity_received)')
        .eq('id', dto.purchaseOrderId)
        .eq('business_id', ctx.businessId)
        .is('deleted_at', null)
        .maybeSingle();

      if (!po) {
        throw new NotFoundException({
          code: 'PO_NOT_FOUND',
          message: 'Purchase order not found.',
        });
      }
      if (po.status === 'cancelled' || po.status === 'received') {
        throw new ConflictException({
          code: 'PO_CLOSED',
          message: `Purchase order is already ${po.status} and cannot be received again.`,
        });
      }
      if (!supplierId && po.supplier_id) supplierId = po.supplier_id;

      const poItemsById = new Map<string, any>((po.purchase_order_items || []).map((li: any) => [li.id, li]));
      const poItemsByVar = new Map<string, any>((po.purchase_order_items || []).map((li: any) => [li.variant_id, li]));

      for (const item of dto.items) {
        const poLine = item.purchaseOrderItemId
          ? poItemsById.get(item.purchaseOrderItemId)
          : poItemsByVar.get(item.variantId);
        if (!poLine) {
          throw new BadRequestException({
            code: 'PO_ITEM_MISMATCH',
            message: 'Received variant is not part of this purchase order.',
          });
        }
        item.purchaseOrderItemId = poLine.id;
        const remaining = Number(poLine.quantity_ordered || 0) - Number(poLine.quantity_received || 0);
        if (item.quantity > remaining) {
          throw new ConflictException({
            code: 'PO_OVER_RECEIVE',
            message: `Cannot receive ${item.quantity} units — only ${remaining} remaining on this purchase order line.`,
          });
        }
      }
    }

    // Attempt atomic RPC from migration 0014 first
    const rpcPayload = {
      business_id: ctx.businessId,
      branch_id: branchId,
      supplier_id: supplierId,
      purchase_order_id: dto.purchaseOrderId || null,
      supplier_invoice_number: dto.supplierInvoiceNumber,
      payment_method: dto.paymentMethod,
      paid_amount: dto.paidAmount,
      notes: dto.notes,
      performed_by: ctx.userId,
      create_label_batch: dto.createLabelBatch,
      items: dto.items.map((it) => ({
        variant_id: it.variantId,
        purchase_order_item_id: it.purchaseOrderItemId || null,
        quantity: it.quantity,
        unit_cost: it.unitCost,
      })),
    };

    const { data: rpcData, error: rpcErr } = await admin.rpc('stock_receive_inventory_tx', {
      p_payload: rpcPayload,
    });

    if (!rpcErr && rpcData) {
      return {
        receiptId: rpcData.receipt_id,
        receiptNumber: rpcData.receipt_number,
        totalUnits: Number(rpcData.total_units || 0),
        totalCost: Number(rpcData.total_cost || 0),
        labelBatchId: rpcData.label_batch_id || null,
      };
    }

    // If RPC returned a domain validation error, surface it cleanly
    if (rpcErr && /duplicate|already|exceeds|remaining|cannot/i.test(String(rpcErr.message || ''))) {
      throw new ConflictException({
        code: 'RECEIVE_CONFLICT',
        message: rpcErr.message,
      });
    }

    // Resilient fallback if migration 0014 RPC has not been applied yet
    const receiptNo = `GRN-${Date.now().toString().slice(-6)}`;
    const totalCost = dto.items.reduce((s, it) => s + it.quantity * it.unitCost, 0);
    const totalUnits = dto.items.reduce((s, it) => s + it.quantity, 0);

    const { data: grn, error: grnErr } = await admin
      .from('goods_receipts')
      .insert({
        business_id: ctx.businessId,
        branch_id: branchId,
        supplier_id: supplierId,
        purchase_order_id: dto.purchaseOrderId || null,
        receipt_number: receiptNo,
        supplier_invoice_number: dto.supplierInvoiceNumber,
        total_cost: totalCost,
        paid_amount: dto.paidAmount,
        payment_method: dto.paymentMethod,
        notes: dto.notes,
        received_by: ctx.userId,
        received_at: new Date().toISOString(),
      })
      .select('id, receipt_number')
      .single();

    if (grnErr || !grn) {
      console.error('[ZYRO Stock Receive Fallback Error]', grnErr?.message);
      throw new InternalServerErrorException('Could not save stock receipt.');
    }

    let labelBatchId: string | null = null;
    if (dto.createLabelBatch) {
      const { data: batch, error: batchErr } = await admin
        .from('label_batches')
        .insert({
          business_id: ctx.businessId,
          branch_id: branchId,
          batch_number: `LBL-${Date.now().toString().slice(-6)}`,
          source_type: 'receive',
          source_id: grn.id,
          media_size: '38x25',
          dpi: 203,
          status: 'pending',
          notes: `Stock receipt ${receiptNo}`,
          created_by: ctx.memberId,
        })
        .select('id')
        .single();
      if (batchErr) {
        console.error('[ZYRO Stock Receive Label Batch Error]', batchErr.code, batchErr.message);
      }
      labelBatchId = batch?.id || null;
    }

    for (const item of dto.items) {
      const vInfo = variantMap.get(item.variantId);
      await admin.from('goods_receipt_items').insert({
        business_id: ctx.businessId,
        goods_receipt_id: grn.id,
        purchase_order_item_id: item.purchaseOrderItemId || null,
        variant_id: item.variantId,
        quantity_received: item.quantity,
        unit_cost: item.unitCost,
      });

      // Weighted average cost & stock level update
      const { data: sl } = await admin
        .from('stock_levels')
        .select('id, quantity_on_hand, average_cost')
        .eq('business_id', ctx.businessId)
        .eq('branch_id', branchId)
        .eq('variant_id', item.variantId)
        .maybeSingle();

      const prevQty = Number(sl?.quantity_on_hand || 0);
      const prevCost = Number(sl?.average_cost || vInfo?.cost_price || 0);
      const newQty = prevQty + item.quantity;
      const newAvg =
        newQty > 0
          ? Math.round(((prevQty * prevCost + item.quantity * item.unitCost) / newQty) * 100) / 100
          : item.unitCost;

      if (sl?.id) {
        await admin
          .from('stock_levels')
          .update({ quantity_on_hand: newQty, average_cost: newAvg })
          .eq('id', sl.id);
      } else {
        await admin.from('stock_levels').insert({
          business_id: ctx.businessId,
          branch_id: branchId,
          variant_id: item.variantId,
          quantity_on_hand: newQty,
          quantity_reserved: 0,
          quantity_quarantined: 0,
          quantity_in_transit: 0,
          reorder_level: 2,
          average_cost: newAvg,
        });
      }

      await admin.from('stock_movements').insert({
        business_id: ctx.businessId,
        branch_id: branchId,
        variant_id: item.variantId,
        movement_type: 'purchase_receive',
        quantity_delta: item.quantity,
        unit_cost: item.unitCost,
        reference_type: 'goods_receipt',
        reference_id: grn.id,
        reason: dto.notes || `Received via ${receiptNo}`,
        performed_by: ctx.userId,
      });

      if (item.purchaseOrderItemId) {
        const { data: poi } = await admin
          .from('purchase_order_items')
          .select('quantity_received')
          .eq('id', item.purchaseOrderItemId)
          .single();
        await admin
          .from('purchase_order_items')
          .update({ quantity_received: Number(poi?.quantity_received || 0) + item.quantity })
          .eq('id', item.purchaseOrderItemId);
      }

      if (labelBatchId) {
        const { data: bcRow } = await admin
          .from('product_barcodes')
          .select('barcode')
          .eq('business_id', ctx.businessId)
          .eq('variant_id', item.variantId)
          .eq('is_active', true)
          .order('is_primary', { ascending: false })
          .limit(1)
          .maybeSingle();

        await admin.from('label_batch_items').insert({
          business_id: ctx.businessId,
          label_batch_id: labelBatchId,
          variant_id: item.variantId,
          requested_qty: item.quantity,
          printed_qty: 0,
          cancelled_qty: 0,
          barcode_snapshot: bcRow?.barcode || vInfo?.sku || '',
          sku_snapshot: vInfo?.sku || '',
          product_name_snapshot: vInfo?.products?.name || 'Article',
          variant_label_snapshot: vInfo?.variant_name || '',
          price_snapshot: Number(vInfo?.selling_price || 0),
          sale_price_snapshot: vInfo?.sale_price ? Number(vInfo.sale_price) : null,
        });
      }
    }

    if (dto.purchaseOrderId) {
      const { data: lines } = await admin
        .from('purchase_order_items')
        .select('quantity_ordered, quantity_received')
        .eq('purchase_order_id', dto.purchaseOrderId);
      const allDone = (lines || []).every(
        (l: any) => Number(l.quantity_received || 0) >= Number(l.quantity_ordered || 0)
      );
      await admin
        .from('purchase_orders')
        .update({ status: allDone ? 'received' : 'partially_received' })
        .eq('id', dto.purchaseOrderId)
        .eq('business_id', ctx.businessId);
    }

    return {
      receiptId: grn.id,
      receiptNumber: grn.receipt_number,
      totalUnits,
      totalCost,
      labelBatchId,
    };
  }

  async listReceipts(ctx: StockContext, { limit = 30 }: { limit?: number } = {}) {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('goods_receipts')
      .select(
        'id, receipt_number, supplier_invoice_number, total_cost, paid_amount, payment_method, notes, received_at, purchase_order_id, suppliers(id, name), goods_receipt_items(id, variant_id, quantity_received, unit_cost, product_variants(sku, variant_name, products(name)))'
      )
      .eq('business_id', ctx.businessId)
      .order('received_at', { ascending: false })
      .limit(Math.min(100, Math.max(1, Number(limit) || 30)));

    if (error) {
      throw new InternalServerErrorException('Could not load stock receipts.');
    }

    return {
      receipts: (data || []).map((r: any) => ({
        id: r.id,
        receiptNumber: r.receipt_number,
        supplierInvoiceNumber: r.supplier_invoice_number || null,
        supplierId: r.suppliers?.id || null,
        supplierName: r.suppliers?.name || 'Direct Delivery',
        purchaseOrderId: r.purchase_order_id || null,
        totalCost: Number(r.total_cost || 0),
        paidAmount: Number(r.paid_amount || 0),
        paymentMethod: r.payment_method || 'credit',
        notes: r.notes || null,
        receivedAt: r.received_at,
        items: (r.goods_receipt_items || []).map((it: any) => ({
          id: it.id,
          variantId: it.variant_id,
          sku: it.product_variants?.sku || '',
          variantName: it.product_variants?.variant_name || '',
          productName: it.product_variants?.products?.name || 'Item',
          quantityReceived: Number(it.quantity_received || 0),
          unitCost: Number(it.unit_cost || 0),
        })),
      })),
    };
  }

  async adjustStock(ctx: StockContext, dto: AdjustmentDto) {
    const admin = this.supabase.getAdminClient();
    const branchId = await this._resolveBranch(ctx, dto.branchId);
    await this._ensureVariantsBelongToBusiness(admin, ctx.businessId, [dto.variantId]);

    const { data: rpcData, error: rpcErr } = await admin.rpc('stock_adjust_inventory_tx', {
      p_payload: {
        business_id: ctx.businessId,
        branch_id: branchId,
        variant_id: dto.variantId,
        operation: dto.operation,
        quantity: dto.quantity,
        reason: dto.reason,
        reference_type: dto.referenceType || 'manual_adjustment',
        performed_by: ctx.userId,
      },
    });

    if (!rpcErr && rpcData) {
      return {
        adjusted: true,
        variantId: dto.variantId,
        operation: dto.operation,
        onHand: Number(rpcData.quantity_on_hand || 0),
        reserved: Number(rpcData.quantity_reserved || 0),
        quarantined: Number(rpcData.quantity_quarantined || 0),
      };
    }

    if (rpcErr && /insufficient|cannot|exceeds|negative/i.test(String(rpcErr.message || ''))) {
      throw new BadRequestException({
        code: 'INSUFFICIENT_STOCK',
        message: rpcErr.message,
      });
    }

    // Fallback when RPC not yet migrated
    const { data: sl } = await admin
      .from('stock_levels')
      .select('id, quantity_on_hand, quantity_reserved, quantity_quarantined, average_cost')
      .eq('business_id', ctx.businessId)
      .eq('branch_id', branchId)
      .eq('variant_id', dto.variantId)
      .maybeSingle();

    let onHand = Number(sl?.quantity_on_hand || 0);
    let reserved = Number(sl?.quantity_reserved || 0);
    let quarantined = Number(sl?.quantity_quarantined || 0);
    const available = Math.max(0, onHand - reserved - quarantined);
    let delta = 0;
    let movType = 'adjustment';

    switch (dto.operation) {
      case 'add':
        onHand += dto.quantity;
        delta = dto.quantity;
        movType = 'adjustment_in';
        break;
      case 'deduct':
        if (dto.quantity > available) {
          throw new BadRequestException({
            code: 'INSUFFICIENT_STOCK',
            message: `Only ${available} available units can be deducted.`,
          });
        }
        onHand -= dto.quantity;
        delta = -dto.quantity;
        movType = 'adjustment_out';
        break;
      case 'set':
        if (dto.quantity < reserved + quarantined) {
          throw new BadRequestException({
            code: 'BELOW_LOCKED_STOCK',
            message: `Cannot set stock below reserved + quarantined (${reserved + quarantined}).`,
          });
        }
        delta = dto.quantity - onHand;
        onHand = dto.quantity;
        movType = 'stock_count';
        break;
      case 'quarantine':
        if (dto.quantity > available) {
          throw new BadRequestException({
            code: 'INSUFFICIENT_STOCK',
            message: `Only ${available} available units can be moved to damaged/quarantine.`,
          });
        }
        quarantined += dto.quantity;
        delta = -dto.quantity;
        movType = 'damage_quarantine';
        break;
      case 'release_quarantine':
        if (dto.quantity > quarantined) {
          throw new BadRequestException({
            code: 'INSUFFICIENT_QUARANTINE',
            message: `Only ${quarantined} units are in quarantine.`,
          });
        }
        quarantined -= dto.quantity;
        delta = dto.quantity;
        movType = 'quarantine_release';
        break;
      case 'writeoff_quarantine':
        if (dto.quantity > quarantined) {
          throw new BadRequestException({
            code: 'INSUFFICIENT_QUARANTINE',
            message: `Only ${quarantined} units are in quarantine to write off.`,
          });
        }
        quarantined -= dto.quantity;
        onHand -= dto.quantity;
        delta = -dto.quantity;
        movType = 'damage_writeoff';
        break;
      case 'reserve':
        if (dto.quantity > available) {
          throw new BadRequestException({
            code: 'INSUFFICIENT_STOCK',
            message: `Only ${available} available units can be reserved.`,
          });
        }
        reserved += dto.quantity;
        delta = -dto.quantity;
        movType = 'reservation_hold';
        break;
      case 'release_reserve':
        if (dto.quantity > reserved) {
          throw new BadRequestException({
            code: 'INSUFFICIENT_RESERVED',
            message: `Only ${reserved} units are currently reserved.`,
          });
        }
        reserved -= dto.quantity;
        delta = dto.quantity;
        movType = 'reservation_release';
        break;
      default:
        throw new BadRequestException('Unsupported stock operation.');
    }

    if (sl?.id) {
      await admin
        .from('stock_levels')
        .update({
          quantity_on_hand: onHand,
          quantity_reserved: reserved,
          quantity_quarantined: quarantined,
        })
        .eq('id', sl.id);
    } else {
      await admin.from('stock_levels').insert({
        business_id: ctx.businessId,
        branch_id: branchId,
        variant_id: dto.variantId,
        quantity_on_hand: onHand,
        quantity_reserved: reserved,
        quantity_quarantined: quarantined,
        quantity_in_transit: 0,
        reorder_level: 2,
        average_cost: 0,
      });
    }

    await admin.from('stock_movements').insert({
      business_id: ctx.businessId,
      branch_id: branchId,
      variant_id: dto.variantId,
      movement_type: movType,
      quantity_delta: delta,
      unit_cost: Number(sl?.average_cost || 0),
      reference_type: dto.referenceType || 'manual_adjustment',
      reason: dto.reason,
      performed_by: ctx.userId,
    });

    return {
      adjusted: true,
      variantId: dto.variantId,
      operation: dto.operation,
      onHand,
      reserved,
      quarantined,
    };
  }

  async listMovements(ctx: StockContext, query: Record<string, any> = {}) {
    const admin = this.supabase.getAdminClient();
    const limit = Math.min(200, Math.max(1, Number(query.limit) || 60));

    let dbQuery = admin
      .from('stock_movements')
      .select(
        'id, branch_id, variant_id, movement_type, quantity_delta, unit_cost, reference_type, reference_id, reason, performed_by, created_at, product_variants(sku, variant_name, colour_name, size_name, product_id, products(id, name, sku)), branches(name)'
      )
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (query.variantId) dbQuery = dbQuery.eq('variant_id', query.variantId);
    if (query.movementType && query.movementType !== 'all') {
      dbQuery = dbQuery.eq('movement_type', query.movementType);
    }

    const { data, error } = await dbQuery;
    if (error) {
      throw new InternalServerErrorException('Could not load stock movements.');
    }

    let rows: any[] = data || [];
    if (query.productId) {
      rows = rows.filter((m) => m.product_variants?.product_id === query.productId);
    }

    return {
      movements: rows.map((m) => ({
        id: m.id,
        branchName: m.branches?.name || ctx.branchName,
        variantId: m.variant_id,
        productId: m.product_variants?.products?.id || null,
        productName: m.product_variants?.products?.name || 'Item',
        productSku: m.product_variants?.products?.sku || '',
        variantSku: m.product_variants?.sku || '',
        variantLabel: m.product_variants?.variant_name || '',
        movementType: m.movement_type,
        quantityDelta: Number(m.quantity_delta),
        unitCost: m.unit_cost !== null ? Number(m.unit_cost) : null,
        referenceType: m.reference_type || null,
        reason: m.reason || null,
        createdAt: m.created_at,
      })),
    };
  }

  async listStockCounts(ctx: StockContext) {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('stock_counts')
      .select('id, count_number, scope_mode, status, notes, created_at, completed_at, branches(name), stock_count_items(id, variant_id, expected_qty, counted_qty, variance_qty)')
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      return { counts: [] };
    }

    return {
      counts: (data || []).map((c: any) => ({
        id: c.id,
        countNumber: c.count_number,
        scopeMode: c.scope_mode || 'spot',
        status: c.status,
        branchName: c.branches?.name || ctx.branchName,
        notes: c.notes || null,
        createdAt: c.created_at,
        completedAt: c.completed_at || null,
        itemCount: (c.stock_count_items || []).length,
        totalVariance: (c.stock_count_items || []).reduce((s: number, i: any) => s + Number(i.variance_qty || 0), 0),
      })),
    };
  }

  async createStockCount(ctx: StockContext, dto: StockCountDto) {
    const admin = this.supabase.getAdminClient();
    const branchId = await this._resolveBranch(ctx, dto.branchId);
    await this._ensureVariantsBelongToBusiness(
      admin,
      ctx.businessId,
      dto.items.map((i) => i.variantId)
    );

    const varIds = dto.items.map((i) => i.variantId);
    const { data: slRows } = await admin
      .from('stock_levels')
      .select('variant_id, quantity_on_hand')
      .eq('business_id', ctx.businessId)
      .eq('branch_id', branchId)
      .in('variant_id', varIds);

    const expectedByVar = new Map<string, number>(
      (slRows || []).map((s: any) => [s.variant_id, Number(s.quantity_on_hand || 0)])
    );
    const countNo = `CNT-${Date.now().toString().slice(-6)}`;

    const { data: countRow, error: cErr } = await admin
      .from('stock_counts')
      .insert({
        business_id: ctx.businessId,
        branch_id: branchId,
        count_number: countNo,
        scope_mode: dto.scopeMode || 'spot',
        status: dto.commitNow ? 'completed' : 'draft',
        notes: dto.notes,
        counted_by: ctx.userId,
        completed_at: dto.commitNow ? new Date().toISOString() : null,
      })
      .select('id, count_number')
      .single();

    if (cErr || !countRow) {
      throw new InternalServerErrorException('Could not save stock count.');
    }

    const itemRows = dto.items.map((it) => {
      const expected = expectedByVar.get(it.variantId) || 0;
      const variance = it.countedQty - expected;
      return {
        business_id: ctx.businessId,
        stock_count_id: countRow.id,
        variant_id: it.variantId,
        expected_qty: expected,
        counted_qty: it.countedQty,
        variance_qty: variance,
        notes: it.notes,
      };
    });

    await admin.from('stock_count_items').insert(itemRows);

    if (dto.commitNow) {
      for (const row of itemRows) {
        if (row.variance_qty !== 0) {
          await this.adjustStock(ctx, {
            branchId,
            variantId: row.variant_id,
            operation: 'set',
            quantity: row.counted_qty,
            reason: `Stock count ${countNo} reconciliation (${row.variance_qty > 0 ? '+' : ''}${row.variance_qty})`,
            referenceType: 'stock_count',
          });
        }
      }
    }

    return {
      countId: countRow.id,
      countNumber: countRow.count_number,
      reconciledItems: itemRows.filter((r) => r.variance_qty !== 0).length,
      totalItems: itemRows.length,
    };
  }

  async listTransfers(ctx: StockContext) {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('stock_transfers')
      .select(
        'id, transfer_number, from_branch_id, to_branch_id, status, notes, created_at, stock_transfer_items(id, variant_id, quantity_requested, quantity_received, product_variants(sku, variant_name, products(name)))'
      )
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      return { transfers: [] };
    }

    const branchById = new Map<string, string>(ctx.branches.map((b) => [b.id, b.name]));
    return {
      transfers: (data || []).map((t: any) => ({
        id: t.id,
        transferNumber: t.transfer_number,
        fromBranchId: t.from_branch_id,
        fromBranchName: branchById.get(t.from_branch_id) || 'Branch',
        toBranchId: t.to_branch_id,
        toBranchName: branchById.get(t.to_branch_id) || 'Branch',
        status: t.status,
        notes: t.notes || null,
        createdAt: t.created_at,
        items: (t.stock_transfer_items || []).map((i: any) => ({
          id: i.id,
          variantId: i.variant_id,
          productName: i.product_variants?.products?.name || 'Item',
          variantLabel: i.product_variants?.variant_name || '',
          quantity: Number(i.quantity_requested || 0),
        })),
      })),
    };
  }

  async createTransfer(ctx: StockContext, dto: TransferDto) {
    const admin = this.supabase.getAdminClient();
    const fromBranchId = await this._resolveBranch(ctx, dto.fromBranchId);
    const toBranchId = await this._resolveBranch(ctx, dto.toBranchId);
    if (fromBranchId === toBranchId) {
      throw new BadRequestException({
        code: 'SAME_BRANCH_TRANSFER',
        message: 'Source and destination branches must be different.',
      });
    }

    await this._ensureVariantsBelongToBusiness(
      admin,
      ctx.businessId,
      dto.items.map((i) => i.variantId)
    );

    const { data: rpcData, error: rpcErr } = await admin.rpc('stock_transfer_inventory_tx', {
      p_payload: {
        business_id: ctx.businessId,
        from_branch_id: fromBranchId,
        to_branch_id: toBranchId,
        notes: dto.notes,
        performed_by: ctx.userId,
        items: dto.items.map((it) => ({ variant_id: it.variantId, quantity: it.quantity })),
      },
    });

    if (!rpcErr && rpcData) {
      return {
        transferId: rpcData.transfer_id,
        transferNumber: rpcData.transfer_number,
        status: 'received',
      };
    }

    if (rpcErr && /insufficient|cannot|different/i.test(String(rpcErr.message || ''))) {
      throw new BadRequestException({
        code: 'TRANSFER_REJECTED',
        message: rpcErr.message,
      });
    }

    // Fallback when RPC not yet applied
    const transferNo = `TRF-${Date.now().toString().slice(-6)}`;
    const { data: trf, error: tErr } = await admin
      .from('stock_transfers')
      .insert({
        business_id: ctx.businessId,
        transfer_number: transferNo,
        from_branch_id: fromBranchId,
        to_branch_id: toBranchId,
        status: 'received',
        notes: dto.notes,
        created_by: ctx.userId,
      })
      .select('id, transfer_number')
      .single();

    if (tErr || !trf) {
      throw new InternalServerErrorException('Could not create transfer.');
    }

    for (const item of dto.items) {
      await this.adjustStock(ctx, {
        branchId: fromBranchId,
        variantId: item.variantId,
        operation: 'deduct',
        quantity: item.quantity,
        reason: `Transfer ${transferNo} out`,
        referenceType: 'stock_transfer',
      });
      await this.adjustStock(ctx, {
        branchId: toBranchId,
        variantId: item.variantId,
        operation: 'add',
        quantity: item.quantity,
        reason: `Transfer ${transferNo} in`,
        referenceType: 'stock_transfer',
      });
      await admin.from('stock_transfer_items').insert({
        business_id: ctx.businessId,
        stock_transfer_id: trf.id,
        variant_id: item.variantId,
        quantity_requested: item.quantity,
        quantity_dispatched: item.quantity,
        quantity_received: item.quantity,
      });
    }

    return {
      transferId: trf.id,
      transferNumber: trf.transfer_number,
      status: 'received',
    };
  }

  async listReservationsAndQuarantine(ctx: StockContext) {
    const admin = this.supabase.getAdminClient();
    const { data: slRows } = await admin
      .from('stock_levels')
      .select(
        'variant_id, quantity_on_hand, quantity_reserved, quantity_quarantined, product_variants(id, sku, variant_name, colour_name, size_name, products(id, name, sku))'
      )
      .eq('business_id', ctx.businessId)
      .eq('branch_id', ctx.branchId)
      .or('quantity_reserved.gt.0,quantity_quarantined.gt.0');

    const rows: any[] = slRows || [];
    const mapRow = (r: any) => ({
      variantId: r.variant_id,
      productId: r.product_variants?.products?.id || null,
      productName: r.product_variants?.products?.name || 'Item',
      productSku: r.product_variants?.products?.sku || '',
      variantSku: r.product_variants?.sku || '',
      variantLabel: r.product_variants?.variant_name || '',
      onHand: Number(r.quantity_on_hand || 0),
      reserved: Number(r.quantity_reserved || 0),
      quarantined: Number(r.quantity_quarantined || 0),
    });

    return {
      reservations: rows.filter((r) => Number(r.quantity_reserved || 0) > 0).map(mapRow),
      quarantine: rows.filter((r) => Number(r.quantity_quarantined || 0) > 0).map(mapRow),
    };
  }

  async listSizeSets(ctx: StockContext) {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('size_sets')
      .select('id, business_id, name, product_type, department, size_system, sizes, core_sizes, is_system')
      .or(`business_id.is.null,business_id.eq.${ctx.businessId}`)
      .eq('is_active', true)
      .order('is_system', { ascending: false })
      .order('name', { ascending: true });

    if (error || !data || data.length === 0) {
      return { sizeSets: DEFAULT_SIZE_SETS };
    }

    return {
      sizeSets: data.map((s: any) => ({
        id: s.id,
        name: s.name,
        productType: s.product_type,
        department: s.department || 'men',
        sizeSystem: s.size_system || 'EU',
        sizes: Array.isArray(s.sizes) ? s.sizes : [],
        coreSizes: Array.isArray(s.core_sizes) ? s.core_sizes : [],
        isSystem: Boolean(s.is_system),
      })),
    };
  }

  async createSizeSet(ctx: StockContext, dto: SizeSetDto) {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('size_sets')
      .insert({
        business_id: ctx.businessId,
        name: dto.name,
        product_type: dto.productType,
        department: dto.department,
        size_system: dto.sizeSystem,
        sizes: dto.sizes,
        core_sizes: dto.coreSizes,
        is_system: false,
        is_active: true,
      })
      .select('id, name, product_type, department, size_system, sizes, core_sizes, is_system')
      .single();

    if (error || !data) {
      throw new InternalServerErrorException('Could not save custom size set.');
    }

    return {
      sizeSet: {
        id: data.id,
        name: data.name,
        productType: data.product_type,
        department: data.department,
        sizeSystem: data.size_system,
        sizes: data.sizes,
        coreSizes: data.core_sizes,
        isSystem: false,
      },
    };
  }
}

Injectable()(InventoryOpsService);
Inject(SupabaseProvider)(InventoryOpsService, undefined, 0);
