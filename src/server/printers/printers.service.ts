import {
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import crypto from 'crypto';
import { SupabaseProvider } from '../common/supabase.provider';
import type { SellContext } from '../sell/sell-context.guard';
import {
  assertPrinterUuid,
  mediaDimensions,
  normalizeMediaSize,
  type LabelMediaSize,
  type LogPrintJobDto,
  type PrinterConnectionType,
  type PrinterPurpose,
  type PrintOrientation,
  type ReceiptPrintDesign,
  type SaveLabelTemplateDto,
  type SavePrinterDto,
  type UpdateReceiptSettingsDto,
} from './dto/printers.dto';

export interface PrinterRecord {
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

export interface ReceiptSettingsRecord {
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
}

export interface LabelTemplateRecord {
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

export interface PrintJobRecord {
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

const DEFAULT_RECEIPT_PRINT_DESIGN: ReceiptPrintDesign = {
  name: '',
  contact: '',
  font: 'standard',
  rule: 'dashed',
  align: 'center',
  emphasis: false,
};

const DEFAULT_RECEIPT_SETTINGS: ReceiptSettingsRecord = {
  paperWidthMm: 80,
  copies: 1,
  autoPrint: true,
  quickNextSale: true,
  showLogo: true,
  logoImage: null,
  showAddress: true,
  showCustomer: true,
  showPoweredBy: true,
  showLookupBarcode: true,
  returnWindowDays: 7,
  topLine: '',
  footerText: 'Shukriya! Please visit again.',
  language: 'en',
  printDesign: DEFAULT_RECEIPT_PRINT_DESIGN,
};

const DEFAULT_LABEL_TEMPLATE: LabelTemplateRecord = {
  id: 'default-38x25',
  name: 'Standard Retail Sticker (38 × 25 mm)',
  mediaSize: '38x25',
  labelWidthMm: 38,
  labelHeightMm: 25,
  dpi: 203,
  barcodeFormat: 'CODE128',
  marginsMm: 1,
  showShopName: true,
  showSku: true,
  showSize: true,
  showColor: true,
  showPrice: true,
  showSalePrice: true,
  showBarcodeText: true,
  isDefault: true,
  updatedAt: new Date(0).toISOString(),
};

const MANAGE_PRINTER_ROLES = new Set(['owner', 'admin', 'super_admin', 'manager', 'stock_keeper', 'stockkeeper']);

function assertCanManage(ctx: SellContext) {
  if (!MANAGE_PRINTER_ROLES.has(ctx.roleName)) {
    throw new ForbiddenException({
      code: 'INSUFFICIENT_PERMISSIONS',
      message: 'Only owners, managers, or stockkeepers can change printer or template settings.',
    });
  }
}

export class PrintersService {
  private readonly supabase: SupabaseProvider;

  constructor(supabaseProvider: SupabaseProvider) {
    this.supabase = supabaseProvider;
  }

  /**
   * Reads settings_payload JSONB from business_settings as our resilient metadata layer
   * (always available even before optional 0016 columns are applied).
   */
  private async _readSettingsPayload(businessId: string): Promise<Record<string, any>> {
    const admin = this.supabase.getAdminClient();
    const { data } = await admin
      .from('business_settings')
      .select('settings_payload')
      .eq('business_id', businessId)
      .maybeSingle();
    return (data?.settings_payload && typeof data.settings_payload === 'object'
      ? data.settings_payload
      : {}) as Record<string, any>;
  }

  private async _writeSettingsPayload(businessId: string, patch: Record<string, any>) {
    const admin = this.supabase.getAdminClient();
    const existing = await this._readSettingsPayload(businessId);
    const merged = { ...existing, ...patch };
    const { data: row } = await admin
      .from('business_settings')
      .select('business_id')
      .eq('business_id', businessId)
      .maybeSingle();

    if (row) {
      await admin
        .from('business_settings')
        .update({ settings_payload: merged, updated_at: new Date().toISOString() })
        .eq('business_id', businessId);
    } else {
      await admin.from('business_settings').insert({
        business_id: businessId,
        settings_payload: merged,
      });
    }
  }

  private _mapPrinterRow(row: any, extrasMap: Record<string, any>): PrinterRecord {
    const ext = { ...(row.config || {}), ...(extrasMap[row.id] || {}) };
    const purpose: PrinterPurpose =
      row.printer_role === 'label' || row.printer_role === 'both'
        ? row.printer_role
        : ext.purpose === 'label' || ext.purpose === 'both'
          ? ext.purpose
          : 'receipt';
    const connRaw = String(row.connection_type || ext.connectionType || 'usb').toLowerCase();
    const connectionType: PrinterConnectionType =
      connRaw === 'browser' ||
      connRaw === 'usb' ||
      connRaw === 'wifi' ||
      connRaw === 'bluetooth' ||
      connRaw === 'network'
        ? (connRaw as PrinterConnectionType)
        : 'usb';

    const labelMediaSize = normalizeMediaSize(row.label_media_size || ext.labelMediaSize || '38x25');

    return {
      id: row.id,
      name: row.name || 'Printer',
      purpose,
      connectionType,
      paperWidthMm: Number(row.paper_width_mm ?? ext.paperWidthMm ?? 80),
      paperHeightMm:
        row.paper_height_mm != null
          ? Number(row.paper_height_mm)
          : ext.paperHeightMm != null
            ? Number(ext.paperHeightMm)
            : null,
      labelMediaSize,
      dpi: Number(row.dpi ?? ext.dpi ?? 203) === 300 ? 300 : 203,
      marginsMm: Number(row.margins_mm ?? ext.marginsMm ?? 3),
      orientation:
        String(row.orientation || ext.orientation || 'portrait').toLowerCase() === 'landscape'
          ? 'landscape'
          : 'portrait',
      defaultCopies: Math.max(1, Number(row.default_copies ?? ext.defaultCopies ?? 1)),
      autoPrint: (row.auto_print ?? ext.autoPrint) !== false,
      quickNextSale: (row.quick_next_sale ?? ext.quickNextSale) !== false,
      networkHost: row.network_host ?? ext.networkHost ?? null,
      networkPort: row.network_port != null ? Number(row.network_port) : ext.networkPort ?? null,
      notes: row.notes ?? ext.notes ?? null,
      isDefault: Boolean(row.is_default ?? ext.isDefault ?? false),
      isActive: (row.is_active ?? ext.isActive) !== false,
      createdAt: row.created_at || new Date().toISOString(),
      updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
    };
  }

  private _mapLabelTemplateRow(row: any): LabelTemplateRecord {
    const cfg = (row.layout_config && typeof row.layout_config === 'object' ? row.layout_config : {}) as Record<string, any>;
    const mediaSize = normalizeMediaSize(row.media_size || cfg.mediaSize || '38x25');
    const dims = mediaDimensions(mediaSize);
    return {
      id: row.id,
      name: row.name || 'Label Template',
      mediaSize,
      labelWidthMm: Number(row.label_width_mm ?? cfg.labelWidthMm ?? dims.w),
      labelHeightMm: Number(row.label_height_mm ?? cfg.labelHeightMm ?? dims.h),
      dpi: Number(row.dpi || 203) === 300 ? 300 : 203,
      barcodeFormat:
        row.barcode_format === 'EAN13' || row.barcode_format === 'QR' ? row.barcode_format : 'CODE128',
      marginsMm: Number(row.margins_mm ?? cfg.marginsMm ?? 1),
      showShopName: row.show_shop_name !== false,
      showSku: row.show_sku !== false,
      showSize: row.show_size !== false,
      showColor: (row.show_color ?? cfg.showColor) !== false,
      showPrice: row.show_price !== false,
      showSalePrice: row.show_sale_price !== false,
      showBarcodeText: (row.show_barcode_text ?? cfg.showBarcodeText) !== false,
      isDefault: Boolean(row.is_default),
      designHeader:
        cfg.designHeader === 'article' || cfg.designHeader === 'brand'
          ? cfg.designHeader
          : 'product',
      designBrand: typeof cfg.designBrand === 'string' ? cfg.designBrand : '',
      designWeight: cfg.designWeight === 'regular' ? 'regular' : 'bold',
      updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
    };
  }

  /**
   * Returns complete printers, receipt template settings, label templates, and recent print activity
   * for the authenticated business & branch.
   */
  async getBootstrap(ctx: SellContext) {
    const admin = this.supabase.getAdminClient();
    const [printersRes, receiptRes, labelTemplatesRes, jobsRes, payload] = await Promise.all([
      admin
        .from('printers')
        .select('*')
        .eq('business_id', ctx.businessId)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: true }),
      admin
        .from('receipt_templates')
        .select('*')
        .eq('business_id', ctx.businessId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin
        .from('label_templates')
        .select('*')
        .eq('business_id', ctx.businessId)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: true }),
      admin
        .from('print_jobs')
        .select('*')
        .eq('business_id', ctx.businessId)
        .order('created_at', { ascending: false })
        .limit(20),
      this._readSettingsPayload(ctx.businessId),
    ]);

    const extrasMap: Record<string, any> =
      payload.printer_extras && typeof payload.printer_extras === 'object'
        ? payload.printer_extras
        : {};

    let printers: PrinterRecord[] = [];
    if (!printersRes.error && Array.isArray(printersRes.data)) {
      printers = printersRes.data
        .filter((r: any) => !r.deleted_at)
        .map((r: any) => this._mapPrinterRow(r, extrasMap));
    } else if (Array.isArray(payload.printers_fallback)) {
      printers = payload.printers_fallback;
    }

    const activePrinters = printers.filter((p) => p.isActive);
    const defaultReceiptPrinter =
      activePrinters.find((p) => p.isDefault && (p.purpose === 'receipt' || p.purpose === 'both')) ||
      activePrinters.find((p) => p.purpose === 'receipt' || p.purpose === 'both') ||
      null;

    const defaultLabelPrinter =
      activePrinters.find((p) => p.isDefault && (p.purpose === 'label' || p.purpose === 'both')) ||
      activePrinters.find((p) => p.purpose === 'label' || p.purpose === 'both') ||
      null;

    const storedRc =
      payload.receipt_settings && typeof payload.receipt_settings === 'object'
        ? payload.receipt_settings
        : {};
    const rt: any = !receiptRes.error ? receiptRes.data : null;

    const receiptSettings: ReceiptSettingsRecord = {
      ...DEFAULT_RECEIPT_SETTINGS,
      ...storedRc,
      autoPrint:
        storedRc.autoPrint === false && storedRc.autoPrintExplicit === true
          ? false
          : true,
      ...(rt
        ? {
            showLogo: rt.show_logo ?? storedRc.showLogo ?? true,
            logoImage: rt.logo_url ?? storedRc.logoImage ?? null,
            showCustomer: rt.show_customer ?? storedRc.showCustomer ?? true,
            showPoweredBy: rt.show_powered_by ?? storedRc.showPoweredBy ?? true,
            returnWindowDays:
              rt.return_window_days != null
                ? Number(rt.return_window_days)
                : storedRc.returnWindowDays ?? 7,
            topLine: rt.header_text ?? storedRc.topLine ?? '',
            footerText:
              rt.footer_text ?? storedRc.footerText ?? DEFAULT_RECEIPT_SETTINGS.footerText,
            language:
              rt.language === 'ur' || rt.language === 'bilingual'
                ? rt.language
                : storedRc.language || 'en',
          }
        : {}),
      paperWidthMm:
        storedRc.paperWidthMm === 58 || storedRc.paperWidthMm === 210
          ? storedRc.paperWidthMm
          : defaultReceiptPrinter?.paperWidthMm === 58
            ? 58
            : defaultReceiptPrinter?.paperWidthMm === 210
              ? 210
              : 80,
      printDesign: {
        ...DEFAULT_RECEIPT_PRINT_DESIGN,
        ...(storedRc.printDesign && typeof storedRc.printDesign === 'object'
          ? storedRc.printDesign
          : {}),
      },
    };

    let labelTemplates: LabelTemplateRecord[] = [];
    if (!labelTemplatesRes.error && Array.isArray(labelTemplatesRes.data)) {
      labelTemplates = labelTemplatesRes.data.map((r: any) => this._mapLabelTemplateRow(r));
    } else if (Array.isArray(payload.label_templates_fallback)) {
      labelTemplates = payload.label_templates_fallback;
    }

    const defaultLabelTemplate =
      labelTemplates.find((t) => t.isDefault) || labelTemplates[0] || DEFAULT_LABEL_TEMPLATE;

    let recentJobs: PrintJobRecord[] = [];
    if (!jobsRes.error && Array.isArray(jobsRes.data) && jobsRes.data.length > 0) {
      recentJobs = jobsRes.data.map((j: any) => ({
        id: j.id,
        printerId: j.printer_id || null,
        documentType: j.document_type || j.metadata?.documentType || j.job_type || 'receipt',
        referenceLabel: j.metadata?.referenceLabel || j.document_type || 'Print job',
        mediaSize: j.media_size || j.metadata?.mediaSize || '80mm',
        copies: Number(j.copies || j.metadata?.copies || 1),
        status: j.metadata?.browserStatus || j.status || 'dialog_opened',
        saleId: j.metadata?.saleId || null,
        createdAt: j.created_at,
      }));
    } else if (Array.isArray(payload.recent_print_jobs)) {
      recentJobs = payload.recent_print_jobs;
    }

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
      printers,
      defaultReceiptPrinter,
      defaultLabelPrinter,
      receiptSettings,
      labelTemplates: labelTemplates.length > 0 ? labelTemplates : [DEFAULT_LABEL_TEMPLATE],
      defaultLabelTemplate,
      recentJobs,
      canManage: MANAGE_PRINTER_ROLES.has(ctx.roleName),
    };
  }

  async createPrinter(ctx: SellContext, dto: SavePrinterDto) {
    assertCanManage(ctx);
    const admin = this.supabase.getAdminClient();

    // Prevent duplicate printer records for the same shop + name + purpose
    const { data: existingRows } = await admin
      .from('printers')
      .select('*')
      .eq('business_id', ctx.businessId);
    const existingPayload = await this._readSettingsPayload(ctx.businessId);
    const existingExtras: Record<string, any> =
      existingPayload.printer_extras && typeof existingPayload.printer_extras === 'object'
        ? existingPayload.printer_extras
        : {};
    const targetKey = dto.name.trim().toLowerCase();
    const duplicate = (existingRows || []).find((row: any) => {
      if (row.deleted_at) return false;
      const mapped = this._mapPrinterRow(row, existingExtras);
      return mapped.name.trim().toLowerCase() === targetKey && mapped.purpose === dto.purpose;
    });
    if (duplicate?.id) {
      const updated = await this.updatePrinter(ctx, duplicate.id, {
        ...dto,
        isActive: true,
      });
      const matched = updated.bootstrap.printers.find((p) => p.id === duplicate.id);
      return {
        printer: matched || this._mapPrinterRow(duplicate, existingExtras),
        bootstrap: updated.bootstrap,
      };
    }

    // If setting default, clear previous default for the same role first
    if (dto.isDefault) {
      await this._clearDefaultForRole(ctx.businessId, dto.purpose);
    }

    const baseInsert: Record<string, any> = {
      business_id: ctx.businessId,
      branch_id: ctx.branchId,
      name: dto.name,
      connection_type: dto.connectionType === 'wifi' ? 'network' : dto.connectionType,
      paper_width_mm: dto.paperWidthMm,
      is_default: dto.isDefault,
      is_active: dto.isActive,
      printer_role: dto.purpose,
      dpi: dto.dpi,
      label_media_size: dto.labelMediaSize,
      print_mode: 'browser',
      network_host: dto.networkHost,
      network_port: dto.networkPort,
    };

    const extendedInsert: Record<string, any> = {
      ...baseInsert,
      paper_height_mm: dto.paperHeightMm,
      margins_mm: dto.marginsMm,
      orientation: dto.orientation,
      default_copies: dto.defaultCopies,
      auto_print: dto.autoPrint,
      quick_next_sale: dto.quickNextSale,
      notes: dto.notes,
      config: {
        connectionType: dto.connectionType,
        marginsMm: dto.marginsMm,
        orientation: dto.orientation,
        defaultCopies: dto.defaultCopies,
        autoPrint: dto.autoPrint,
        quickNextSale: dto.quickNextSale,
        paperHeightMm: dto.paperHeightMm,
        notes: dto.notes,
      },
    };

    let inserted: any = null;
    const firstTry = await admin.from('printers').insert(extendedInsert).select('*').single();
    if (!firstTry.error && firstTry.data) {
      inserted = firstTry.data;
    } else {
      // Retry with base columns (pre-0016 DB compatibility)
      const secondTry = await admin.from('printers').insert(baseInsert).select('*').single();
      if (!secondTry.error && secondTry.data) {
        inserted = secondTry.data;
      } else {
        // Minimal retry if connection_type constraint differs (e.g. 'usb' | 'network' | 'bluetooth')
        const safeConn = dto.connectionType === 'browser' ? 'usb' : dto.connectionType === 'wifi' ? 'network' : dto.connectionType;
        const thirdTry = await admin
          .from('printers')
          .insert({
            business_id: ctx.businessId,
            branch_id: ctx.branchId,
            name: dto.name,
            connection_type: safeConn,
            paper_width_mm: dto.paperWidthMm,
            is_default: dto.isDefault,
            is_active: dto.isActive,
          })
          .select('*')
          .single();
        if (thirdTry.error || !thirdTry.data) {
          throw new InternalServerErrorException({
            code: 'PRINTER_CREATE_FAILED',
            message: thirdTry.error?.message || 'Could not save printer configuration.',
          });
        }
        inserted = thirdTry.data;
      }
    }

    // Store extended metadata safely in business_settings.settings_payload.printer_extras
    const payload = await this._readSettingsPayload(ctx.businessId);
    const extras = { ...(payload.printer_extras || {}) };
    extras[inserted.id] = {
      purpose: dto.purpose,
      connectionType: dto.connectionType,
      paperWidthMm: dto.paperWidthMm,
      paperHeightMm: dto.paperHeightMm,
      labelMediaSize: dto.labelMediaSize,
      dpi: dto.dpi,
      marginsMm: dto.marginsMm,
      orientation: dto.orientation,
      defaultCopies: dto.defaultCopies,
      autoPrint: dto.autoPrint,
      quickNextSale: dto.quickNextSale,
      networkHost: dto.networkHost,
      networkPort: dto.networkPort,
      notes: dto.notes,
    };
    await this._writeSettingsPayload(ctx.businessId, { printer_extras: extras });

    return {
      printer: this._mapPrinterRow(inserted, extras),
      bootstrap: await this.getBootstrap(ctx),
    };
  }

  async updatePrinter(ctx: SellContext, printerId: string, body: Record<string, unknown>) {
    assertCanManage(ctx);
    const id = assertPrinterUuid(printerId, 'printerId');
    const admin = this.supabase.getAdminClient();

    const { data: existing, error: fErr } = await admin
      .from('printers')
      .select('*')
      .eq('id', id)
      .eq('business_id', ctx.businessId)
      .maybeSingle();

    if (fErr || !existing) {
      throw new NotFoundException({ code: 'PRINTER_NOT_FOUND', message: 'Printer not found.' });
    }

    const payload = await this._readSettingsPayload(ctx.businessId);
    const extras = { ...(payload.printer_extras || {}) };
    const current = this._mapPrinterRow(existing, extras);

    const nextPurpose: PrinterPurpose =
      body.purpose === 'receipt' || body.purpose === 'label' || body.purpose === 'both'
        ? body.purpose
        : current.purpose;
    const nextDefault = body.isDefault !== undefined ? Boolean(body.isDefault) : current.isDefault;
    const nextActive = body.isActive !== undefined ? Boolean(body.isActive) : current.isActive;

    if (nextDefault) {
      await this._clearDefaultForRole(ctx.businessId, nextPurpose, id);
    }

    const nextName =
      typeof body.name === 'string' && body.name.trim().length >= 2
        ? body.name.trim().slice(0, 80)
        : current.name;
    const nextConn: PrinterConnectionType =
      body.connectionType === 'browser' ||
      body.connectionType === 'usb' ||
      body.connectionType === 'wifi' ||
      body.connectionType === 'bluetooth' ||
      body.connectionType === 'network'
        ? body.connectionType
        : current.connectionType;
    const nextPaperW =
      body.paperWidthMm != null ? Number(body.paperWidthMm) || current.paperWidthMm : current.paperWidthMm;
    const nextPaperH =
      body.paperHeightMm !== undefined
        ? body.paperHeightMm === null || body.paperHeightMm === ''
          ? null
          : Number(body.paperHeightMm)
        : current.paperHeightMm;
    const nextLabelMedia =
      body.labelMediaSize !== undefined
        ? normalizeMediaSize(body.labelMediaSize)
        : current.labelMediaSize;
    const nextDpi: 203 | 300 =
      body.dpi !== undefined ? (Number(body.dpi) === 300 ? 300 : 203) : current.dpi;
    const nextMargins =
      body.marginsMm !== undefined ? Math.max(0, Math.min(20, Number(body.marginsMm) || 0)) : current.marginsMm;
    const nextOrientation: PrintOrientation =
      body.orientation === 'landscape' || body.orientation === 'portrait'
        ? body.orientation
        : current.orientation;
    const nextCopies =
      body.defaultCopies !== undefined
        ? Math.max(1, Math.min(10, Math.round(Number(body.defaultCopies) || 1)))
        : current.defaultCopies;
    const nextAutoPrint = body.autoPrint !== undefined ? Boolean(body.autoPrint) : current.autoPrint;
    const nextQuickNext =
      body.quickNextSale !== undefined ? Boolean(body.quickNextSale) : current.quickNextSale;
    const nextHost =
      body.networkHost !== undefined
        ? String(body.networkHost || '').trim().slice(0, 120) || null
        : current.networkHost;
    const nextPort =
      body.networkPort !== undefined
        ? body.networkPort
          ? Number(body.networkPort)
          : null
        : current.networkPort;
    const nextNotes =
      body.notes !== undefined
        ? String(body.notes || '').trim().slice(0, 240) || null
        : current.notes;

    const safeConn = nextConn === 'browser' ? 'usb' : nextConn === 'wifi' ? 'network' : nextConn;
    const baseUpdate = {
      name: nextName,
      connection_type: safeConn,
      paper_width_mm: nextPaperW,
      is_default: nextDefault,
      is_active: nextActive,
      printer_role: nextPurpose,
      dpi: nextDpi,
      label_media_size: nextLabelMedia,
      network_host: nextHost,
      network_port: nextPort,
      updated_at: new Date().toISOString(),
    };

    const fullUpdate = {
      ...baseUpdate,
      paper_height_mm: nextPaperH,
      margins_mm: nextMargins,
      orientation: nextOrientation,
      default_copies: nextCopies,
      auto_print: nextAutoPrint,
      quick_next_sale: nextQuickNext,
      notes: nextNotes,
    };

    const upd1 = await admin
      .from('printers')
      .update(fullUpdate)
      .eq('id', id)
      .eq('business_id', ctx.businessId)
      .select('*')
      .single();

    if (upd1.error) {
      const upd2 = await admin
        .from('printers')
        .update(baseUpdate)
        .eq('id', id)
        .eq('business_id', ctx.businessId)
        .select('*')
        .single();
      if (upd2.error) {
        await admin
          .from('printers')
          .update({
            name: nextName,
            paper_width_mm: nextPaperW,
            is_default: nextDefault,
            is_active: nextActive,
          })
          .eq('id', id)
          .eq('business_id', ctx.businessId);
      }
    }

    extras[id] = {
      purpose: nextPurpose,
      connectionType: nextConn,
      paperWidthMm: nextPaperW,
      paperHeightMm: nextPaperH,
      labelMediaSize: nextLabelMedia,
      dpi: nextDpi,
      marginsMm: nextMargins,
      orientation: nextOrientation,
      defaultCopies: nextCopies,
      autoPrint: nextAutoPrint,
      quickNextSale: nextQuickNext,
      networkHost: nextHost,
      networkPort: nextPort,
      notes: nextNotes,
    };
    await this._writeSettingsPayload(ctx.businessId, { printer_extras: extras });

    return { bootstrap: await this.getBootstrap(ctx) };
  }

  async deletePrinter(ctx: SellContext, printerId: string) {
    assertCanManage(ctx);
    const id = assertPrinterUuid(printerId, 'printerId');
    const admin = this.supabase.getAdminClient();

    const { error } = await admin
      .from('printers')
      .delete()
      .eq('id', id)
      .eq('business_id', ctx.businessId);

    if (error) {
      // Soft-deactivate if referenced by historical print_jobs/label_batches
      await admin
        .from('printers')
        .update({ is_active: false, is_default: false })
        .eq('id', id)
        .eq('business_id', ctx.businessId);
    }

    const payload = await this._readSettingsPayload(ctx.businessId);
    if (payload.printer_extras && payload.printer_extras[id]) {
      const extras = { ...payload.printer_extras };
      delete extras[id];
      await this._writeSettingsPayload(ctx.businessId, { printer_extras: extras });
    }

    return { deleted: true, bootstrap: await this.getBootstrap(ctx) };
  }

  private async _clearDefaultForRole(
    businessId: string,
    role: PrinterPurpose,
    excludeId?: string
  ) {
    const admin = this.supabase.getAdminClient();
    const { data: rows } = await admin
      .from('printers')
      .select('id, printer_role, is_default')
      .eq('business_id', businessId)
      .eq('is_default', true);

    const payload = await this._readSettingsPayload(businessId);
    const extras = payload.printer_extras || {};

    for (const r of rows || []) {
      if (excludeId && r.id === excludeId) continue;
      const rRole = r.printer_role || extras[r.id]?.purpose || 'receipt';
      const overlaps =
        role === 'both' || rRole === 'both' || rRole === role;
      if (overlaps) {
        await admin
          .from('printers')
          .update({ is_default: false })
          .eq('id', r.id)
          .eq('business_id', businessId);
      }
    }
  }

  async updateReceiptSettings(ctx: SellContext, dto: UpdateReceiptSettingsDto) {
    assertCanManage(ctx);
    const admin = this.supabase.getAdminClient();

    // Always persist full receipt settings into business_settings.settings_payload
    const existingPayload = await this._readSettingsPayload(ctx.businessId);
    const existingRc =
      existingPayload.receipt_settings && typeof existingPayload.receipt_settings === 'object'
        ? existingPayload.receipt_settings
        : {};
    const autoPrintExplicit =
      dto.autoPrintExplicit === true || existingRc.autoPrintExplicit === true;
    await this._writeSettingsPayload(ctx.businessId, {
      receipt_settings: {
        ...dto,
        ...(autoPrintExplicit ? { autoPrintExplicit: true } : {}),
      },
    });

    // Also sync to public.receipt_templates when table/columns exist
    const { data: existing } = await admin
      .from('receipt_templates')
      .select('id')
      .eq('business_id', ctx.businessId)
      .limit(1)
      .maybeSingle();

    const rtData: Record<string, any> = {
      header_text: dto.topLine || null,
      footer_text: dto.footerText,
      show_logo: dto.showLogo,
      logo_url: dto.logoImage,
      show_customer: dto.showCustomer,
      show_powered_by: dto.showPoweredBy,
      return_window_days: dto.returnWindowDays,
      language: dto.language,
      updated_at: new Date().toISOString(),
    };

    if (existing?.id) {
      await admin
        .from('receipt_templates')
        .update(rtData)
        .eq('id', existing.id)
        .eq('business_id', ctx.businessId);
    } else {
      await admin.from('receipt_templates').insert({
        business_id: ctx.businessId,
        name: 'Default Receipt',
        ...rtData,
      });
    }

    return { bootstrap: await this.getBootstrap(ctx) };
  }

  async listLabelTemplates(ctx: SellContext) {
    const boot = await this.getBootstrap(ctx);
    return {
      templates: boot.labelTemplates,
      defaultTemplate: boot.defaultLabelTemplate,
    };
  }

  async saveLabelTemplate(
    ctx: SellContext,
    dto: SaveLabelTemplateDto,
    templateId?: string
  ) {
    assertCanManage(ctx);
    const admin = this.supabase.getAdminClient();

    if (dto.isDefault) {
      await admin
        .from('label_templates')
        .update({ is_default: false })
        .eq('business_id', ctx.businessId)
        .eq('is_default', true);
    }

    const layoutConfig = {
      mediaSize: dto.mediaSize,
      labelWidthMm: dto.labelWidthMm,
      labelHeightMm: dto.labelHeightMm,
      marginsMm: dto.marginsMm,
      showColor: dto.showColor,
      showBarcodeText: dto.showBarcodeText,
      designHeader: dto.designHeader || 'product',
      designBrand: dto.designBrand || '',
      designWeight: dto.designWeight || 'bold',
    };

    const baseRow = {
      business_id: ctx.businessId,
      name: dto.name,
      media_size: dto.mediaSize,
      dpi: dto.dpi,
      barcode_format: dto.barcodeFormat,
      show_shop_name: dto.showShopName,
      show_sku: dto.showSku,
      show_size: dto.showSize,
      show_price: dto.showPrice,
      show_sale_price: dto.showSalePrice,
      layout_config: layoutConfig,
      is_default: dto.isDefault,
    };

    if (templateId) {
      const id = assertPrinterUuid(templateId, 'templateId');
      const { error } = await admin
        .from('label_templates')
        .update({
          ...baseRow,
          show_color: dto.showColor,
          show_barcode_text: dto.showBarcodeText,
          label_width_mm: dto.labelWidthMm,
          label_height_mm: dto.labelHeightMm,
          margins_mm: dto.marginsMm,
        })
        .eq('id', id)
        .eq('business_id', ctx.businessId);

      if (error) {
        const retry = await admin
          .from('label_templates')
          .update(baseRow)
          .eq('id', id)
          .eq('business_id', ctx.businessId);
        if (retry.error) {
          throw new InternalServerErrorException({
            code: 'TEMPLATE_UPDATE_FAILED',
            message: 'Could not update label template.',
          });
        }
      }
    } else {
      const ins1 = await admin
        .from('label_templates')
        .insert({
          ...baseRow,
          show_color: dto.showColor,
          show_barcode_text: dto.showBarcodeText,
          label_width_mm: dto.labelWidthMm,
          label_height_mm: dto.labelHeightMm,
          margins_mm: dto.marginsMm,
        })
        .select('id')
        .single();

      if (ins1.error) {
        const ins2 = await admin.from('label_templates').insert(baseRow).select('id').single();
        if (ins2.error) {
          throw new InternalServerErrorException({
            code: 'TEMPLATE_CREATE_FAILED',
            message: 'Could not save label template.',
          });
        }
      }
    }

    return { bootstrap: await this.getBootstrap(ctx) };
  }

  async deleteLabelTemplate(ctx: SellContext, templateId: string) {
    assertCanManage(ctx);
    const id = assertPrinterUuid(templateId, 'templateId');
    const admin = this.supabase.getAdminClient();

    await admin
      .from('label_templates')
      .delete()
      .eq('id', id)
      .eq('business_id', ctx.businessId);

    return { deleted: true, bootstrap: await this.getBootstrap(ctx) };
  }

  async logPrintJob(ctx: SellContext, dto: LogPrintJobDto) {
    const admin = this.supabase.getAdminClient();
    const now = new Date().toISOString();

    const jobRecord: PrintJobRecord = {
      id: crypto.randomUUID(),
      printerId: dto.printerId,
      documentType: dto.documentType,
      referenceLabel: dto.referenceLabel,
      mediaSize: dto.mediaSize,
      copies: dto.copies,
      status: dto.status,
      saleId: dto.saleId,
      createdAt: now,
    };

    // Attempt insert into public.print_jobs; if schema differs, fall back cleanly to settings_payload log
    const ins = await admin
      .from('print_jobs')
      .insert({
        business_id: ctx.businessId,
        branch_id: ctx.branchId,
        printer_id: dto.printerId,
        label_batch_id: dto.labelBatchId,
        document_type: dto.documentType,
        media_size: dto.mediaSize,
        copies: dto.copies,
        status: 'printed',
        metadata: {
          documentType: dto.documentType,
          referenceLabel: dto.referenceLabel,
          mediaSize: dto.mediaSize,
          copies: dto.copies,
          saleId: dto.saleId,
          browserStatus: dto.status,
          requestedBy: ctx.staffName,
        },
      })
      .select('id')
      .maybeSingle();

    if (ins.data?.id) {
      jobRecord.id = ins.data.id;
    } else {
      const payload = await this._readSettingsPayload(ctx.businessId);
      const prev: PrintJobRecord[] = Array.isArray(payload.recent_print_jobs)
        ? payload.recent_print_jobs
        : [];
      const next = [jobRecord, ...prev].slice(0, 25);
      await this._writeSettingsPayload(ctx.businessId, { recent_print_jobs: next });
    }

    return { job: jobRecord };
  }
}

Injectable()(PrintersService);
Inject(SupabaseProvider)(PrintersService, undefined, 0);
