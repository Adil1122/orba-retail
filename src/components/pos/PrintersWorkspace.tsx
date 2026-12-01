'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Info,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Save,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  printersApi,
  type LabelMediaSize,
  type PrinterConnectionType,
  type PrinterProfile,
  type PrinterPurpose,
  type PrintOrientation,
  type PrintersBootstrapResponse,
  type ReceiptSettingsProfile,
} from '@/lib/printersApi';
import { printBillInvoiceDirect } from '@/lib/sellReceiptPrint';
import { printLabelsDirect } from '@/lib/labelPrint';
import Receipt80 from '@/components/pos/Receipt80';
import type { CompletedSaleRecord } from '@/lib/sellApi';

export interface PrintersWorkspaceProps {
  size?: 'wide' | 'medium' | 'phone';
  onToast?: (msg: string) => void;
  onNavigate?: (page: string, opts?: Record<string, any>) => void;
}

const EMPTY_PRINTER_FORM = {
  id: '',
  name: '',
  purpose: 'receipt' as PrinterPurpose,
  connectionType: 'usb' as PrinterConnectionType,
  paperWidthMm: 80,
  paperHeightMm: '',
  labelMediaSize: '38x25' as LabelMediaSize,
  dpi: 203 as 203 | 300,
  marginsMm: 3,
  orientation: 'portrait' as PrintOrientation,
  defaultCopies: 1,
  autoPrint: false,
  quickNextSale: true,
  networkHost: '',
  networkPort: '',
  notes: '',
  isDefault: true,
  isActive: true,
};

