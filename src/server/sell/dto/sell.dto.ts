import { BadRequestException } from '@nestjs/common';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_PAYMENT_METHODS = new Set([
  'cash',
  'card',
  'bank_transfer',
  'jazzcash',
  'easypaisa',
  'raast',
  'khata',
]);

export interface CreateCustomerDto {
  fullName: string;
  phone: string;
  email: string | null;
  city: string | null;
  notes: string | null;
  whatsappConsent: boolean;
}

export interface HoldBillItemDto {
  variantId: string;
  productId: string | null;
  name: string;
  variantLabel: string;
  sku: string;
  unitPrice: number;
  quantity: number;
  lineDiscount: number;
  note: string;
}

export interface HoldBillDiscountDto {
  mode: string;
  value: number;
  reason: string;
}

export interface HoldBillDto {
  customerId: string | null;
  items: HoldBillItemDto[];
  discount: HoldBillDiscountDto | null;
  note: string | null;
}

export interface CompleteSaleItemDto {
  variant_id: string;
  quantity: number;
  line_discount: number;
  note: string | null;
}

export interface CompleteSalePaymentDto {
  method_code: string;
  amount: number;
  tendered_amount: number | null;
  reference_no: string | null;
}

export interface CompleteSaleBillDiscountDto {
  mode: 'percent' | 'fixed';
  value: number;
  reason: string;
}

export interface CompleteSaleDto {
  items: CompleteSaleItemDto[];
  payments: CompleteSalePaymentDto[];
  billDiscount: CompleteSaleBillDiscountDto | null;
  customerId: string | null;
  heldBillId: string | null;
  shiftId: string | null;
  clientSyncId: string | null;
  notes: string | null;
  renderFormat: string;
}

export function assertUuid(value: unknown, label = 'id'): string {
  const s = String(value || '').trim();
  if (!UUID_RE.test(s)) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: `Invalid ${label}.`,
    });
  }
  return s;
}

export function normalizePakistanPhone(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '');
  let d = digits;
  if (d.startsWith('0092')) d = d.slice(4);
  else if (d.startsWith('92') && d.length >= 12) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  if (!/^3\d{9}$/.test(d)) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'Enter a valid Pakistani mobile number (e.g. 0300 1234567).',
      field: 'phone',
    });
  }
  return `0${d}`;
}

export function validateCreateCustomerDto(body: any): CreateCustomerDto {
  if (!body || typeof body !== 'object') {
    throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Request body is required.' });
  }
  const fullName = String(body.fullName || body.name || '').trim().replace(/\s+/g, ' ');
  if (fullName.length < 2 || fullName.length > 80) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'Customer name must be between 2 and 80 characters.',
      field: 'name',
    });
  }

  const phone = normalizePakistanPhone(body.phone);
  const email = body.email ? String(body.email).trim().slice(0, 120) : null;
  const city = body.city ? String(body.city).trim().slice(0, 60) : null;
  const notes = body.notes ? String(body.notes).trim().slice(0, 240) : null;

  return {
    fullName,
    phone,
    email: email || null,
    city: city || null,
    notes: notes || null,
    whatsappConsent: Boolean(body.whatsappConsent ?? body.whatsapp ?? false),
  };
}

export function validateHoldBillDto(body: any): HoldBillDto {
  if (!body || typeof body !== 'object') {
    throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Request body is required.' });
  }
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'Add at least one item before holding a bill.',
    });
  }
  if (rawItems.length > 100) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'A held bill cannot contain more than 100 items.',
    });
  }

  const items: HoldBillItemDto[] = rawItems.map((it: any) => {
    const variantId = assertUuid(it?.variantId || it?.variant_id, 'variantId');
    const qty = Number(it?.quantity ?? it?.qty);
    if (!Number.isFinite(qty) || qty <= 0 || qty > 1000) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Each item quantity must be between 1 and 1000.',
      });
    }
    const lineDiscount = Number(it?.lineDiscount ?? it?.disc ?? 0);
    if (!Number.isFinite(lineDiscount) || lineDiscount < 0) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Line discount cannot be negative.',
      });
    }
    return {
      variantId,
      productId: it?.productId && UUID_RE.test(String(it.productId)) ? String(it.productId) : null,
      name: String(it?.name || '').trim().slice(0, 120),
      variantLabel: String(it?.variantLabel || it?.variant || '').trim().slice(0, 120),
      sku: String(it?.sku || '').trim().slice(0, 64),
      unitPrice: Number(it?.unitPrice ?? it?.price ?? 0) || 0,
      quantity: Math.round(qty * 1000) / 1000,
      lineDiscount: Math.round(lineDiscount * 100) / 100,
      note: String(it?.note || '').trim().slice(0, 120),
    };
  });

  const customerId = body.customerId ? assertUuid(body.customerId, 'customerId') : null;
  let discount: HoldBillDiscountDto | null = null;
  if (body.discount && typeof body.discount === 'object') {
    const mode = String(body.discount.mode || '').toLowerCase();
    const val = Number(body.discount.value || 0);
    if ((mode === 'pct' || mode === 'percent' || mode === 'rs' || mode === 'fixed') && Number.isFinite(val) && val > 0) {
      discount = {
        mode: mode === 'percent' ? 'pct' : mode === 'fixed' ? 'rs' : mode,
        value: Math.round(val * 100) / 100,
        reason: String(body.discount.reason || '').trim().slice(0, 80),
      };
    }
  }

  return {
    customerId,
    items,
    discount,
    note: String(body.note || '').trim().slice(0, 200) || null,
  };
}

