import { SET } from './common';

export type PrinterPurpose = 'receipt' | 'label' | 'both';
export type PrinterConnectionType = 'browser' | 'usb' | 'wifi' | 'bluetooth' | 'network';
export type LabelMediaSize = '38x25' | '38.1x25.4' | '50x30' | '50x25' | 'A4';
export type PrintOrientation = 'portrait' | 'landscape';

export interface PrinterProfile {
  id: string;
  name: string;
  purpose: PrinterPurpose;
  connectionType: PrinterConnectionType;
  paperWidthMm: number;
  paperHeightMm: number | null;
  labelMediaSize: LabelMediaSize;
  dpi: 203 | 300;
  marginsMm: number;
  orientation: PrintOrientation;
  defaultCopies: number;
  autoPrint: boolean;
  quickNextSale: boolean;
  networkHost: string | null;
  networkPort: number | null;
  notes: string | null;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptPrintDesign {
  name: string;
  contact: string;
  font: 'compact' | 'standard' | 'large';
  rule: 'dashed' | 'solid';
  align: 'center' | 'left';
  emphasis: boolean;
}

export interface ReceiptSettingsProfile {
  paperWidthMm: 58 | 80 | 210;
  copies: number;
  autoPrint: boolean;
  quickNextSale: boolean;
  showLogo: boolean;
  logoImage: string | null;
  showAddress: boolean;
  showCustomer: boolean;
  showPoweredBy: boolean;
  showLookupBarcode: boolean;
  returnWindowDays: number;
  topLine: string;
  footerText: string;
  language: 'en' | 'ur' | 'bilingual';
  printDesign?: ReceiptPrintDesign;
  autoPrintExplicit?: boolean;
}

export interface LabelTemplateProfile {
  id: string;
  name: string;
  mediaSize: LabelMediaSize;
  labelWidthMm: number;
  labelHeightMm: number;
  dpi: 203 | 300;
  barcodeFormat: 'CODE128' | 'EAN13' | 'QR';
  marginsMm: number;
  showShopName: boolean;
  showSku: boolean;
  showSize: boolean;
  showColor: boolean;
  showPrice: boolean;
  showSalePrice: boolean;
  showBarcodeText: boolean;
  isDefault: boolean;
  designHeader?: 'product' | 'article' | 'brand';
  designBrand?: string;
  designWeight?: 'bold' | 'regular';
  updatedAt: string;
}

export interface PrintJobEntry {
  id: string;
  printerId: string | null;
  documentType: string;
  referenceLabel: string;
  mediaSize: string;
  copies: number;
  status: string;
  saleId?: string | null;
  createdAt: string;
}

export interface PrintersBootstrapResponse {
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
  printers: PrinterProfile[];
  defaultReceiptPrinter: PrinterProfile | null;
  defaultLabelPrinter: PrinterProfile | null;
  receiptSettings: ReceiptSettingsProfile;
  labelTemplates: LabelTemplateProfile[];
  defaultLabelTemplate: LabelTemplateProfile;
  recentJobs: PrintJobEntry[];
  canManage: boolean;
}

export interface PrintersApiResult<T> {
  ok: boolean;
  data?: T;
  error?: { code?: string; message?: string };
}

let cachedBootstrap: PrintersBootstrapResponse | null = null;
let cachedAt = 0;

/**
 * Syncs persisted database printer & receipt settings into the runtime SET object
 * so Sell, Bill Book, Receipt80, and Labels automatically honor saved preferences.
 */
export function applyPrintersBootstrapToRuntime(data: PrintersBootstrapResponse): void {
  cachedBootstrap = data;
  cachedAt = Date.now();

  const rc = data.receiptSettings;
  const rp = data.defaultReceiptPrinter;
  const lp = data.defaultLabelPrinter;

  const effectivePaper =
    rc?.paperWidthMm ||
    (rp?.paperWidthMm === 58 ? 58 : rp?.paperWidthMm === 210 ? 210 : 80);

  SET.pr = {
    ...(SET.pr || {}),
    paper: effectivePaper,
    auto: (rc?.autoPrint ?? rp?.autoPrint) !== false,
    quickNext: (rc?.quickNextSale ?? rp?.quickNextSale) !== false,
    copies: (rc?.copies ?? rp?.defaultCopies ?? 1) >= 2,
    copiesCount: Math.max(1, Number(rc?.copies ?? rp?.defaultCopies ?? 1)),
    label: Boolean(lp),
    labelSize: lp?.labelMediaSize || data.defaultLabelTemplate?.mediaSize || '38x25',
    dpi: lp?.dpi || data.defaultLabelTemplate?.dpi || 203,
    marginsMm: rp?.marginsMm ?? 3,
    defaultReceiptPrinterId: rp?.id || null,
    defaultLabelPrinterId: lp?.id || null,
  };

  SET.rc = {
    ...(SET.rc || {}),
    logo: rc?.showLogo !== false,
    logoImage: rc?.logoImage || null,
    addr: rc?.showAddress !== false,
    cust: rc?.showCustomer !== false,
    powered: rc?.showPoweredBy !== false,
    lookup: rc?.showLookupBarcode !== false,
    days: rc?.returnWindowDays ?? 7,
    top: rc?.topLine || '',
    foot: rc?.footerText || 'Shukriya! Please visit again.',
    lang: rc?.language === 'bilingual' ? 'both' : rc?.language || 'en',
    printDesign: rc?.printDesign || {
      name: '',
      contact: '',
      font: 'standard',
      rule: 'dashed',
      align: 'center',
      emphasis: false,
    },
  };

  if (data.shop?.name) {
    SET.shop = {
      ...(SET.shop || {}),
      name: data.shop.name,
      address: data.shop.address || SET.shop?.address || '',
      phone: data.shop.phone || SET.shop?.phone || '',
    };
  }
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<PrintersApiResult<T>> {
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

export const printersApi = {
  async getBootstrap(force = false): Promise<PrintersApiResult<PrintersBootstrapResponse>> {
    if (!force && cachedBootstrap && Date.now() - cachedAt < 15_000) {
      return { ok: true, data: cachedBootstrap };
    }
    const res = await requestJson<PrintersBootstrapResponse>('/api/printers');
    if (res.ok && res.data) {
      applyPrintersBootstrapToRuntime(res.data);
    }
    return res;
  },

  async createPrinter(
    payload: Partial<PrinterProfile> & { name: string }
  ): Promise<PrintersApiResult<{ printer: PrinterProfile; bootstrap: PrintersBootstrapResponse }>> {
    const res = await requestJson<{ printer: PrinterProfile; bootstrap: PrintersBootstrapResponse }>(
      '/api/printers',
      { method: 'POST', body: JSON.stringify(payload) }
    );
    if (res.ok && res.data?.bootstrap) {
      applyPrintersBootstrapToRuntime(res.data.bootstrap);
    }
    return res;
  },

  async updatePrinter(
    printerId: string,
    payload: Partial<PrinterProfile>
  ): Promise<PrintersApiResult<{ bootstrap: PrintersBootstrapResponse }>> {
    const res = await requestJson<{ bootstrap: PrintersBootstrapResponse }>(
      `/api/printers/${encodeURIComponent(printerId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    );
    if (res.ok && res.data?.bootstrap) {
      applyPrintersBootstrapToRuntime(res.data.bootstrap);
    }
    return res;
  },

  async deletePrinter(
    printerId: string
  ): Promise<PrintersApiResult<{ deleted: boolean; bootstrap: PrintersBootstrapResponse }>> {
    const res = await requestJson<{ deleted: boolean; bootstrap: PrintersBootstrapResponse }>(
      `/api/printers/${encodeURIComponent(printerId)}`,
      { method: 'DELETE' }
    );
    if (res.ok && res.data?.bootstrap) {
      applyPrintersBootstrapToRuntime(res.data.bootstrap);
    }
    return res;
  },

  async updateReceiptSettings(
    payload: Partial<ReceiptSettingsProfile>
  ): Promise<PrintersApiResult<{ bootstrap: PrintersBootstrapResponse }>> {
    const res = await requestJson<{ bootstrap: PrintersBootstrapResponse }>(
      '/api/printers/receipt-settings',
      { method: 'PUT', body: JSON.stringify(payload) }
    );
    if (res.ok && res.data?.bootstrap) {
      applyPrintersBootstrapToRuntime(res.data.bootstrap);
    }
    return res;
  },

  async createLabelTemplate(
    payload: Partial<LabelTemplateProfile> & { name: string }
  ): Promise<PrintersApiResult<{ bootstrap: PrintersBootstrapResponse }>> {
    const res = await requestJson<{ bootstrap: PrintersBootstrapResponse }>(
      '/api/labels/templates',
      { method: 'POST', body: JSON.stringify(payload) }
    );
    if (res.ok && res.data?.bootstrap) {
      applyPrintersBootstrapToRuntime(res.data.bootstrap);
    }
    return res;
  },

  async updateLabelTemplate(
    templateId: string,
    payload: Partial<LabelTemplateProfile>
  ): Promise<PrintersApiResult<{ bootstrap: PrintersBootstrapResponse }>> {
    const res = await requestJson<{ bootstrap: PrintersBootstrapResponse }>(
      `/api/labels/templates/${encodeURIComponent(templateId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    );
    if (res.ok && res.data?.bootstrap) {
      applyPrintersBootstrapToRuntime(res.data.bootstrap);
    }
    return res;
  },

  async deleteLabelTemplate(
    templateId: string
  ): Promise<PrintersApiResult<{ deleted: boolean; bootstrap: PrintersBootstrapResponse }>> {
    const res = await requestJson<{ deleted: boolean; bootstrap: PrintersBootstrapResponse }>(
      `/api/labels/templates/${encodeURIComponent(templateId)}`,
      { method: 'DELETE' }
    );
    if (res.ok && res.data?.bootstrap) {
      applyPrintersBootstrapToRuntime(res.data.bootstrap);
    }
    return res;
  },

  logPrintJob(payload: {
    printerId?: string | null;
    documentType: 'receipt' | 'invoice' | 'label' | 'test_receipt' | 'test_label';
    referenceLabel: string;
    mediaSize: string;
    copies?: number;
    saleId?: string | null;
    labelBatchId?: string | null;
    status?: 'dialog_opened' | 'downloaded' | 'completed';
  }): Promise<PrintersApiResult<{ job: PrintJobEntry }>> {
    return requestJson<{ job: PrintJobEntry }>('/api/printers/jobs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export async function loadRuntimePrintConfig(
  force = false
): Promise<PrintersBootstrapResponse | null> {
  const res = await printersApi.getBootstrap(force);
  return res.ok && res.data ? res.data : null;
}
