import { BadRequestException } from '@nestjs/common';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_PNG_DATA_URI = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

export type PrinterPurpose = 'receipt' | 'label' | 'both';
export type PrinterConnectionType = 'browser' | 'usb' | 'wifi' | 'bluetooth' | 'network';
export type LabelMediaSize = '38x25' | '38.1x25.4' | '50x30' | '50x25' | 'A4';
export type PrintOrientation = 'portrait' | 'landscape';

export interface SavePrinterDto {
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
}

export interface ReceiptPrintDesign {
  name: string;
  contact: string;
  font: 'compact' | 'standard' | 'large';
  rule: 'dashed' | 'solid';
  align: 'center' | 'left';
  emphasis: boolean;
}

export interface UpdateReceiptSettingsDto {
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

export interface SaveLabelTemplateDto {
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
}

export interface LogPrintJobDto {
  printerId: string | null;
  documentType: 'receipt' | 'invoice' | 'label' | 'test_receipt' | 'test_label';
  referenceLabel: string;
  mediaSize: string;
  copies: number;
  saleId: string | null;
  labelBatchId: string | null;
  status: 'dialog_opened' | 'downloaded' | 'completed';
}

export function assertPrinterUuid(id: unknown, field = 'id'): string {
  const val = String(id || '').trim();
  if (!UUID_RE.test(val)) {
    throw new BadRequestException({ code: 'INVALID_UUID', message: `Invalid ${field}.` });
  }
  return val;
}

export function mediaDimensions(mediaSize: LabelMediaSize): { w: number; h: number } {
  switch (mediaSize) {
    case '38.1x25.4':
      return { w: 38.1, h: 25.4 };
    case '50x30':
      return { w: 50, h: 30 };
    case '50x25':
      return { w: 50, h: 25 };
    case 'A4':
      return { w: 210, h: 297 };
    case '38x25':
    default:
      return { w: 38, h: 25 };
  }
}

export function normalizeMediaSize(val: unknown): LabelMediaSize {
  const s = String(val || '38x25').trim();
  if (s === '38' || s === '38x25') return '38x25';
  if (s === '38.1' || s === '38.1x25.4') return '38.1x25.4';
  if (s === '50' || s === '50x30') return '50x30';
  if (s === '50x25') return '50x25';
  if (s.toUpperCase() === 'A4') return 'A4';
  return '38x25';
}

export function validateSavePrinterDto(body: Record<string, unknown>): SavePrinterDto {
  const name = String(body.name || '').trim();
  if (name.length < 2 || name.length > 80) {
    throw new BadRequestException({
      code: 'INVALID_PRINTER_NAME',
      message: 'Printer name must be between 2 and 80 characters.',
    });
  }

  const rawPurpose = String(body.purpose || body.printerRole || 'receipt').toLowerCase();
  const purpose: PrinterPurpose =
    rawPurpose === 'label' || rawPurpose === 'both' ? rawPurpose : 'receipt';

  const rawConn = String(body.connectionType || 'usb').toLowerCase();
  const connectionType: PrinterConnectionType =
    rawConn === 'browser' ||
    rawConn === 'usb' ||
    rawConn === 'wifi' ||
    rawConn === 'bluetooth' ||
    rawConn === 'network'
      ? rawConn
      : 'usb';

  const rawWidth = Number(body.paperWidthMm ?? 80);
  const paperWidthMm =
    rawWidth === 58 ? 58 : rawWidth === 210 ? 210 : rawWidth >= 30 && rawWidth <= 220 ? Math.round(rawWidth) : 80;

  const rawHeight = body.paperHeightMm != null && body.paperHeightMm !== '' ? Number(body.paperHeightMm) : null;
  const paperHeightMm =
    rawHeight !== null && Number.isFinite(rawHeight) && rawHeight >= 15 && rawHeight <= 400
      ? Math.round(rawHeight * 10) / 10
      : null;

  const labelMediaSize = normalizeMediaSize(body.labelMediaSize || '38x25');
  const dpi: 203 | 300 = Number(body.dpi) === 300 ? 300 : 203;

  const rawMargin = Number(body.marginsMm ?? 3);
  const marginsMm = Number.isFinite(rawMargin) ? Math.min(20, Math.max(0, Math.round(rawMargin * 10) / 10)) : 3;

  const orientation: PrintOrientation =
    String(body.orientation || 'portrait').toLowerCase() === 'landscape' ? 'landscape' : 'portrait';

  const defaultCopies = Math.min(10, Math.max(1, Math.round(Number(body.defaultCopies || 1) || 1)));

  const hostRaw = String(body.networkHost || '').trim();
  const portRaw = body.networkPort != null && body.networkPort !== '' ? Number(body.networkPort) : null;
  const networkPort =
    portRaw !== null && Number.isInteger(portRaw) && portRaw >= 1 && portRaw <= 65535 ? portRaw : null;

  const notesRaw = String(body.notes || '').trim();

  return {
    name,
    purpose,
    connectionType,
    paperWidthMm,
    paperHeightMm,
    labelMediaSize,
    dpi,
    marginsMm,
    orientation,
    defaultCopies,
    autoPrint: body.autoPrint !== false,
    quickNextSale: body.quickNextSale !== false,
    networkHost: hostRaw ? hostRaw.slice(0, 120) : null,
    networkPort,
    notes: notesRaw ? notesRaw.slice(0, 240) : null,
    isDefault: Boolean(body.isDefault),
    isActive: body.isActive !== false,
  };
}

export function validateReceiptSettingsDto(body: Record<string, unknown>): UpdateReceiptSettingsDto {
  const w = Number(body.paperWidthMm ?? 80);
  const paperWidthMm: 58 | 80 | 210 = w === 58 ? 58 : w === 210 ? 210 : 80;
  const copies = Math.min(5, Math.max(1, Math.round(Number(body.copies || 1) || 1)));
  const returnWindowDays = Math.min(
    365,
    Math.max(0, Math.round(Number(body.returnWindowDays ?? 7) || 0))
  );

  let logoImage: string | null = null;
  if (typeof body.logoImage === 'string' && body.logoImage.trim().length > 0) {
    const trimmed = body.logoImage.trim();
    if (!SAFE_PNG_DATA_URI.test(trimmed) || trimmed.length > 260_000) {
      throw new BadRequestException({
        code: 'INVALID_LOGO',
        message: 'Receipt logo must be a valid PNG image under 200 KB.',
      });
    }
    logoImage = trimmed;
  }

  const rawLang = String(body.language || 'en').toLowerCase();
  const language: 'en' | 'ur' | 'bilingual' =
    rawLang === 'ur' || rawLang === 'bilingual' || rawLang === 'both'
      ? rawLang === 'both'
        ? 'bilingual'
        : (rawLang as 'ur' | 'bilingual')
      : 'en';

  const rawPd =
    body.printDesign && typeof body.printDesign === 'object'
      ? (body.printDesign as Record<string, unknown>)
      : null;
  const pdFont = String(rawPd?.font || 'standard').toLowerCase();
  const pdRule = String(rawPd?.rule || 'dashed').toLowerCase();
  const pdAlign = String(rawPd?.align || 'center').toLowerCase();
  const printDesign: ReceiptPrintDesign = {
    name: String(rawPd?.name || '').trim().slice(0, 60),
    contact: String(rawPd?.contact || '').trim().slice(0, 120),
    font: pdFont === 'compact' || pdFont === 'large' ? pdFont : 'standard',
    rule: pdRule === 'solid' ? 'solid' : 'dashed',
    align: pdAlign === 'left' ? 'left' : 'center',
    emphasis: Boolean(rawPd?.emphasis),
  };

  return {
    paperWidthMm,
    copies,
    autoPrint: body.autoPrint !== false,
    quickNextSale: body.quickNextSale !== false,
    showLogo: body.showLogo !== false,
    logoImage,
    showAddress: body.showAddress !== false,
    showCustomer: body.showCustomer !== false,
    showPoweredBy: body.showPoweredBy !== false,
    showLookupBarcode: body.showLookupBarcode !== false,
    returnWindowDays,
    topLine: String(body.topLine || '').trim().slice(0, 120),
    footerText:
      String(body.footerText || 'Shukriya! Please visit again.').trim().slice(0, 240) ||
      'Shukriya! Please visit again.',
    language,
    printDesign,
    ...(body.autoPrintExplicit === true ? { autoPrintExplicit: true } : {}),
  };
}

export function validateSaveLabelTemplateDto(body: Record<string, unknown>): SaveLabelTemplateDto {
  const name = String(body.name || '').trim();
  if (name.length < 2 || name.length > 80) {
    throw new BadRequestException({
      code: 'INVALID_TEMPLATE_NAME',
      message: 'Label template name must be between 2 and 80 characters.',
    });
  }
  const mediaSize = normalizeMediaSize(body.mediaSize || '38x25');
  const fallbackDims = mediaDimensions(mediaSize);
  const labelWidthMm =
    body.labelWidthMm != null && Number.isFinite(Number(body.labelWidthMm))
      ? Math.min(220, Math.max(20, Number(body.labelWidthMm)))
      : fallbackDims.w;
  const labelHeightMm =
    body.labelHeightMm != null && Number.isFinite(Number(body.labelHeightMm))
      ? Math.min(300, Math.max(12, Number(body.labelHeightMm)))
      : fallbackDims.h;
  const dpi: 203 | 300 = Number(body.dpi) === 300 ? 300 : 203;
  const rawFmt = String(body.barcodeFormat || 'CODE128').toUpperCase();
  const barcodeFormat: 'CODE128' | 'EAN13' | 'QR' =
    rawFmt === 'EAN13' || rawFmt === 'QR' ? rawFmt : 'CODE128';
  const rawMargin = Number(body.marginsMm ?? 1);
  const marginsMm = Number.isFinite(rawMargin) ? Math.min(10, Math.max(0, rawMargin)) : 1;

  const rawHeader = String(body.designHeader || 'product').toLowerCase();
  const designHeader: 'product' | 'article' | 'brand' =
    rawHeader === 'article' || rawHeader === 'brand' ? rawHeader : 'product';
  const designBrand = String(body.designBrand || '').trim().slice(0, 40);
  const designWeight: 'bold' | 'regular' =
    String(body.designWeight || 'bold').toLowerCase() === 'regular' ? 'regular' : 'bold';

  return {
    name,
    mediaSize,
    labelWidthMm,
    labelHeightMm,
    dpi,
    barcodeFormat,
    marginsMm,
    showShopName: body.showShopName !== false,
    showSku: body.showSku !== false,
    showSize: body.showSize !== false,
    showColor: body.showColor !== false,
    showPrice: body.showPrice !== false,
    showSalePrice: body.showSalePrice !== false,
    showBarcodeText: body.showBarcodeText !== false,
    isDefault: Boolean(body.isDefault),
    designHeader,
    designBrand,
    designWeight,
  };
}

export function validateLogPrintJobDto(body: Record<string, unknown>): LogPrintJobDto {
  const rawType = String(body.documentType || 'receipt').toLowerCase();
  const documentType: LogPrintJobDto['documentType'] =
    rawType === 'invoice' ||
    rawType === 'label' ||
    rawType === 'test_receipt' ||
    rawType === 'test_label'
      ? rawType
      : 'receipt';

  const rawStatus = String(body.status || 'dialog_opened').toLowerCase();
  const status: LogPrintJobDto['status'] =
    rawStatus === 'downloaded' || rawStatus === 'completed' ? rawStatus : 'dialog_opened';

  const printerId =
    body.printerId && UUID_RE.test(String(body.printerId)) ? String(body.printerId) : null;
  const saleId = body.saleId && UUID_RE.test(String(body.saleId)) ? String(body.saleId) : null;
  const labelBatchId =
    body.labelBatchId && UUID_RE.test(String(body.labelBatchId))
      ? String(body.labelBatchId)
      : null;

  return {
    printerId,
    documentType,
    referenceLabel: String(body.referenceLabel || documentType).trim().slice(0, 120),
    mediaSize: String(body.mediaSize || '80mm').trim().slice(0, 40),
    copies: Math.min(250, Math.max(1, Math.round(Number(body.copies || 1) || 1))),
    saleId,
    labelBatchId,
    status,
  };
}
