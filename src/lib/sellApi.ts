export interface SellBusinessCategory {
  id: string;
  slug: string;
  name: string;
  isPrimary?: boolean;
}

export interface SellBootstrapResponse {
  shop: {
    businessId: string;
    name: string;
    currency: string;
    branchId: string;
    branchName: string;
    branchAddress: string | null;
    branchCity: string | null;
    branchPhone: string | null;
    branches: Array<{ id: string; name: string; code: string | null; city: string | null; isMain: boolean }>;
  };
  staff: {
    userId: string;
    memberId: string;
    name: string;
    role: string;
    roleDisplay: string;
    canSell: boolean;
    canHighDiscount: boolean;
  };
  businessCategories: SellBusinessCategory[];
  businessCategorySlugs: string[];
  nextBillNumber: number;
  heldCount: number;
  salesCount: number;
}

export interface SellVariant {
  id: string;
  productId: string;
  sku: string;
  variantName: string;
  colourName: string | null;
  sizeName: string;
  costPrice: number;
  sellingPrice: number;
  salePrice: number | null;
  effectivePrice: number;
  reorderLevel: number;
  onHand: number;
  reserved: number;
  quarantined: number;
  inTransit: number;
  available: number;
  barcode: string | null;
  barcodes: Array<{ id: string; barcode: string; barcodeType: string; isPrimary: boolean }>;
  isLow: boolean;
  isOut: boolean;
}

export interface SellProduct {
  id: string;
  sku: string;
  name: string;
  brand: string | null;
  description: string | null;
  productType: 'shoe' | 'bag' | 'shoe_care' | string;
  department: string;
  categoryId: string | null;
  subcategoryId: string | null;
  categoryPath: string;
  unitOfMeasure: string;
  sizeSystem: string | null;
  sizeRun: string[];
  coreSizes: string[];
  costPrice: number;
  sellingPrice: number;
  salePrice: number | null;
  effectivePrice: number;
  imageUrl: string | null;
  colors: string[];
  sizes: string[];
  totalOnHand: number;
  totalReserved: number;
  totalAvailable: number;
  variants: SellVariant[];
}

export interface SellCategory {
  id: string;
  parentId: string | null;
  name: string;
  path?: string;
  productGroup?: string;
  sellableCount: number;
}

export interface SellCustomer {
  id: string;
  name: string;
  fullName: string;
  phone: string;
  email?: string | null;
  city?: string | null;
  notes?: string | null;
  khata: number;
  khataBalance: number;
  last: string;
  whatsapp?: boolean;
}

export interface SellHeldBill {
  id: string;
  holdNumber: number;
  billNo: number;
  customerId: string | null;
  customer: SellCustomer | null;
  customerName: string;
  items: Array<{
    variantId: string;
    productId?: string | null;
    name: string;
    variantLabel: string;
    sku: string;
    unitPrice: number;
    quantity: number;
    lineDiscount?: number;
    note?: string;
  }>;
  itemsSummary: string;
  discount: { mode: 'pct' | 'rs'; value: number; reason: string } | null;
  note: string;
  count: number;
  total: number;
  heldAt: string;
  time: string;
}

export interface CompletedSaleRecord {
  id: string;
  billNo: number;
  billNumber: number;
  receiptNumber: string;
  receiptId: string | null;
  status: string;
  shop: {
    name: string;
    branch: string;
    address: string;
    city: string;
    phone: string;
    currency: string;
  };
  staff: string;
  customer: SellCustomer | null;
  lines: Array<{
    id: string;
    productId: string;
    variantId: string;
    name: string;
    variant: string;
    sku: string;
    price: number;
    originalPrice: number;
    qty: number;
    disc: number;
    total: number;
    note: string;
  }>;
  parts: Array<{
    id?: string;
    methodCode: string;
    method: string;
    amount: number;
    tenderedAmount: number;
    ref: string;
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

export class SellApiError extends Error {
  status: number;
  code: string;
  field?: string;
  details?: Record<string, any>;

  constructor(message: string, status = 500, code = 'SERVER_ERROR', field?: string, details?: Record<string, any>) {
    super(message);
    this.name = 'SellApiError';
    this.status = status;
    this.code = code;
    this.field = field;
    this.details = details;
  }
}

let activeBranchId: string | null = null;

export function setSellActiveBranch(branchId: string | null) {
  activeBranchId = branchId;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    ...(activeBranchId ? { 'X-Branch-Id': activeBranchId } : {}),
    ...((init.headers as Record<string, string>) || {}),
  };

  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    cache: 'no-store',
    headers,
  });

  let payload: any = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok || !payload?.ok) {
    const err = payload?.error || {};
    throw new SellApiError(
      err.message || `Request failed (${res.status})`,
      res.status,
      err.code || 'REQUEST_FAILED',
      err.field,
      err
    );
  }

  return payload.data as T;
}

