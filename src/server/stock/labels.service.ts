import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import crypto from 'crypto';
import { SupabaseProvider } from '../common/supabase.provider';
import type { BarcodeDto, CreateLabelBatchDto, UpdateLabelBatchDto } from './dto/stock.dto';
import type { StockContext } from './stock-context.guard';

function makeBarcode(): string {
  return `89${String(Date.now()).slice(-7)}${crypto.randomInt(10000, 99999)}`;
}

export class LabelsService {
  private readonly supabase: SupabaseProvider;

  constructor(supabaseProvider: SupabaseProvider) {
    this.supabase = supabaseProvider;
  }

  async listBarcodes(ctx: StockContext, { q = '' }: { q?: string } = {}) {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('product_barcodes')
      .select(
        'id, variant_id, barcode, barcode_type, barcode_source, is_primary, is_active, created_at, product_variants(id, sku, variant_name, colour_name, size_name, selling_price, sale_price, products(id, name, sku, product_kind))'
      )
      .eq('business_id', ctx.businessId)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      throw new InternalServerErrorException('Could not load barcodes.');
    }

    const search = String(q || '').trim().toLowerCase();
    let list = (data || []).map((b: any) => ({
      id: b.id,
      variantId: b.variant_id,
      barcode: b.barcode,
      barcodeType: b.barcode_type || 'code128',
      barcodeSource: b.barcode_source || 'generated',
      isPrimary: Boolean(b.is_primary),
      sku: b.product_variants?.sku || '',
      variantLabel: b.product_variants?.variant_name || '',
      sellingPrice: Number(b.product_variants?.selling_price || 0),
      salePrice: b.product_variants?.sale_price ? Number(b.product_variants.sale_price) : null,
      productId: b.product_variants?.products?.id || null,
      productName: b.product_variants?.products?.name || 'Item',
      productSku: b.product_variants?.products?.sku || '',
      productType: b.product_variants?.products?.product_kind || 'shoe',
    }));

    if (search) {
      list = list.filter(
        (x: any) =>
          x.barcode.toLowerCase().includes(search) ||
          x.productName.toLowerCase().includes(search) ||
          x.sku.toLowerCase().includes(search) ||
          x.variantLabel.toLowerCase().includes(search)
      );
    }