export function validateCompleteSaleDto(body: any): CompleteSaleDto {
  if (!body || typeof body !== 'object') {
    throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Checkout payload is required.' });
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'Cart is empty. Add at least one item before charging.',
    });
  }
  if (rawItems.length > 150) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'A single sale cannot exceed 150 line items.',
    });
  }

  const items: CompleteSaleItemDto[] = rawItems.map((it: any) => {
    const variantId = assertUuid(it?.variantId || it?.variant_id, 'variantId');
    const quantity = Number(it?.quantity ?? it?.qty);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1000) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Each item quantity must be a positive number up to 1000.',
      });
    }
    const lineDiscount = Number(it?.lineDiscount ?? it?.line_discount ?? it?.disc ?? 0);
    if (!Number.isFinite(lineDiscount) || lineDiscount < 0) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Line discount must be zero or positive.',
      });
    }
    const note = String(it?.note || '').trim().slice(0, 120) || null;
    return {
      variant_id: variantId,
      quantity: Math.round(quantity * 1000) / 1000,
      line_discount: Math.round(lineDiscount * 100) / 100,
      note,
    };
  });

  const rawPayments = Array.isArray(body.payments) ? body.payments : [];
  if (rawPayments.length === 0) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'At least one payment entry is required.',
    });
  }
  if (rawPayments.length > 10) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'Too many split payment parts (max 10).',
    });
  }

  const codeMap: Record<string, string> = {
    cash: 'cash',
    card: 'card',
    bank: 'bank_transfer',
    bank_transfer: 'bank_transfer',
    jazzcash: 'jazzcash',
    easypaisa: 'easypaisa',
    raast: 'raast',
    khata: 'khata',
  };

  const payments: CompleteSalePaymentDto[] = rawPayments.map((p: any) => {
    const rawCode = String(p?.methodCode || p?.method_code || p?.method || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_');
    const methodCode = codeMap[rawCode];
    if (!methodCode || !ALLOWED_PAYMENT_METHODS.has(methodCode)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: `Unsupported payment method "${p?.methodCode || p?.method || ''}".`,
      });
    }
    const amount = Number(p?.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Payment amount must be zero or positive.',
      });
    }
    const tenderedRaw = p?.tenderedAmount ?? p?.tendered_amount;
    const tenderedAmount =
      tenderedRaw !== undefined && tenderedRaw !== null && tenderedRaw !== ''
        ? Number(tenderedRaw)
        : null;
    if (tenderedAmount !== null && (!Number.isFinite(tenderedAmount) || tenderedAmount < 0)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Cash received amount must be valid.',
      });
    }
    const referenceNo = String(p?.referenceNo || p?.reference_no || p?.ref || '').trim().slice(0, 60) || null;
    return {
      method_code: methodCode,
      amount: Math.round(amount * 100) / 100,
      tendered_amount: tenderedAmount !== null ? Math.round(tenderedAmount * 100) / 100 : null,
      reference_no: referenceNo,
    };
  });

  let billDiscount: CompleteSaleBillDiscountDto | null = null;
  const rawDisc = body.billDiscount || body.discount || null;
  if (rawDisc && typeof rawDisc === 'object') {
    const rawMode = String(rawDisc.mode || '').toLowerCase();
    const val = Number(rawDisc.value || 0);
    if (val > 0) {
      if (!['pct', 'percent', 'rs', 'fixed'].includes(rawMode)) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Discount mode must be percent or fixed amount.',
        });
      }
      if (!Number.isFinite(val) || val < 0) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Discount value must be positive.',
        });
      }
      if ((rawMode === 'pct' || rawMode === 'percent') && val > 100) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Percentage discount cannot exceed 100%.',
        });
      }
      const reason = String(rawDisc.reason || '').trim().slice(0, 80);
      if (!reason) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Please provide a reason for the bill discount.',
        });
      }
      billDiscount = {
        mode: rawMode === 'pct' || rawMode === 'percent' ? 'percent' : 'fixed',
        value: Math.round(val * 100) / 100,
        reason,
      };
    }
  }

  const customerId = body.customerId ? assertUuid(body.customerId, 'customerId') : null;
  const heldBillId = body.heldBillId ? assertUuid(body.heldBillId, 'heldBillId') : null;
  const shiftId = body.shiftId ? assertUuid(body.shiftId, 'shiftId') : null;

  const clientSyncId = String(body.clientSyncId || body.client_sync_id || '').trim().slice(0, 80) || null;
  const notes = String(body.notes || body.billNote || '').trim().slice(0, 240) || null;
  const renderFormat = ['thermal_58mm', 'thermal_80mm', 'a4'].includes(String(body.renderFormat || ''))
    ? String(body.renderFormat)
    : 'thermal_80mm';

  const hasKhata = payments.some((p) => p.method_code === 'khata' && p.amount > 0);
  if (hasKhata && !customerId) {
    throw new BadRequestException({
      code: 'CUSTOMER_REQUIRED_FOR_KHATA',
      message: 'Please select a customer before using Khata payment.',
    });
  }

  return {
    items,
    payments,
    billDiscount,
    customerId,
    heldBillId,
    shiftId,
    clientSyncId,
    notes,
    renderFormat,
  };
}