export const sellApi = {
  getBootstrap: () => request<SellBootstrapResponse>('/api/sell/bootstrap'),

  listProducts: (params?: { q?: string; categoryId?: string; subcategoryId?: string; productType?: string; page?: number; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.categoryId) sp.set('categoryId', params.categoryId);
    if (params?.subcategoryId) sp.set('subcategoryId', params.subcategoryId);
    if (params?.productType) sp.set('productType', params.productType);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return request<{ products: SellProduct[]; total: number; page: number; limit: number; hasMore: boolean }>(
      `/api/sell/products${qs ? `?${qs}` : ''}`
    );
  },

  getProduct: (id: string) => request<{ product: SellProduct }>(`/api/sell/products/${encodeURIComponent(id)}`),

  getVariantStock: (id: string) =>
    request<{ variantId: string; onHand: number; reserved: number; quarantined: number; available: number; isSellable: boolean }>(
      `/api/sell/variants/${encodeURIComponent(id)}/stock`
    ),

  lookupBarcode: (code: string) =>
    request<{ barcode: string; product: SellProduct; variant: SellVariant }>(
      `/api/sell/barcode/${encodeURIComponent(code.trim())}`
    ),

  listCategories: () =>
    request<{ categories: SellCategory[]; totalSellableProducts: number; businessCategories: SellBusinessCategory[] }>(
      '/api/sell/categories'
    ),

  listCustomers: (q?: string) => {
    const qs = q ? `?q=${encodeURIComponent(q)}` : '';
    return request<{ customers: SellCustomer[] }>(`/api/sell/customers${qs}`);
  },

  createCustomer: (payload: { name: string; phone: string; whatsappConsent?: boolean; notes?: string }) =>
    request<{ customer: SellCustomer }>('/api/sell/customers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listHeldBills: () => request<{ heldBills: SellHeldBill[] }>('/api/sales/held'),

  holdBill: (payload: {
    customerId?: string | null;
    items: Array<{
      variantId: string;
      productId?: string | null;
      name: string;
      variantLabel: string;
      sku: string;
      unitPrice: number;
      quantity: number;
      lineDiscount?: number;
      note?: string;
    }>;
    discount?: { mode: 'pct' | 'rs'; value: number; reason: string } | null;
    note?: string;
  }) =>
    request<{ heldBill: { id: string; holdNumber: number; heldAt: string } }>('/api/sales/held', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  restoreHeldBill: (id: string) =>
    request<{
      restored: {
        id: string;
        holdNumber: number;
        customer: SellCustomer | null;
        items: Array<{
          variantId: string;
          productId: string;
          productType: string;
          name: string;
          variantLabel: string;
          sku: string;
          unitPrice: number;
          quantity: number;
          availableStock: number;
          lineDiscount: number;
          note: string;
        }>;
        discount: { mode: 'pct' | 'rs'; value: number; reason: string } | null;
        note: string;
      };
      warnings: string[];
    }>(`/api/sales/held/${encodeURIComponent(id)}/restore`, { method: 'POST' }),

  discardHeldBill: (id: string) =>
    request<{ discarded: boolean; id: string }>(`/api/sales/held/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  completeSale: (payload: {
    clientSyncId: string;
    customerId?: string | null;
    heldBillId?: string | null;
    notes?: string | null;
    renderFormat?: 'thermal_58mm' | 'thermal_80mm' | 'a4';
    billDiscount?: { mode: 'pct' | 'rs'; value: number; reason: string } | null;
    items: Array<{
      variantId: string;
      quantity: number;
      lineDiscount?: number;
      note?: string;
    }>;
    payments: Array<{
      methodCode: string;
      amount: number;
      tenderedAmount?: number | null;
      referenceNo?: string | null;
    }>;
  }) =>
    request<{ sale: CompletedSaleRecord; idempotent: boolean }>('/api/sales', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listSales: (q?: string, limit = 20) => {
    const sp = new URLSearchParams();
    if (q) sp.set('q', q);
    sp.set('limit', String(limit));
    return request<{ sales: Array<any> }>(`/api/sales?${sp.toString()}`);
  },

  getSale: (id: string) => request<{ sale: CompletedSaleRecord }>(`/api/sales/${encodeURIComponent(id)}`),
};
