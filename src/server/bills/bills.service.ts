import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseProvider } from '../common/supabase.provider';
import type { SellContext } from '../sell/sell-context.guard';
import {
  assertBillUuid,
  type ListBillsQueryDto,
  type RecordBillPaymentDto,
} from './dto/bills.dto';

export type BillPaymentStatus = 'paid' | 'partial' | 'unpaid';

const DIGITAL_CODES = new Set(['jazzcash', 'easypaisa', 'raast', 'card', 'bank']);

function formatMethodLabel(code: string): string {
  switch (String(code || '').toLowerCase()) {
    case 'cash':
      return 'Cash';
    case 'jazzcash':
      return 'JazzCash';
    case 'easypaisa':
      return 'EasyPaisa';
    case 'raast':
      return 'Raast';
    case 'card':
      return 'Card';
    case 'bank':
      return 'Bank';
    case 'khata':
      return 'Khata';
    default:
      return code ? code.charAt(0).toUpperCase() + code.slice(1) : 'Cash';
  }
}

function computePaymentStatus(total: number, paid: number, due: number): BillPaymentStatus {
  if (due <= 0.009) return 'paid';
  if (paid > 0.009) return 'partial';
  return total > 0 ? 'unpaid' : 'paid';
}

function formatDateLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-PK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatTimeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-PK', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export class BillsService {
  private readonly supabase: SupabaseProvider;

  constructor(supabaseProvider: SupabaseProvider) {
    this.supabase = supabaseProvider;
  }

  /**
   * Lists bills for the authenticated business & branch with server-computed KPIs,
   * search, date range, payment status, payment method, sorting, and pagination.
   */
  async listBills(ctx: SellContext, query: ListBillsQueryDto) {
    const admin = this.supabase.getAdminClient();

    let dbQuery = admin
      .from('sales')
      .select(
        'id, bill_number, status, subtotal_amount, discount_amount, tax_amount, total_amount, paid_amount, due_amount, change_given, notes, sold_at, customer_id, cashier_member_id, customers(id, full_name, phone, khata_balance), sale_payments(id, method_code, amount, tendered_amount, reference_no, status, paid_at), sale_items(id, quantity, product_name_snapshot), receipts(id, receipt_number)'
      )
      .eq('business_id', ctx.businessId)
      .eq('branch_id', ctx.branchId)
      .neq('status', 'voided')
      .neq('status', 'cancelled')
      .order('sold_at', { ascending: false })
      .limit(500);

    if (query.dateFrom) {
      dbQuery = dbQuery.gte('sold_at', `${query.dateFrom}T00:00:00.000Z`);
    }
    if (query.dateTo) {
      dbQuery = dbQuery.lte('sold_at', `${query.dateTo}T23:59:59.999Z`);
    }

    const { data, error } = await dbQuery;
    if (error) {
      throw new InternalServerErrorException({
        code: 'BILLS_LOAD_FAILED',
        message: 'Could not load bills from the database.',
      });
    }

    // Resolve cashier display names in one batched query
    const cashierIds = [
      ...new Set(
        (data || [])
          .map((row: any) => row.cashier_member_id)
          .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
      ),
    ];
    const cashierNames = new Map<string, string>();
    if (cashierIds.length > 0) {
      for (let i = 0; i < cashierIds.length; i += 80) {
        const chunk = cashierIds.slice(i, i + 80);
        const { data: members } = await admin
          .from('business_members')
          .select('id, user_profiles:user_id(full_name)')
          .eq('business_id', ctx.businessId)
          .in('id', chunk);
        for (const m of members || []) {
          const name = (m as any).user_profiles?.full_name;
          if (name) cashierNames.set((m as any).id, name);
        }
      }
    }

    const mappedAll = (data || []).map((row: any) => {
      const payments = Array.isArray(row.sale_payments) ? row.sale_payments : [];
      const nonKhataPayments = payments.filter((p: any) => String(p.method_code).toLowerCase() !== 'khata');
      const uniqueMethodCodes = [...new Set(payments.map((p: any) => String(p.method_code || '').toLowerCase()))];

      const total = Number(row.total_amount || 0);
      const paidAmount = Number(row.paid_amount || 0);
      const dueAmount = Math.max(0, Number(row.due_amount || 0));
      const paymentStatus = computePaymentStatus(total, paidAmount, dueAmount);

      let methodCategory: 'cash' | 'khata' | 'digital' | 'split' = 'cash';
      let methodLabel = 'Cash';
      if (uniqueMethodCodes.length > 1) {
        methodCategory = 'split';
        methodLabel = 'Split';
      } else if (uniqueMethodCodes.length === 1) {
        const only = String(uniqueMethodCodes[0] || 'cash');
        if (only === 'khata') {
          methodCategory = 'khata';
          methodLabel = 'Khata';
        } else if (DIGITAL_CODES.has(only)) {
          methodCategory = 'digital';
          methodLabel = formatMethodLabel(only);
        } else {
          methodCategory = 'cash';
          methodLabel = 'Cash';
        }
      } else if (dueAmount > 0 && paidAmount <= 0) {
        methodCategory = 'khata';
        methodLabel = 'Khata';
      }

      const items = Array.isArray(row.sale_items) ? row.sale_items : [];
      const itemCount = items.reduce((sum: number, i: any) => sum + Number(i.quantity || 0), 0);
      const firstItemName = items[0]?.product_name_snapshot || '';
      const receipt = Array.isArray(row.receipts) ? row.receipts[0] : row.receipts;
      const receiptNumber = receipt?.receipt_number || `RCP-${row.bill_number}`;
      const customer = row.customers
        ? {
            id: row.customers.id,
            name: row.customers.full_name,
            phone: row.customers.phone || '',
            khata: Number(row.customers.khata_balance || 0),
          }
        : null;

      return {
        id: row.id,
        billNo: Number(row.bill_number),
        billNumber: Number(row.bill_number),
        receiptNumber,
        status: row.status,
        paymentStatus,
        subtotal: Number(row.subtotal_amount || 0),
        discount: Number(row.discount_amount || 0),
        tax: Number(row.tax_amount || 0),
        total,
        paidAmount,
        dueAmount,
        change: Number(row.change_given || 0),
        itemCount,
        firstItemName,
        paymentCount: nonKhataPayments.length || payments.length,
        method: methodLabel,
        methodCategory,
        paymentRefs: payments
          .map((p: any) => String(p.reference_no || '').trim())
          .filter(Boolean),
        staff: cashierNames.get(row.cashier_member_id) || ctx.staffName || 'Cashier',
        customer,
        notes: row.notes || '',
        soldAt: row.sold_at,
        dateLabel: formatDateLabel(row.sold_at),
        timeLabel: formatTimeLabel(row.sold_at),
      };
    });

    // Dashboard KPIs over date/branch scope (before status/method tab filters so summary stays informative)
    const summary = {
      totalBills: mappedAll.length,
      totalSales: Math.round(mappedAll.reduce((s, b) => s + b.total, 0) * 100) / 100,
      collectedTotal: Math.round(mappedAll.reduce((s, b) => s + b.paidAmount, 0) * 100) / 100,
      paidBills: mappedAll.filter((b) => b.paymentStatus === 'paid').length,
      partiallyPaidBills: mappedAll.filter((b) => b.paymentStatus === 'partial').length,
      unpaidBills: mappedAll.filter((b) => b.paymentStatus === 'unpaid').length,
      outstandingBalance: Math.round(mappedAll.reduce((s, b) => s + b.dueAmount, 0) * 100) / 100,
    };

    // Apply search, paymentStatus, and methodCategory filters
    const qLower = query.q.toLowerCase();
    const qDigits = query.q.replace(/\D/g, '');

    let filtered = mappedAll.filter((b) => {
      if (query.status !== 'all' && b.paymentStatus !== query.status) return false;
      if (query.method !== 'all' && b.methodCategory !== query.method) return false;
      if (qLower) {
        const hay = [
          String(b.billNo),
          b.receiptNumber,
          b.customer?.name || 'walk-in',
          b.customer?.phone || '',
          b.staff,
          b.firstItemName,
          b.notes,
          ...b.paymentRefs,
        ]
          .join(' ')
          .toLowerCase();
        const digitMatch =
          qDigits.length >= 2 &&
          (String(b.billNo).includes(qDigits) ||
            (b.customer?.phone || '').replace(/\D/g, '').includes(qDigits));
        if (!hay.includes(qLower) && !digitMatch) return false;
      }
      return true;
    });

    // Apply sorting
    filtered = [...filtered].sort((a, b) => {
      switch (query.sort) {
        case 'oldest':
          return new Date(a.soldAt).getTime() - new Date(b.soldAt).getTime();
        case 'highest':
          return b.total - a.total;
        case 'lowest':
          return a.total - b.total;
        case 'balance':
          return b.dueAmount - a.dueAmount || new Date(b.soldAt).getTime() - new Date(a.soldAt).getTime();
        case 'newest':
        default:
          return new Date(b.soldAt).getTime() - new Date(a.soldAt).getTime();
      }
    });

    const totalCount = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / query.limit));
    const safePage = Math.min(query.page, totalPages);
    const start = (safePage - 1) * query.limit;
    const bills = filtered.slice(start, start + query.limit);

    return {
      shop: {
        businessId: ctx.businessId,
        name: ctx.businessName,
        branchId: ctx.branchId,
        branchName: ctx.branchName,
        address: ctx.branchAddress || '',
        city: ctx.branchCity || '',
        phone: ctx.branchPhone || '',
        currency: ctx.currency,
      },
      summary,
      pagination: {
        page: safePage,
        limit: query.limit,
        totalCount,
        totalPages,
      },
      bills,
    };
  }

  /**
   * Fetches the full immutable historical detail for a single bill including line snapshots,
   * discounts, payment ledger history, and remaining due balance.
   */
  async getBillDetail(ctx: SellContext, saleId: string) {
    const id = assertBillUuid(saleId, 'billId');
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
      throw new NotFoundException({
        code: 'BILL_NOT_FOUND',
        message: 'Bill record not found.',
      });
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
        .select('id, method_code, amount, tendered_amount, reference_no, status, paid_at, recorded_by')
        .eq('business_id', ctx.businessId)
        .eq('sale_id', id)
        .order('paid_at', { ascending: true }),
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

    const lines = (itemsRes.data || []).map((i: any) => ({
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
      tax: Number(i.tax_amount || 0),
      total: Number(i.line_total || 0),
      note: i.note || '',
    }));

    const parts = (paymentsRes.data || []).map((p: any) => ({
      id: p.id,
      methodCode: p.method_code,
      method: formatMethodLabel(p.method_code),
      amount: Number(p.amount || 0),
      tenderedAmount: Number(p.tendered_amount ?? p.amount ?? 0),
      ref: p.reference_no || '',
      status: p.status || 'settled',
      paidAt: p.paid_at,
      paidDateLabel: formatDateLabel(p.paid_at),
      paidTimeLabel: formatTimeLabel(p.paid_at),
    }));

    const total = Number(sale.total_amount || 0);
    const paidAmount = Number(sale.paid_amount || 0);
    const dueAmount = Math.max(0, Number(sale.due_amount || 0));
    const paymentStatus = computePaymentStatus(total, paidAmount, dueAmount);
    const uniqueCodes = [...new Set(parts.map((p) => String(p.methodCode || '').toLowerCase()))];
    const method =
      uniqueCodes.length > 1
        ? 'Split'
        : parts[0]?.method || (dueAmount > 0 ? 'Khata' : 'Cash');
    const received = parts.reduce(
      (sum, p) => sum + (p.methodCode === 'cash' ? p.tenderedAmount : p.amount),
      0
    );
    const count = lines.reduce((sum, l) => sum + l.qty, 0);
    const cashierData: any = cashierRes.data;
    const cashierName = cashierData?.user_profiles?.full_name || ctx.staffName || 'Cashier';
    const saleCustomer: any = sale.customers;

    return {
      bill: {
        id: sale.id,
        billNo: Number(sale.bill_number),
        billNumber: Number(sale.bill_number),
        receiptNumber: receiptRes.data?.receipt_number || `RCP-${sale.bill_number}`,
        receiptId: receiptRes.data?.id || null,
        status: sale.status,
        paymentStatus,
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
        lines,
        discounts: discountsRes.data || [],
        parts,
        method,
        count,
        subtotal: Number(sale.subtotal_amount || 0),
        discount: Number(sale.discount_amount || 0),
        goods: Math.max(0, total - Number(sale.tax_amount || 0)),
        fee: 0,
        tax: Number(sale.tax_amount || 0),
        total,
        paidAmount,
        dueAmount,
        received,
        change: Number(sale.change_given || 0),
        notes: sale.notes || '',
        soldAt: sale.sold_at,
        dateLabel: formatDateLabel(sale.sold_at),
        time: formatTimeLabel(sale.sold_at),
      },
    };
  }

  /**
   * Records an additional / partial payment against an unpaid or partially paid bill.
   * Uses atomic DB RPC bill_record_payment_tx with safe service-level fallback.
   */
  async recordPayment(ctx: SellContext, saleId: string, dto: RecordBillPaymentDto) {
    const id = assertBillUuid(saleId, 'billId');
    const admin = this.supabase.getAdminClient();

    const refCombined = [dto.referenceNo, dto.note].filter(Boolean).join(' · ').slice(0, 120) || null;

    const { data: rpcResult, error: rpcErr } = await admin.rpc('bill_record_payment_tx', {
      p_payload: {
        business_id: ctx.businessId,
        branch_id: ctx.branchId,
        sale_id: id,
        recorded_by: ctx.memberId,
        method_code: dto.methodCode,
        amount: dto.amount,
        reference_no: refCombined,
      },
    });

    if (!rpcErr && rpcResult?.payment_id) {
      const detail = await this.getBillDetail(ctx, id);
      return {
        ...detail,
        recordedPaymentId: rpcResult.payment_id,
      };
    }

    if (rpcErr) {
      const msg = String(rpcErr.message || '');
      const isMissingRpc =
        rpcErr.code === '42883' ||
        rpcErr.code === 'PGRST202' ||
        msg.includes('Could not find the function public.bill_record_payment_tx');

      if (!isMissingRpc) {
        if (msg.includes('SALE_NOT_FOUND')) {
          throw new NotFoundException({ code: 'BILL_NOT_FOUND', message: 'Bill not found.' });
        }
        if (msg.includes('OVERPAYMENT') || msg.includes('ALREADY_PAID')) {
          throw new ConflictException({
            code: 'PAYMENT_CONFLICT',
            message: msg.replace(/^.*?(OVERPAYMENT|ALREADY_PAID):\s*/i, ''),
          });
        }
        throw new BadRequestException({
          code: 'PAYMENT_REJECTED',
          message: msg.replace(/^.*?VALIDATION_ERROR:\s*/i, '') || 'Could not record payment.',
        });
      }

      // Safe fallback when migration 0016 has not been applied yet
      return this._recordPaymentFallback(ctx, id, dto, refCombined);
    }

    throw new InternalServerErrorException({
      code: 'PAYMENT_FAILED',
      message: 'Could not record payment.',
    });
  }

  private async _recordPaymentFallback(
    ctx: SellContext,
    saleId: string,
    dto: RecordBillPaymentDto,
    refCombined: string | null
  ) {
    const admin = this.supabase.getAdminClient();
    const { data: sale, error: sErr } = await admin
      .from('sales')
      .select('id, branch_id, customer_id, status, total_amount, paid_amount, due_amount')
      .eq('business_id', ctx.businessId)
      .eq('id', saleId)
      .maybeSingle();

    if (sErr || !sale) {
      throw new NotFoundException({ code: 'BILL_NOT_FOUND', message: 'Bill not found.' });
    }
    if (sale.status === 'voided' || sale.status === 'cancelled') {
      throw new BadRequestException({
        code: 'INVALID_BILL_STATUS',
        message: 'Cannot record payment on a voided or cancelled bill.',
      });
    }

    const currentDue = Math.max(0, Number(sale.due_amount || 0));
    if (currentDue <= 0) {
      throw new ConflictException({
        code: 'ALREADY_PAID',
        message: 'This bill is already paid in full.',
      });
    }
    if (dto.amount > currentDue + 0.009) {
      throw new ConflictException({
        code: 'OVERPAYMENT',
        message: `Payment amount (Rs ${dto.amount.toLocaleString()}) exceeds remaining balance (Rs ${currentDue.toLocaleString()}).`,
      });
    }

    const now = new Date().toISOString();
    const { data: insertedPay, error: payErr } = await admin
      .from('sale_payments')
      .insert({
        business_id: ctx.businessId,
        branch_id: sale.branch_id || ctx.branchId,
        sale_id: saleId,
        method_code: dto.methodCode,
        amount: dto.amount,
        tendered_amount: dto.amount,
        reference_no: refCombined,
        status: 'settled',
        recorded_by: ctx.memberId,
        paid_at: now,
      })
      .select('id')
      .single();

    if (payErr || !insertedPay) {
      throw new InternalServerErrorException({
        code: 'PAYMENT_INSERT_FAILED',
        message: 'Could not save payment record.',
      });
    }

    const newPaid = Math.round((Number(sale.paid_amount || 0) + dto.amount) * 100) / 100;
    const newDue = Math.max(0, Math.round((currentDue - dto.amount) * 100) / 100);

    const { error: updErr } = await admin
      .from('sales')
      .update({ paid_amount: newPaid, due_amount: newDue, updated_at: now })
      .eq('id', saleId)
      .eq('business_id', ctx.businessId);

    if (updErr) {
      // Compensating delete of orphan payment row
      await admin
        .from('sale_payments')
        .delete()
        .eq('id', insertedPay.id)
        .eq('business_id', ctx.businessId);
      throw new InternalServerErrorException({
        code: 'BILL_UPDATE_FAILED',
        message: 'Could not update bill balance. Payment was rolled back safely.',
      });
    }

    if (sale.customer_id) {
      const { data: cust } = await admin
        .from('customers')
        .select('id, khata_balance')
        .eq('id', sale.customer_id)
        .eq('business_id', ctx.businessId)
        .maybeSingle();
      if (cust) {
        const nextKhata = Math.max(
          0,
          Math.round((Number(cust.khata_balance || 0) - dto.amount) * 100) / 100
        );
        await admin
          .from('customers')
          .update({ khata_balance: nextKhata, last_activity_at: now, updated_at: now })
          .eq('id', cust.id)
          .eq('business_id', ctx.businessId);
      }
    }

    const detail = await this.getBillDetail(ctx, saleId);
    return {
      ...detail,
      recordedPaymentId: insertedPay.id,
    };
  }
}

Injectable()(BillsService);
Inject(SupabaseProvider)(BillsService, undefined, 0);
