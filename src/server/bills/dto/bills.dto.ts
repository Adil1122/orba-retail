import { BadRequestException } from '@nestjs/common';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const BILL_PAYMENT_METHODS = new Set([
  'cash',
  'jazzcash',
  'easypaisa',
  'raast',
  'card',
  'bank',
]);

export interface ListBillsQueryDto {
  q: string;
  status: 'all' | 'paid' | 'partial' | 'unpaid';
  method: 'all' | 'cash' | 'khata' | 'digital' | 'split';
  dateFrom: string | null;
  dateTo: string | null;
  sort: 'newest' | 'oldest' | 'highest' | 'lowest' | 'balance';
  page: number;
  limit: number;
}

export interface RecordBillPaymentDto {
  methodCode: string;
  amount: number;
  referenceNo: string | null;
  note: string | null;
}

export function assertBillUuid(id: unknown, field = 'id'): string {
  const val = String(id || '').trim();
  if (!UUID_RE.test(val)) {
    throw new BadRequestException({
      code: 'INVALID_UUID',
      message: `Invalid ${field}.`,
    });
  }
  return val;
}

function parseIsoDate(val: unknown): string | null {
  const s = String(val || '').trim();
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return null;
  return s;
}

export function parseListBillsQuery(raw: Record<string, string | undefined>): ListBillsQueryDto {
  const q = String(raw.q || '').trim().slice(0, 120);

  const rawStatus = String(raw.status || 'all').toLowerCase();
  const status: ListBillsQueryDto['status'] =
    rawStatus === 'paid' || rawStatus === 'partial' || rawStatus === 'unpaid' ? rawStatus : 'all';

  const rawMethod = String(raw.method || 'all').toLowerCase();
  const method: ListBillsQueryDto['method'] =
    rawMethod === 'cash' ||
    rawMethod === 'khata' ||
    rawMethod === 'digital' ||
    rawMethod === 'split'
      ? rawMethod
      : 'all';

  const rawSort = String(raw.sort || 'newest').toLowerCase();
  const sort: ListBillsQueryDto['sort'] =
    rawSort === 'oldest' ||
    rawSort === 'highest' ||
    rawSort === 'lowest' ||
    rawSort === 'balance'
      ? rawSort
      : 'newest';

  const page = Math.max(1, Math.min(500, Number.parseInt(String(raw.page || '1'), 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(String(raw.limit || '25'), 10) || 25));

  return {
    q,
    status,
    method,
    dateFrom: parseIsoDate(raw.dateFrom),
    dateTo: parseIsoDate(raw.dateTo),
    sort,
    page,
    limit,
  };
}

export function validateRecordBillPaymentDto(body: Record<string, unknown>): RecordBillPaymentDto {
  const methodCode = String(body.methodCode || body.method_code || 'cash')
    .trim()
    .toLowerCase();
  if (!BILL_PAYMENT_METHODS.has(methodCode)) {
    throw new BadRequestException({
      code: 'INVALID_PAYMENT_METHOD',
      message: 'Choose a valid payment method (Cash, JazzCash, EasyPaisa, Raast, Card, or Bank).',
    });
  }

  const amount = Math.round(Number(body.amount || 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new BadRequestException({
      code: 'INVALID_AMOUNT',
      message: 'Payment amount must be greater than Rs 0.',
    });
  }
  if (amount > 99_999_999) {
    throw new BadRequestException({
      code: 'INVALID_AMOUNT',
      message: 'Payment amount exceeds allowed maximum.',
    });
  }

  const refRaw = String(body.referenceNo || body.reference_no || '').trim();
  const noteRaw = String(body.note || '').trim();

  return {
    methodCode,
    amount,
    referenceNo: refRaw ? refRaw.slice(0, 80) : null,
    note: noteRaw ? noteRaw.slice(0, 240) : null,
  };
}
