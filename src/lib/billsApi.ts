export type BillPaymentStatus = 'paid' | 'partial' | 'unpaid';

export interface BillListItem {
  id: string;
  billNo: number;
  billNumber: number;
  receiptNumber: string;
  status: string;
  paymentStatus: BillPaymentStatus;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  change: number;
  itemCount: number;
  firstItemName: string;
  paymentCount: number;
  method: string;
  methodCategory: 'cash' | 'khata' | 'digital' | 'split';
  paymentRefs: string[];
  staff: string;
  customer: { id: string; name: string; phone: string; khata: number } | null;
  notes: string;
  soldAt: string;
  dateLabel: string;
  timeLabel: string;
}

export interface BillDetailRecord {
  id: string;
  billNo: number;
  billNumber: number;
  receiptNumber: string;
  receiptId: string | null;
  status: string;
  paymentStatus: BillPaymentStatus;
  shop: {
    name: string;
    branch: string;
    address: string;
    city: string;
    phone: string;
    currency: string;
  };
  staff: string;
  customer: { id: string; name: string; phone: string; khata: number } | null;
  lines: Array<{
    id: string;
    productId: string | null;
    variantId: string | null;
    name: string;
    variant: string;
    sku: string;
    price: number;
    originalPrice: number;
    qty: number;
    disc: number;
    tax: number;
    total: number;
    note: string;
  }>;
  discounts: Array<any>;
  parts: Array<{
    id: string;
    methodCode: string;
    method: string;
    amount: number;
    tenderedAmount: number;
    ref: string;
    status: string;
    paidAt: string;
    paidDateLabel: string;
    paidTimeLabel: string;
  }>;
  method: string;
  count: number;
  subtotal: number;
  discount: number;
  goods: number;
  fee: number;
  tax: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  received: number;
  change: number;
  notes: string;
  soldAt: string;
  dateLabel: string;
  time: string;
}

export interface BillsListResponse {
  shop: {
    businessId: string;
    name: string;
    branchId: string;
    branchName: string;
    address: string;
    city: string;
    phone: string;
    currency: string;
  };
  summary: {
    totalBills: number;
    totalSales: number;
    collectedTotal: number;
    paidBills: number;
    partiallyPaidBills: number;
    unpaidBills: number;
    outstandingBalance: number;
  };
  pagination: {
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
  };
  bills: BillListItem[];
}

export interface ApiResult<T> {
  ok: boolean;
  data?: T;
  error?: { code?: string; message?: string };
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (init.method && init.method !== 'GET') {
      headers['Content-Type'] = 'application/json';
      headers['X-Requested-With'] = 'XMLHttpRequest';
    }
    const res = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...init,
      headers,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      return {
        ok: false,
        error: json?.error || { code: 'REQUEST_FAILED', message: 'Could not complete request.' },
      };
    }
    return { ok: true, data: json.data as T };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: 'NETWORK_ERROR', message: err?.message || 'Network error.' },
    };
  }
}

export const billsApi = {
  listBills(params: {
    q?: string;
    status?: 'all' | 'paid' | 'partial' | 'unpaid';
    method?: 'all' | 'cash' | 'khata' | 'digital' | 'split';
    dateFrom?: string;
    dateTo?: string;
    sort?: 'newest' | 'oldest' | 'highest' | 'lowest' | 'balance';
    page?: number;
    limit?: number;
  } = {}): Promise<ApiResult<BillsListResponse>> {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.status && params.status !== 'all') sp.set('status', params.status);
    if (params.method && params.method !== 'all') sp.set('method', params.method);
    if (params.dateFrom) sp.set('dateFrom', params.dateFrom);
    if (params.dateTo) sp.set('dateTo', params.dateTo);
    if (params.sort) sp.set('sort', params.sort);
    if (params.page) sp.set('page', String(params.page));
    if (params.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return requestJson<BillsListResponse>(`/api/bills${qs ? `?${qs}` : ''}`);
  },

  getBillDetail(billId: string): Promise<ApiResult<{ bill: BillDetailRecord }>> {
    return requestJson<{ bill: BillDetailRecord }>(`/api/bills/${encodeURIComponent(billId)}`);
  },

  recordPayment(
    billId: string,
    payload: { methodCode: string; amount: number; referenceNo?: string; note?: string }
  ): Promise<ApiResult<{ bill: BillDetailRecord; recordedPaymentId: string }>> {
    return requestJson<{ bill: BillDetailRecord; recordedPaymentId: string }>(
      `/api/bills/${encodeURIComponent(billId)}/payments`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
};