export default function PrintersWorkspace({ size, onToast, onNavigate }: PrintersWorkspaceProps) {
  const isPhone = size === 'phone';
  const [tab, setTab] = useState<'printers' | 'receipt' | 'activity'>('printers');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [boot, setBoot] = useState<PrintersBootstrapResponse | null>(null);

  // Add/Edit Printer Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_PRINTER_FORM });
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<PrinterProfile | null>(null);

  // Receipt settings draft
  const [rcDraft, setRcDraft] = useState<ReceiptSettingsProfile>({
    paperWidthMm: 80,
    copies: 1,
    autoPrint: false,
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
  });

  const [localToast, setLocalToast] = useState<string | null>(null);
  const notify = useCallback(
    (msg: string) => {
      if (onToast) onToast(msg);
      else setLocalToast(msg);
    },
    [onToast]
  );

  useEffect(() => {
    if (!localToast) return;
    const t = setTimeout(() => setLocalToast(null), 3400);
    return () => clearTimeout(t);
  }, [localToast]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await printersApi.getBootstrap(true);
    setLoading(false);
    if (!res.ok || !res.data) {
      setError(res.error?.message || 'Could not load printer configuration.');
      return;
    }
    setBoot(res.data);
    setRcDraft(res.data.receiptSettings);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openAddPrinter = (presetPurpose: PrinterPurpose = 'receipt') => {
    setForm({
      ...EMPTY_PRINTER_FORM,
      purpose: presetPurpose,
      paperWidthMm: presetPurpose === 'label' ? 38 : 80,
      marginsMm: presetPurpose === 'label' ? 1 : 3,
      isDefault:
        presetPurpose === 'receipt'
          ? !boot?.defaultReceiptPrinter
          : presetPurpose === 'label'
            ? !boot?.defaultLabelPrinter
            : false,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditPrinter = (p: PrinterProfile) => {
    setForm({
      id: p.id,
      name: p.name,
      purpose: p.purpose,
      connectionType: p.connectionType,
      paperWidthMm: p.paperWidthMm,
      paperHeightMm: p.paperHeightMm != null ? String(p.paperHeightMm) : '',
      labelMediaSize: p.labelMediaSize,
      dpi: p.dpi,
      marginsMm: p.marginsMm,
      orientation: p.orientation,
      defaultCopies: p.defaultCopies,
      autoPrint: p.autoPrint,
      quickNextSale: p.quickNextSale,
      networkHost: p.networkHost || '',
      networkPort: p.networkPort != null ? String(p.networkPort) : '',
      notes: p.notes || '',
      isDefault: p.isDefault,
      isActive: p.isActive,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSavePrinter = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (form.name.trim().length < 2) {
      setFormError('Enter a printer profile name (at least 2 characters).');
      return;
    }
    setBusy(true);
    const payload: Partial<PrinterProfile> & { name: string } = {
      name: form.name.trim(),
      purpose: form.purpose,
      connectionType: form.connectionType,
      paperWidthMm: Number(form.paperWidthMm) || 80,
      paperHeightMm: form.paperHeightMm ? Number(form.paperHeightMm) : null,
      labelMediaSize: form.labelMediaSize,
      dpi: form.dpi,
      marginsMm: Number(form.marginsMm) || 0,
      orientation: form.orientation,
      defaultCopies: Math.max(1, Number(form.defaultCopies) || 1),
      autoPrint: form.autoPrint,
      quickNextSale: form.quickNextSale,
      networkHost: form.networkHost.trim() || null,
      networkPort: form.networkPort ? Number(form.networkPort) : null,
      notes: form.notes.trim() || null,
      isDefault: form.isDefault,
      isActive: form.isActive,
    };

    const res = form.id
      ? await printersApi.updatePrinter(form.id, payload)
      : await printersApi.createPrinter(payload);
    setBusy(false);

    if (!res.ok || !res.data?.bootstrap) {
      setFormError(res.error?.message || 'Could not save printer.');
      return;
    }
    setBoot(res.data.bootstrap);
    setRcDraft(res.data.bootstrap.receiptSettings);
    setModalOpen(false);
    notify(form.id ? `Updated "${payload.name}".` : `Saved printer "${payload.name}".`);
  };

  const handleQuickPatchPrinter = async (
    printer: PrinterProfile,
    patch: Partial<PrinterProfile>,
    successMsg: string
  ) => {
    setBusy(true);
    const res = await printersApi.updatePrinter(printer.id, patch);
    setBusy(false);
    if (!res.ok || !res.data?.bootstrap) {
      notify(res.error?.message || 'Could not update printer.');
      return;
    }
    setBoot(res.data.bootstrap);
    setRcDraft(res.data.bootstrap.receiptSettings);
    notify(successMsg);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    const res = await printersApi.deletePrinter(deleteTarget.id);
    setBusy(false);
    const deletedName = deleteTarget.name;
    setDeleteTarget(null);
    if (!res.ok || !res.data?.bootstrap) {
      notify(res.error?.message || 'Could not remove printer.');
      return;
    }
    setBoot(res.data.bootstrap);
    notify(`Removed "${deletedName}".`);
  };

  const handleSaveReceiptSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await printersApi.updateReceiptSettings(rcDraft);
    setBusy(false);
    if (!res.ok || !res.data?.bootstrap) {
      notify(res.error?.message || 'Could not save receipt settings.');
      return;
    }
    setBoot(res.data.bootstrap);
    setRcDraft(res.data.bootstrap.receiptSettings);
    notify('Receipt settings saved and synced across Sell & Bill Book.');
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'image/png') {
      notify('Please choose a PNG image for thermal receipt logos.');
      return;
    }
    if (file.size > 180 * 1024) {
      notify('Logo file must be under 180 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRcDraft((prev) => ({ ...prev, logoImage: reader.result as string, showLogo: true }));
      }
    };
    reader.readAsDataURL(file);
  };

  const sampleTestSale: CompletedSaleRecord = useMemo(
    () => ({
      id: 'test-receipt',
      billNo: 1000,
      billNumber: 1000,
      receiptNumber: 'TEST-1000',
      receiptId: null,
      status: 'completed',
      shop: {
        name: boot?.shop?.name || 'ZYRO Shop',
        branch: boot?.shop?.branchName || 'Main branch',
        address: boot?.shop?.address || '',
        city: boot?.shop?.city || '',
        phone: boot?.shop?.phone || '',
        currency: boot?.shop?.currency || 'PKR',
      },
      staff: 'Test Print',
      customer: {
        id: 'test',
        name: 'Walk-in Sample',
        fullName: 'Walk-in Sample',
        phone: '',
        khata: 0,
        khataBalance: 0,
        last: '',
      },
      lines: [
        {
          id: '1',
          productId: null,
          variantId: null,
          name: 'Test Alignment Item',
          variant: 'Black · EU 42',
          sku: 'TEST-001',
          price: 4500,
          originalPrice: 4500,
          qty: 1,
          disc: 0,
          total: 4500,
          note: '',
        },
      ],
      parts: [{ id: 'p1', methodCode: 'cash', method: 'Cash', amount: 4500, tenderedAmount: 5000, ref: '' }],
      method: 'Cash',
      count: 1,
      subtotal: 4500,
      discount: 0,
      goods: 4500,
      fee: 0,
      tax: 0,
      total: 4500,
      paidAmount: 4500,
      dueAmount: 0,
      received: 5000,
      change: 500,
      notes: 'Printer test — not a live sale',
      soldAt: new Date().toISOString(),
      dateLabel: new Date().toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' }),
      time: new Date().toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit', hour12: true }),
    }),
    [boot]
  );

  const handleTestPrint = (printer?: PrinterProfile | null, kindOverride?: 'receipt' | 'label') => {
    const kind =
      kindOverride || (printer?.purpose === 'label' ? 'label' : 'receipt');

    try {
      if (kind === 'label') {
        const media = printer?.labelMediaSize || boot?.defaultLabelTemplate?.mediaSize || '38x25';
        const dpi = printer?.dpi || boot?.defaultLabelTemplate?.dpi || 203;
        const msg = printLabelsDirect(
          [
            {
              shopName: boot?.shop?.name || 'ZYRO Shop',
              productName: 'TEST LABEL — NOT STOCK',
              sku: 'TEST-LBL-01',
              barcode: '890000000001',
              colorName: 'Alignment',
              sizeName: media,
              price: 1000,
              quantity: 1,
            },
          ],
          { ...(boot?.defaultLabelTemplate || {}), mediaSize: media, dpi },
          'ZYRO Test Label'
        );
        notify(msg);
        void printersApi.logPrintJob({
          printerId: printer?.id || boot?.defaultLabelPrinter?.id || null,
          documentType: 'test_label',
          referenceLabel: `Test Label (${media})`,
          mediaSize: media,
          copies: 1,
          status: 'dialog_opened',
        });
      } else {
        const paper =
          printer?.paperWidthMm === 58
            ? 58
            : printer?.paperWidthMm === 210
              ? 210
              : rcDraft.paperWidthMm;
        const msg = printBillInvoiceDirect(sampleTestSale, paper, false);
        notify(msg);
        void printersApi.logPrintJob({
          printerId: printer?.id || boot?.defaultReceiptPrinter?.id || null,
          documentType: 'test_receipt',
          referenceLabel: `Test Receipt (${paper === 210 ? 'A4' : `${paper}mm`})`,
          mediaSize: paper === 210 ? 'A4' : `${paper}mm`,
          copies: 1,
          status: 'dialog_opened',
        });
      }
    } catch (err: any) {
      notify(err?.message || 'Could not open test print dialog.');
    }
  };

  return (
    <div
      style={{
        height: '100%',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: '#F1E4D1',
        color: '#162660',
        fontFamily: "Outfit, 'Segoe UI', Roboto, system-ui, sans-serif",
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          flex: 'none',
          padding: isPhone ? '14px' : '18px 24px 14px',
          background: '#F8F2E9',
          borderBottom: '1px solid #E9E1D5',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: isPhone ? '20px' : '24px', fontWeight: 700 }}>
              Printers &amp; Print Settings
            </h1>
            <p style={{ margin: '2px 0 0', fontSize: '13.5px', color: '#5B6585' }}>
              Configure default receipt and barcode label printers persisted to your shop database and shared across Sell, Bill Book, and Labels.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              style={{
                height: '38px',
                padding: '0 12px',
                borderRadius: '10px',
                border: '1px solid #D9CFC0',
                background: '#FFFFFF',
                color: '#162660',
                fontSize: '13px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={14} /> Refresh
            </button>
            {boot?.canManage !== false ? (
              <button
                type="button"
                onClick={() => openAddPrinter('receipt')}
                style={{
                  height: '38px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: 0,
                  background: '#162660',
                  color: '#FFFFFF',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                }}
              >
                <Plus size={15} /> Add Printer Profile
              </button>
            ) : null}
          </div>
        </div>

        {/* Honest Browser Printing Guidance Banner */}
        <div
          style={{
            padding: '10px 14px',
            borderRadius: '12px',
            background: '#EEF5FE',
            border: '1px solid #C6DDF9',
            color: '#1D336B',
            fontSize: '13px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '9px',
            lineHeight: 1.45,
          }}
        >
          <Info size={16} style={{ flex: 'none', marginTop: '2px' }} />
          <span>
            <b>Browser-based printing:</b> Web browsers cannot silently detect or control local OS printer queues. Your saved profiles here store exact paper widths (58mm, 80mm, A4), sticker sizes, margins, and defaults so Sell, Bill Book, and Labels format every print dialog cleanly for your chosen hardware printer.
          </span>
        </div>

        {/* Sub-tabs */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {(
            [
              ['printers', `Saved Printers (${boot?.printers.length || 0})`, Printer],
              ['receipt', 'Receipt & Invoice Settings', Receipt],
              ['activity', `Recent Print Activity (${boot?.recentJobs.length || 0})`, Tag],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                style={{
                  height: '38px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: active ? '2px solid #162660' : '1px solid #D9CFC0',
                  background: active ? '#162660' : '#FFFFFF',
                  color: active ? '#FFFFFF' : '#162660',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  cursor: 'pointer',
                }}
              >
                <Icon size={15} />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: isPhone ? '14px' : '20px 24px' }}>
        <div style={{ maxWidth: '1080px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {error ? (
            <div
              role="alert"
              style={{
                padding: '12px 16px',
                borderRadius: '12px',
                background: '#FDF0EF',
                border: '1px solid #F4B9B4',
                color: '#B42318',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertCircle size={17} /> {error}
            </div>
          ) : null}

          {loading ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#5B6585' }}>
              Loading printer configurations…
            </div>
          ) : null}

          {/* TAB 1: SAVED PRINTERS */}
          {!loading && tab === 'printers' ? (
            <>
              {/* Active Defaults Overview */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isPhone ? '1fr' : '1fr 1fr',
                  gap: '12px',
                }}
              >
                <div
                  style={{
                    background: '#FFFFFF',
                    borderRadius: '16px',
                    border: '1px solid #E9E1D5',
                    padding: '16px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#5B6585', textTransform: 'uppercase' }}>
                      Default Receipt / Invoice Printer
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 700, marginTop: '3px' }}>
                      {boot?.defaultReceiptPrinter?.name || 'Browser Default (80mm Thermal)'}
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#5B6585', marginTop: '2px' }}>
                      {rcDraft.paperWidthMm === 210 ? 'A4 Invoice' : `${rcDraft.paperWidthMm}mm Thermal`} ·{' '}
                      {rcDraft.copies} {rcDraft.copies === 1 ? 'copy' : 'copies'} ·{' '}
                      {rcDraft.autoPrint ? 'Auto-print ON' : 'Manual print'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTestPrint(boot?.defaultReceiptPrinter, 'receipt')}
                    style={{
                      height: '36px',
                      padding: '0 12px',
                      borderRadius: '9px',
                      border: '1px solid #162660',
                      background: '#EEF5FE',
                      color: '#162660',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                    }}
                  >
                    Test Receipt
                  </button>
                </div>

                <div
                  style={{
                    background: '#FFFFFF',
                    borderRadius: '16px',
                    border: '1px solid #E9E1D5',
                    padding: '16px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#5B6585', textTransform: 'uppercase' }}>
                      Default Barcode Label Printer
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 700, marginTop: '3px' }}>
                      {boot?.defaultLabelPrinter?.name || 'Browser Default (38 × 25 mm)'}
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#5B6585', marginTop: '2px' }}>
                      Media: {boot?.defaultLabelPrinter?.labelMediaSize || boot?.defaultLabelTemplate?.mediaSize || '38x25'} ·{' '}
                      {boot?.defaultLabelPrinter?.dpi || 203} DPI
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => handleTestPrint(boot?.defaultLabelPrinter, 'label')}
                      style={{
                        height: '36px',
                        padding: '0 12px',
                        borderRadius: '9px',
                        border: '1px solid #162660',
                        background: '#EEF5FE',
                        color: '#162660',
                        fontSize: '12.5px',
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        cursor: 'pointer',
                      }}
                    >
                      Test Label
                    </button>
                    {onNavigate ? (
                      <button
                        type="button"
                        onClick={() => onNavigate('labels')}
                        style={{
                          height: '36px',
                          padding: '0 10px',
                          borderRadius: '9px',
                          border: '1px solid #D9CFC0',
                          background: '#FFFFFF',
                          color: '#162660',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Labels
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Saved Printer Cards */}
              {!boot || boot.printers.length === 0 ? (
                <div
                  style={{
                    padding: '36px 24px',
                    borderRadius: '18px',
                    background: '#FFFFFF',
                    border: '1px dashed #C8BCAA',
                    textAlign: 'center',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <Printer size={30} color="#5B6585" />
                  <div style={{ fontSize: '17px', fontWeight: 700 }}>
                    No printer profiles saved yet
                  </div>
                  <div style={{ fontSize: '13.5px', color: '#5B6585', maxWidth: '460px' }}>
                    Add your thermal receipt printer (58mm / 80mm), A4 office printer, or thermal barcode label printer (38×25mm / 50×30mm) so every staff member prints with consistent dimensions.
                  </div>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '4px' }}>
                    <button
                      type="button"
                      onClick={() => openAddPrinter('receipt')}
                      style={{
                        height: '42px',
                        padding: '0 16px',
                        borderRadius: '11px',
                        border: 0,
                        background: '#162660',
                        color: '#FFFFFF',
                        fontSize: '13.5px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      + Add Receipt Printer
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddPrinter('label')}
                      style={{
                        height: '42px',
                        padding: '0 16px',
                        borderRadius: '11px',
                        border: '1px solid #162660',
                        background: '#FFFFFF',
                        color: '#162660',
                        fontSize: '13.5px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      + Add Label Printer
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : '1fr 1fr', gap: '12px' }}>
                  {boot.printers.map((p) => (
                    <div
                      key={p.id}
                      style={{
                        background: '#FFFFFF',
                        borderRadius: '16px',
                        border: p.isDefault ? '2px solid #162660' : '1px solid #E9E1D5',
                        padding: '16px',
                        opacity: p.isActive ? 1 : 0.65,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '16px', fontWeight: 700 }}>{p.name}</span>
                            {p.isDefault ? (
                              <span
                                style={{
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  background: '#D0E6FD',
                                  color: '#162660',
                                }}
                              >
                                Default
                              </span>
                            ) : null}
                            <span
                              style={{
                                fontSize: '11px',
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: '999px',
                                background: p.isActive ? '#E8F6EE' : '#F3F4F6',
                                color: p.isActive ? '#14532D' : '#4B5563',
                              }}
                            >
                              {p.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                          <div style={{ fontSize: '12.5px', color: '#5B6585', marginTop: '3px' }}>
                            Purpose: <b style={{ color: '#162660', textTransform: 'capitalize' }}>{p.purpose}</b> · Connection:{' '}
                            <span style={{ textTransform: 'uppercase' }}>{p.connectionType}</span>
                            {p.networkHost ? ` (${p.networkHost}${p.networkPort ? `:${p.networkPort}` : ''})` : ''}
                          </div>
                        </div>
                      </div>

                      <div
                        style={{
                          padding: '9px 11px',
                          borderRadius: '10px',
                          background: '#FAF6F0',
                          border: '1px solid #E9E1D5',
                          fontSize: '12.5px',
                          color: '#454F70',
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '10px',
                        }}
                      >
                        {p.purpose !== 'label' ? (
                          <span>
                            Paper: <b>{p.paperWidthMm === 210 ? 'A4' : `${p.paperWidthMm}mm`}</b>
                          </span>
                        ) : null}
                        {p.purpose !== 'receipt' ? (
                          <span>
                            Label: <b>{p.labelMediaSize}</b> ({p.dpi} DPI)
                          </span>
                        ) : null}
                        <span>Margins: <b>{p.marginsMm}mm</b></span>
                        <span>Copies: <b>{p.defaultCopies}</b></span>
                        <span style={{ textTransform: 'capitalize' }}>{p.orientation}</span>
                      </div>

                      {p.notes ? (
                        <div style={{ fontSize: '12.5px', color: '#5B6585' }}>{p.notes}</div>
                      ) : null}

                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: 'auto' }}>
                        <button
                          type="button"
                          onClick={() => handleTestPrint(p)}
                          style={{
                            height: '34px',
                            padding: '0 11px',
                            borderRadius: '8px',
                            border: '1px solid #D9CFC0',
                            background: '#FAF6F0',
                            color: '#162660',
                            fontSize: '12.5px',
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            cursor: 'pointer',
                          }}
                        >
                          <Printer size={13} /> Test Print
                        </button>

                        {boot.canManage ? (
                          <>
                            {!p.isDefault && p.isActive ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleQuickPatchPrinter(
                                    p,
                                    { isDefault: true },
                                    `"${p.name}" set as default ${p.purpose} printer.`
                                  )
                                }
                                style={{
                                  height: '34px',
                                  padding: '0 11px',
                                  borderRadius: '8px',
                                  border: '1px solid #162660',
                                  background: '#EEF5FE',
                                  color: '#162660',
                                  fontSize: '12.5px',
                                  fontWeight: 700,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  cursor: 'pointer',
                                }}
                              >
                                <Star size={13} /> Set Default
                              </button>
                            ) : null}

                            <button
                              type="button"
                              onClick={() => openEditPrinter(p)}
                              style={{
                                height: '34px',
                                padding: '0 10px',
                                borderRadius: '8px',
                                border: '1px solid #D9CFC0',
                                background: '#FFFFFF',
                                color: '#162660',
                                fontSize: '12.5px',
                                fontWeight: 600,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                cursor: 'pointer',
                              }}
                            >
                              <Edit3 size={13} /> Edit
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleQuickPatchPrinter(
                                  p,
                                  { isActive: !p.isActive, isDefault: !p.isActive ? p.isDefault : false },
                                  p.isActive ? `"${p.name}" deactivated.` : `"${p.name}" activated.`
                                )
                              }
                              style={{
                                height: '34px',
                                padding: '0 10px',
                                borderRadius: '8px',
                                border: '1px solid #D9CFC0',
                                background: '#FFFFFF',
                                color: '#454F70',
                                fontSize: '12.5px',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              {p.isActive ? 'Disable' : 'Enable'}
                            </button>

                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
                              style={{
                                height: '34px',
                                width: '34px',
                                borderRadius: '8px',
                                border: 0,
                                background: '#FDF0EF',
                                color: '#B42318',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                              }}
                              aria-label={`Delete ${p.name}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}

          {/* TAB 2: RECEIPT & INVOICE SETTINGS */}
          {!loading && tab === 'receipt' ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isPhone ? '1fr' : '1.2fr 360px',
                gap: '18px',
                alignItems: 'start',
              }}
            >
              <form
                onSubmit={handleSaveReceiptSettings}
                style={{
                  background: '#FFFFFF',
                  borderRadius: '18px',
                  border: '1px solid #E9E1D5',
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                }}
              >
                <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>
                  Receipt Layout &amp; Checkout Print Behavior
                </h2>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '5px' }}>
                      Default Paper Size
                    </label>
                    <select
                      value={rcDraft.paperWidthMm}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setRcDraft((prev) => ({
                          ...prev,
                          paperWidthMm: v === 58 ? 58 : v === 210 ? 210 : 80,
                        }));
                      }}
                      style={{
                        width: '100%',
                        height: '40px',
                        padding: '0 10px',
                        borderRadius: '10px',
                        border: '1px solid #D9CFC0',
                        background: '#FFFFFF',
                        fontSize: '13.5px',
                        color: '#162660',
                      }}
                    >
                      <option value={80}>80mm Thermal</option>
                      <option value={58}>58mm Thermal</option>
                      <option value={210}>A4 Full Page</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '5px' }}>
                      Default Copies
                    </label>
                    <select
                      value={rcDraft.copies}
                      onChange={(e) => setRcDraft((prev) => ({ ...prev, copies: Number(e.target.value) || 1 }))}
                      style={{
                        width: '100%',
                        height: '40px',
                        padding: '0 10px',
                        borderRadius: '10px',
                        border: '1px solid #D9CFC0',
                        background: '#FFFFFF',
                        fontSize: '13.5px',
                        color: '#162660',
                      }}
                    >
                      {[1, 2, 3].map((c) => (
                        <option key={c} value={c}>
                          {c} {c === 1 ? 'Copy' : 'Copies'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '5px' }}>
                      Return Window (days)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={rcDraft.returnWindowDays}
                      onChange={(e) =>
                        setRcDraft((prev) => ({
                          ...prev,
                          returnWindowDays: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                        }))
                      }
                      style={{
                        width: '100%',
                        height: '40px',
                        padding: '0 10px',
                        borderRadius: '10px',
                        border: '1px solid #D9CFC0',
                        fontSize: '14px',
                        color: '#162660',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '5px' }}>
                    Top Notice / Header Note (optional)
                  </label>
                  <input
                    type="text"
                    value={rcDraft.topLine}
                    onChange={(e) => setRcDraft((prev) => ({ ...prev, topLine: e.target.value }))}
                    placeholder="e.g., EID SALE — NO EXCHANGE ON DISCOUNTED ITEMS"
                    style={{
                      width: '100%',
                      height: '40px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid #D9CFC0',
                      fontSize: '14px',
                      color: '#162660',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '5px' }}>
                    Footer Message
                  </label>
                  <input
                    type="text"
                    value={rcDraft.footerText}
                    onChange={(e) => setRcDraft((prev) => ({ ...prev, footerText: e.target.value }))}
                    placeholder="Shukriya! Please visit again."
                    style={{
                      width: '100%',
                      height: '40px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid #D9CFC0',
                      fontSize: '14px',
                      color: '#162660',
                    }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '13.5px' }}>
                  {(
                    [
                      ['Auto-print receipt after checkout', 'autoPrint'],
                      ['Quick next sale mode', 'quickNextSale'],
                      ['Show shop monogram / logo', 'showLogo'],
                      ['Show branch address & phone', 'showAddress'],
                      ['Show customer name', 'showCustomer'],
                      ['Show bill lookup barcode', 'showLookupBarcode'],
                      ['Show Powered-by footer', 'showPoweredBy'],
                    ] as const
                  ).map(([label, key]) => (
                    <label
                      key={key}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: '10px',
                        background: '#FAF6F0',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(rcDraft[key])}
                        onChange={(e) =>
                          setRcDraft((prev) => ({ ...prev, [key]: e.target.checked }))
                        }
                      />
                      <span>{label}</span>
                    </label>
                  ))}

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      padding: '6px 10px',
                      borderRadius: '10px',
                      background: '#FAF6F0',
                    }}
                  >
                    <span>Language</span>
                    <select
                      value={rcDraft.language}
                      onChange={(e) =>
                        setRcDraft((prev) => ({
                          ...prev,
                          language: e.target.value as 'en' | 'ur' | 'bilingual',
                        }))
                      }
                      style={{
                        height: '30px',
                        borderRadius: '8px',
                        border: '1px solid #D9CFC0',
                        background: '#FFFFFF',
                        fontSize: '12.5px',
                        padding: '0 6px',
                        color: '#162660',
                      }}
                    >
                      <option value="en">English</option>
                      <option value="bilingual">English + Urdu</option>
                    </select>
                  </div>
                </div>

                {/* Optional PNG Receipt Logo */}
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '12px',
                    background: '#FAF6F0',
                    border: '1px solid #E9E1D5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 700 }}>Custom Receipt Logo (PNG)</div>
                    <div style={{ fontSize: '12px', color: '#5B6585' }}>
                      {rcDraft.logoImage
                        ? 'Custom PNG logo attached'
                        : 'Uses shop initials monogram until a PNG is uploaded'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <label
                      style={{
                        height: '34px',
                        padding: '0 12px',
                        borderRadius: '8px',
                        border: '1px solid #D9CFC0',
                        background: '#FFFFFF',
                        color: '#162660',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        cursor: 'pointer',
                      }}
                    >
                      <Upload size={14} /> Upload PNG
                      <input type="file" accept="image/png" hidden onChange={handleLogoUpload} />
                    </label>
                    {rcDraft.logoImage ? (
                      <button
                        type="button"
                        onClick={() => setRcDraft((prev) => ({ ...prev, logoImage: null }))}
                        style={{
                          height: '34px',
                          padding: '0 10px',
                          borderRadius: '8px',
                          border: 0,
                          background: '#FDF0EF',
                          color: '#B42318',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', paddingTop: '4px' }}>
                  <button
                    type="submit"
                    disabled={busy || boot?.canManage === false}
                    style={{
                      height: '44px',
                      padding: '0 20px',
                      borderRadius: '12px',
                      border: 0,
                      background: '#162660',
                      color: '#FFFFFF',
                      fontSize: '14.5px',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '7px',
                      cursor: 'pointer',
                    }}
                  >
                    <Save size={15} /> {busy ? 'Saving…' : 'Save Receipt Settings'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTestPrint(boot?.defaultReceiptPrinter, 'receipt')}
                    style={{
                      height: '44px',
                      padding: '0 16px',
                      borderRadius: '12px',
                      border: '1px solid #D9CFC0',
                      background: '#FFFFFF',
                      color: '#162660',
                      fontSize: '14px',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '7px',
                      cursor: 'pointer',
                    }}
                  >
                    <Printer size={15} /> Print Test Receipt
                  </button>
                </div>
              </form>

              {/* Live Thermal Preview */}
              <div
                style={{
                  background: '#ECE4D8',
                  borderRadius: '18px',
                  border: '1px solid #E9E1D5',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#454F70' }}>
                  Live Receipt Preview ({rcDraft.paperWidthMm === 210 ? 'A4' : `${rcDraft.paperWidthMm}mm`})
                </div>
                <div style={{ transform: 'scale(0.92)', transformOrigin: 'top center' }}>
                  <Receipt80 sale={sampleTestSale} />
                </div>
              </div>
            </div>
          ) : null}

          {/* TAB 3: RECENT PRINT ACTIVITY */}
          {!loading && tab === 'activity' ? (
            <div
              style={{
                background: '#FFFFFF',
                borderRadius: '16px',
                border: '1px solid #E9E1D5',
                overflow: 'hidden',
              }}
            >
              <div style={{ padding: '14px 18px', borderBottom: '1px solid #E9E1D5', fontWeight: 700 }}>
                Recent Print Requests (Sell, Bill Book &amp; Labels)
              </div>
              {!boot || boot.recentJobs.length === 0 ? (
                <div style={{ padding: '28px', textAlign: 'center', color: '#5B6585', fontSize: '13.5px' }}>
                  No print jobs recorded yet. Print a receipt, invoice, or label batch to see activity here.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
                    <thead>
                      <tr style={{ background: '#F8F2E9', color: '#5B6585', textAlign: 'left' }}>
                        <th style={{ padding: '10px 16px' }}>Document</th>
                        <th style={{ padding: '10px 12px' }}>Type</th>
                        <th style={{ padding: '10px 12px' }}>Media</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right' }}>Copies</th>
                        <th style={{ padding: '10px 16px', textAlign: 'right' }}>Requested</th>
                      </tr>
                    </thead>
                    <tbody>
                      {boot.recentJobs.map((j) => (
                        <tr key={j.id} style={{ borderTop: '1px solid #F0EAE0' }}>
                          <td style={{ padding: '10px 16px', fontWeight: 600 }}>{j.referenceLabel}</td>
                          <td style={{ padding: '10px 12px', textTransform: 'capitalize', color: '#454F70' }}>
                            {j.documentType.replace(/_/g, ' ')}
                          </td>
                          <td style={{ padding: '10px 12px', color: '#5B6585' }}>{j.mediaSize}</td>
                          <td className="num" style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600 }}>
                            {j.copies}
                          </td>
                          <td style={{ padding: '10px 16px', textAlign: 'right', color: '#5B6585', fontSize: '12.5px' }}>
                            {new Date(j.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {/* Add / Edit Printer Modal */}
      {modalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="printer-modal-title"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 70,
            background: 'rgba(12, 20, 50, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <form
            onSubmit={handleSavePrinter}
            style={{
              width: '100%',
              maxWidth: '540px',
              maxHeight: '90dvh',
              overflowY: 'auto',
              background: '#FFFFFF',
              borderRadius: '20px',
              border: '1px solid #E9E1D5',
              boxShadow: '0 20px 50px rgba(12,20,50,0.28)',
              padding: '22px',
              display: 'flex',
              flexDirection: 'column',
              gap: '13px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 id="printer-modal-title" style={{ margin: 0, fontSize: '19px', fontWeight: 700 }}>
                {form.id ? 'Edit Printer Profile' : 'Add Printer Profile'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '999px',
                  border: 0,
                  background: '#F6F0E7',
                  color: '#162660',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {formError ? (
              <div
                role="alert"
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: '#FDF0EF',
                  border: '1px solid #F4B9B4',
                  color: '#B42318',
                  fontSize: '13px',
                  fontWeight: 600,
                }}
              >
                {formError}
              </div>
            ) : null}

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                Printer Name
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g., Counter Thermal 80mm or Xprinter XP-365B"
                style={{
                  width: '100%',
                  height: '40px',
                  padding: '0 11px',
                  borderRadius: '10px',
                  border: '1px solid #D9CFC0',
                  fontSize: '14px',
                  color: '#162660',
                }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                  Purpose
                </label>
                <select
                  value={form.purpose}
                  onChange={(e) => setForm((f) => ({ ...f, purpose: e.target.value as PrinterPurpose }))}
                  style={{
                    width: '100%',
                    height: '40px',
                    padding: '0 10px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    background: '#FFFFFF',
                    fontSize: '13.5px',
                    color: '#162660',
                  }}
                >
                  <option value="receipt">Receipt / Invoice Printer</option>
                  <option value="label">Barcode Label Printer</option>
                  <option value="both">Both Receipts &amp; Labels</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                  Connection Type
                </label>
                <select
                  value={form.connectionType}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, connectionType: e.target.value as PrinterConnectionType }))
                  }
                  style={{
                    width: '100%',
                    height: '40px',
                    padding: '0 10px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    background: '#FFFFFF',
                    fontSize: '13.5px',
                    color: '#162660',
                  }}
                >
                  <option value="usb">USB</option>
                  <option value="wifi">Wi-Fi / LAN</option>
                  <option value="bluetooth">Bluetooth</option>
                  <option value="browser">Browser / System Dialog</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                  Receipt Paper
                </label>
                <select
                  value={form.paperWidthMm}
                  onChange={(e) => setForm((f) => ({ ...f, paperWidthMm: Number(e.target.value) }))}
                  style={{
                    width: '100%',
                    height: '40px',
                    padding: '0 8px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    background: '#FFFFFF',
                    fontSize: '13px',
                    color: '#162660',
                  }}
                >
                  <option value={80}>80mm Thermal</option>
                  <option value={58}>58mm Thermal</option>
                  <option value={210}>A4 Sheet</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                  Label Size
                </label>
                <select
                  value={form.labelMediaSize}
                  onChange={(e) => setForm((f) => ({ ...f, labelMediaSize: e.target.value as LabelMediaSize }))}
                  style={{
                    width: '100%',
                    height: '40px',
                    padding: '0 8px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    background: '#FFFFFF',
                    fontSize: '13px',
                    color: '#162660',
                  }}
                >
                  <option value="38x25">38 × 25 mm</option>
                  <option value="38.1x25.4">38.1 × 25.4 mm</option>
                  <option value="50x25">50 × 25 mm</option>
                  <option value="50x30">50 × 30 mm</option>
                  <option value="A4">A4 Sheet</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                  DPI
                </label>
                <select
                  value={form.dpi}
                  onChange={(e) => setForm((f) => ({ ...f, dpi: Number(e.target.value) === 300 ? 300 : 203 }))}
                  style={{
                    width: '100%',
                    height: '40px',
                    padding: '0 8px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    background: '#FFFFFF',
                    fontSize: '13px',
                    color: '#162660',
                  }}
                >
                  <option value={203}>203 DPI</option>
                  <option value={300}>300 DPI</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                  Margins (mm)
                </label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  step="0.5"
                  value={form.marginsMm}
                  onChange={(e) => setForm((f) => ({ ...f, marginsMm: Number(e.target.value) || 0 }))}
                  style={{
                    width: '100%',
                    height: '40px',
                    padding: '0 10px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    fontSize: '13.5px',
                    color: '#162660',
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                  Copies
                </label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={form.defaultCopies}
                  onChange={(e) => setForm((f) => ({ ...f, defaultCopies: Number(e.target.value) || 1 }))}
                  style={{
                    width: '100%',
                    height: '40px',
                    padding: '0 10px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    fontSize: '13.5px',
                    color: '#162660',
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                  Orientation
                </label>
                <select
                  value={form.orientation}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, orientation: e.target.value as PrintOrientation }))
                  }
                  style={{
                    width: '100%',
                    height: '40px',
                    padding: '0 8px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    background: '#FFFFFF',
                    fontSize: '13px',
                    color: '#162660',
                  }}
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
            </div>

            {form.connectionType === 'wifi' || form.connectionType === 'network' ? (
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                    LAN / Wi-Fi IP (reference)
                  </label>
                  <input
                    type="text"
                    value={form.networkHost}
                    onChange={(e) => setForm((f) => ({ ...f, networkHost: e.target.value }))}
                    placeholder="192.168.1.120"
                    style={{
                      width: '100%',
                      height: '40px',
                      padding: '0 10px',
                      borderRadius: '10px',
                      border: '1px solid #D9CFC0',
                      fontSize: '13.5px',
                      color: '#162660',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                    Port
                  </label>
                  <input
                    type="number"
                    value={form.networkPort}
                    onChange={(e) => setForm((f) => ({ ...f, networkPort: e.target.value }))}
                    placeholder="9100"
                    style={{
                      width: '100%',
                      height: '40px',
                      padding: '0 10px',
                      borderRadius: '10px',
                      border: '1px solid #D9CFC0',
                      fontSize: '13.5px',
                      color: '#162660',
                    }}
                  />
                </div>
              </div>
            ) : null}

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                Notes (optional)
              </label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="e.g., Counter 1 right-side USB port"
                style={{
                  width: '100%',
                  height: '40px',
                  padding: '0 11px',
                  borderRadius: '10px',
                  border: '1px solid #D9CFC0',
                  fontSize: '13.5px',
                  color: '#162660',
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '13.5px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '7px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
                />
                <span>Set as default for this purpose</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '7px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                />
                <span>Active</span>
              </label>
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                style={{
                  flex: 1,
                  height: '44px',
                  borderRadius: '12px',
                  border: '1px solid #D9CFC0',
                  background: '#FFFFFF',
                  color: '#162660',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                style={{
                  flex: 1.4,
                  height: '44px',
                  borderRadius: '12px',
                  border: 0,
                  background: '#162660',
                  color: '#FFFFFF',
                  fontSize: '14.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {busy ? 'Saving…' : form.id ? 'Update Printer' : 'Save Printer'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Delete Confirmation Modal */}
      {deleteTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 75,
            background: 'rgba(12, 20, 50, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '400px',
              background: '#FFFFFF',
              borderRadius: '18px',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>Remove Printer Profile?</h3>
            <p style={{ margin: 0, fontSize: '14px', color: '#454F70', lineHeight: 1.5 }}>
              Are you sure you want to remove <b>{deleteTarget.name}</b>? Existing sales and print history remain safe.
            </p>
            <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                style={{
                  flex: 1,
                  height: '42px',
                  borderRadius: '10px',
                  border: '1px solid #D9CFC0',
                  background: '#FFFFFF',
                  color: '#162660',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDelete()}
                style={{
                  flex: 1,
                  height: '42px',
                  borderRadius: '10px',
                  border: 0,
                  background: '#B42318',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {localToast ? (
        <div
          role="status"
          style={{
            position: 'fixed',
            left: '16px',
            right: '16px',
            bottom: '20px',
            zIndex: 80,
            display: 'flex',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '8px 16px',
              borderRadius: '12px',
              background: '#162660',
              color: '#FFFFFF',
              fontSize: '13.5px',
              fontWeight: 600,
              boxShadow: '0 12px 28px rgba(12,20,50,0.28)',
            }}
          >
            <CheckCircle2 size={15} /> {localToast}
          </span>
        </div>
      ) : null}
    </div>
  );
}