    return { barcodes: list };
  }

  async generateOrAssignBarcode(ctx: StockContext, dto: BarcodeDto) {
    const admin = this.supabase.getAdminClient();
    const { data: variant } = await admin
      .from('product_variants')
      .select('id, sku')
      .eq('id', dto.variantId)
      .eq('business_id', ctx.businessId)
      .is('deleted_at', null)
      .maybeSingle();

    if (!variant) {
      throw new NotFoundException({
        code: 'VARIANT_NOT_FOUND',
        message: 'Variant not found in your business.',
      });
    }

    const code = dto.barcode || makeBarcode();

    const { data: existing } = await admin
      .from('product_barcodes')
      .select('id, variant_id')
      .eq('business_id', ctx.businessId)
      .eq('barcode', code)
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();

    if (existing) {
      throw new ConflictException({
        code: 'DUPLICATE_BARCODE',
        message: `Barcode "${code}" is already assigned to a variant.`,
      });
    }

    if (dto.makePrimary) {
      await admin
        .from('product_barcodes')
        .update({ is_primary: false })
        .eq('business_id', ctx.businessId)
        .eq('variant_id', dto.variantId);
    }

    const { data: inserted, error } = await admin
      .from('product_barcodes')
      .insert({
        business_id: ctx.businessId,
        variant_id: dto.variantId,
        barcode: code,
        barcode_type: dto.barcodeType,
        barcode_source: dto.barcode ? 'manual' : 'generated',
        is_primary: dto.makePrimary,
        is_active: true,
      })
      .select('id, variant_id, barcode, barcode_type, barcode_source, is_primary')
      .single();

    if (error || !inserted) {
      throw new InternalServerErrorException('Could not assign barcode.');
    }

    return {
      barcode: {
        id: inserted.id,
        variantId: inserted.variant_id,
        barcode: inserted.barcode,
        barcodeType: inserted.barcode_type,
        barcodeSource: inserted.barcode_source,
        isPrimary: Boolean(inserted.is_primary),
      },
    };
  }

  async listLabelBatches(ctx: StockContext, { status = 'all' }: { status?: string } = {}) {
    const admin = this.supabase.getAdminClient();
    let dbQuery = admin
      .from('label_batches')
      .select(
        'id, batch_number, source_type, media_size, dpi, status, notes, printed_at, created_at, label_batch_items(id, variant_id, requested_qty, printed_qty, cancelled_qty, barcode_snapshot, sku_snapshot, product_name_snapshot, variant_label_snapshot, price_snapshot, sale_price_snapshot)'
      )
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: false })
      .limit(60);

    if (status === 'pending') {
      dbQuery = dbQuery.in('status', ['pending', 'partially_printed']);
    } else if (status && status !== 'all') {
      dbQuery = dbQuery.eq('status', status);
    }

    const { data, error } = await dbQuery;
    if (error) {
      throw new InternalServerErrorException('Could not load label batches.');
    }

    const batches = (data || []).map((b: any) => this._mapBatch(b));
    const totalPendingStickers = batches.reduce((s: number, b: any) => s + b.remainingQty, 0);

    return { batches, totalPendingStickers };
  }

  async getLabelBatch(ctx: StockContext, batchId: string) {
    const admin = this.supabase.getAdminClient();
    const { data, error } = await admin
      .from('label_batches')
      .select(
        'id, batch_number, source_type, media_size, dpi, status, notes, printed_at, created_at, label_batch_items(id, variant_id, requested_qty, printed_qty, cancelled_qty, barcode_snapshot, sku_snapshot, product_name_snapshot, variant_label_snapshot, price_snapshot, sale_price_snapshot)'
      )
      .eq('id', batchId)
      .eq('business_id', ctx.businessId)
      .maybeSingle();

    if (error || !data) {
      throw new NotFoundException({
        code: 'LABEL_BATCH_NOT_FOUND',
        message: 'Label batch not found.',
      });
    }

    return { batch: this._mapBatch(data) };
  }

  async createLabelBatch(ctx: StockContext, dto: CreateLabelBatchDto) {
    const admin = this.supabase.getAdminClient();
    const branchId = dto.branchId || ctx.branchId;
    const varIds = [...new Set(dto.items.map((i) => i.variantId))];

    const [varRes, bcRes] = await Promise.all([
      admin
        .from('product_variants')
        .select('id, sku, variant_name, selling_price, sale_price, products(name)')
        .eq('business_id', ctx.businessId)
        .in('id', varIds)
        .is('deleted_at', null),
      admin
        .from('product_barcodes')
        .select('variant_id, barcode, is_primary')
        .eq('business_id', ctx.businessId)
        .eq('is_active', true)
        .in('variant_id', varIds)
        .order('is_primary', { ascending: false }),
    ]);

    const varMap = new Map<string, any>((varRes.data || []).map((v: any) => [v.id, v]));
    if (varMap.size !== varIds.length) {
      throw new BadRequestException({
        code: 'INVALID_VARIANT',
        message: 'One or more variants do not belong to your business.',
      });
    }

    const bcByVar = new Map<string, string>();
    for (const b of bcRes.data || []) {
      if (!bcByVar.has(b.variant_id)) bcByVar.set(b.variant_id, b.barcode);
    }

    const batchNo = `LBL-${Date.now().toString().slice(-6)}`;
    const { data: batch, error: bErr } = await admin
      .from('label_batches')
      .insert({
        business_id: ctx.businessId,
        branch_id: branchId,
        batch_number: batchNo,
        source_type: dto.sourceType,
        media_size: dto.mediaSize,
        dpi: dto.dpi,
        status: 'pending',
        notes: dto.notes,
        created_by: ctx.memberId,
      })
      .select('id')
      .single();

    if (bErr || !batch) {
      throw new InternalServerErrorException('Could not create label batch.');
    }

    await admin.from('label_batch_items').insert(
      dto.items.map((it) => {
        const v = varMap.get(it.variantId);
        return {
          business_id: ctx.businessId,
          label_batch_id: batch.id,
          variant_id: it.variantId,
          requested_qty: it.requestedQty,
          printed_qty: 0,
          cancelled_qty: 0,
          barcode_snapshot: bcByVar.get(it.variantId) || v?.sku || '',
          sku_snapshot: v?.sku || '',
          product_name_snapshot: v?.products?.name || 'Item',
          variant_label_snapshot: v?.variant_name || '',
          price_snapshot: Number(v?.selling_price || 0),
          sale_price_snapshot: v?.sale_price ? Number(v.sale_price) : null,
        };
      })
    );

    return this.getLabelBatch(ctx, batch.id);
  }

  async updateLabelBatch(ctx: StockContext, batchId: string, dto: UpdateLabelBatchDto) {
    const admin = this.supabase.getAdminClient();
    const { data: batch } = await admin
      .from('label_batches')
      .select('id, status, label_batch_items(id, requested_qty, printed_qty, cancelled_qty)')
      .eq('id', batchId)
      .eq('business_id', ctx.businessId)
      .maybeSingle();

    if (!batch) {
      throw new NotFoundException({
        code: 'LABEL_BATCH_NOT_FOUND',
        message: 'Label batch not found.',
      });
    }

    const items: any[] = batch.label_batch_items || [];
    const targetIds = dto.itemIds ? new Set(dto.itemIds) : new Set(items.map((i) => i.id));
    const countMap = new Map<string, number>();
    if (dto.itemCounts) {
      for (const c of dto.itemCounts) {
        countMap.set(c.itemId, c.goodCopies);
      }
    }

    for (const item of items) {
      const rem = Math.max(
        0,
        Number(item.requested_qty || 0) - Number(item.printed_qty || 0) - Number(item.cancelled_qty || 0)
      );
      if (rem <= 0) continue;

      if (dto.action === 'reconcile') {
        if (!countMap.has(item.id)) continue;
        const good = Math.min(rem, Math.max(0, Number(countMap.get(item.id) || 0)));
        if (good <= 0) continue;
        await admin
          .from('label_batch_items')
          .update({ printed_qty: Number(item.printed_qty || 0) + good })
          .eq('id', item.id)
          .eq('business_id', ctx.businessId);
      } else {
        if (!targetIds.has(item.id)) continue;
        if (dto.action === 'mark_printed') {
          await admin
            .from('label_batch_items')
            .update({ printed_qty: Number(item.printed_qty || 0) + rem })
            .eq('id', item.id)
            .eq('business_id', ctx.businessId);
        } else {
          await admin
            .from('label_batch_items')
            .update({ cancelled_qty: Number(item.cancelled_qty || 0) + rem })
            .eq('id', item.id)
            .eq('business_id', ctx.businessId);
        }
      }
    }

    // Recompute batch status from fresh items
    const { data: freshItems } = await admin
      .from('label_batch_items')
      .select('requested_qty, printed_qty, cancelled_qty')
      .eq('label_batch_id', batchId)
      .eq('business_id', ctx.businessId);

    const totalReq = (freshItems || []).reduce((s: number, i: any) => s + Number(i.requested_qty || 0), 0);
    const totalPrt = (freshItems || []).reduce((s: number, i: any) => s + Number(i.printed_qty || 0), 0);
    const totalCan = (freshItems || []).reduce((s: number, i: any) => s + Number(i.cancelled_qty || 0), 0);
    const totalRem = Math.max(0, totalReq - totalPrt - totalCan);

    let nextStatus = 'pending';
    if (totalRem === 0) {
      nextStatus = totalPrt > 0 ? 'printed' : 'cancelled';
    } else if (totalPrt > 0 || totalCan > 0) {
      nextStatus = 'partially_printed';
    }

    await admin
      .from('label_batches')
      .update({
        status: nextStatus,
        ...(dto.action === 'mark_printed' || (dto.action === 'reconcile' && totalPrt > 0)
          ? { printed_by: ctx.memberId, printed_at: new Date().toISOString() }
          : {}),
      })
      .eq('id', batchId)
      .eq('business_id', ctx.businessId);

    return this.getLabelBatch(ctx, batchId);
  }

  _mapBatch(b: any) {
    const items = (b.label_batch_items || []).map((it: any) => {
      const requestedQty = Number(it.requested_qty || 0);
      const printedQty = Number(it.printed_qty || 0);
      const cancelledQty = Number(it.cancelled_qty || 0);
      const remainingQty = Math.max(0, requestedQty - printedQty - cancelledQty);
      return {
        id: it.id,
        variantId: it.variant_id,
        requestedQty,
        printedQty,
        cancelledQty,
        remainingQty,
        barcode: it.barcode_snapshot || '',
        sku: it.sku_snapshot || '',
        productName: it.product_name_snapshot || 'Item',
        variantLabel: it.variant_label_snapshot || '',
        price: Number(it.price_snapshot || 0),
        salePrice: it.sale_price_snapshot ? Number(it.sale_price_snapshot) : null,
      };
    });

    const requestedQty = items.reduce((s: number, i: any) => s + i.requestedQty, 0);
    const printedQty = items.reduce((s: number, i: any) => s + i.printedQty, 0);
    const cancelledQty = items.reduce((s: number, i: any) => s + i.cancelledQty, 0);
    const remainingQty = items.reduce((s: number, i: any) => s + i.remainingQty, 0);

    return {
      id: b.id,
      batchNumber: b.batch_number,
      sourceType: b.source_type || 'manual',
      mediaSize: b.media_size || '50x25',
      dpi: Number(b.dpi || 203),
      status: b.status,
      notes: b.notes || null,
      printedAt: b.printed_at || null,
      createdAt: b.created_at,
      requestedQty,
      printedQty,
      cancelledQty,
      remainingQty,
      items,
    };
  }
}

Injectable()(LabelsService);
Inject(SupabaseProvider)(LabelsService, undefined, 0);
