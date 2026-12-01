'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  ScanBarcode,
} from 'lucide-react';
import {
  printersApi,
  type LabelMediaSize,
  type PrinterConnectionType,
  type PrinterProfile,
  type PrintJobEntry,
  type PrintersBootstrapResponse,
  type ReceiptSettingsProfile,
} from '@/lib/printersApi';
import { stockApi } from '@/lib/stockApi';
import {
  buildLabelDiagnosticDocument,
  buildReceiptDiagnosticDocument,
  downloadDiagnosticDocument,
  printDiagnosticDocument,
} from '@/lib/printerDiagnosticEngine';
import type { ReferenceLabelDesign, ReferenceLabelVariant } from '@/lib/labelDesignEngine';
import LabelDesignStudioDialog from '@/components/pos/labels/LabelDesignStudioDialog';
import ReceiptDesignStudioDialog from '@/components/pos/printers/ReceiptDesignStudioDialog';

export interface PrintersWorkspaceProps {
  size?: 'wide' | 'medium' | 'phone';
  onToast?: (msg: string) => void;
  onNavigate?: (page: string, opts?: Record<string, any>) => void;
}

type ConnectionTab = 'bt' | 'usb' | 'wifi';

interface SampleReceiptDevice {
  key: string;
  name: string;
  connectionType: PrinterConnectionType;
  sub: string;
  width: 58 | 80;
}

const SAMPLE_RECEIPT_DEVICES: Record<ConnectionTab, SampleReceiptDevice[]> = {
  usb: [
    {
      key: 'bc-85ac',
      name: 'Black Copper BC-85AC',
      connectionType: 'usb',
      sub: 'USB · Thermal receipt printer',
      width: 80,
    },
  ],
  bt: [
    {
      key: 'bluebamboo-p25',
      name: 'BlueBamboo P25',
      connectionType: 'bluetooth',
      sub: 'Bluetooth · Thermal receipt printer',
      width: 80,
    },
    {
      key: 'xprinter-xp-p300',
      name: 'Xprinter XP-P300',
      connectionType: 'bluetooth',
      sub: 'Bluetooth · Thermal receipt printer',
      width: 58,
    },
  ],
  wifi: [
    {
      key: 'epson-tm-t82iii',
      name: 'Epson TM-T82III',
      connectionType: 'wifi',
      sub: 'Wi-Fi · Thermal receipt printer',
      width: 80,
    },
  ],
};

interface SimulatedTestState {
  id: number;
  state: 'running' | 'complete' | 'interrupted';
  device: string;
  media: string;
  dpi: 203 | 300 | null;
}

function formatConnectionLabel(conn: PrinterConnectionType | string | undefined): string {
  switch (String(conn || 'usb').toLowerCase()) {
    case 'bluetooth':
      return 'Bluetooth';
    case 'wifi':
      return 'Wi-Fi';
    case 'network':
      return 'Network';
    case 'browser':
      return 'Browser';
    case 'usb':
    default:
      return 'USB';
  }
}

function formatStickerDimensions(size: LabelMediaSize | string | undefined): string {
  switch (size) {
    case '38.1x25.4':
      return '38.1 × 25.4 mm';
    case '50x30':
      return '50 × 30 mm';
    case '50x25':
      return '50 × 25 mm';
    case 'A4':
      return 'A4 sheet';
    case '38x25':
    default:
      return '38 × 25 mm';
  }
}

function formatActivityStatus(status: string): string {
  switch (String(status || '').toLowerCase()) {
    case 'dialog_opened':
    case 'requested':
      return 'Print dialog opened · paper output unconfirmed';
    case 'downloaded':
      return 'File downloaded · inspect paper before reprinting';
    case 'unknown':
      return 'Paper output unconfirmed';
    case 'blocked':
      return 'Request blocked';
    case 'completed':
    case 'printed':
      return 'Recorded · verify physical paper before reprinting';
    default:
      return status || 'Print dialog opened · paper output unconfirmed';
  }
}

function formatShortTime(iso: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-PK', {
    day: '2-digit',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function connectionTabToType(tab: ConnectionTab): PrinterConnectionType {
  if (tab === 'bt') return 'bluetooth';
  if (tab === 'wifi') return 'wifi';
  return 'usb';
}

export default function PrintersWorkspace({
  size,
  onToast,
  onNavigate,
}: PrintersWorkspaceProps) {
  const isPhone = size === 'phone';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [boot, setBoot] = useState<PrintersBootstrapResponse | null>(null);

  // Inline Receipt Printer picker drawer state (mirrors SetPrinter adding/searching/way)
  const [adding, setAdding] = useState(false);
  const [searching, setSearching] = useState(false);
  const [way, setWay] = useState<ConnectionTab>('usb');
  const [customPrinterName, setCustomPrinterName] = useState('');

  // Software-only combined test simulation state (mirrors SetPrinter tests/seq)
  const [tests, setTests] = useState<{
    receipt: SimulatedTestState | null;
    label: SimulatedTestState | null;
  }>({ receipt: null, label: null });
  const testSeqRef = useRef(0);
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const aliveRef = useRef(true);

  // Print Design Studio dialogs
  const [receiptStudioOpen, setReceiptStudioOpen] = useState(false);
  const [labelStudioOpen, setLabelStudioOpen] = useState(false);
  const [studioSaving, setStudioSaving] = useState(false);
  const [stockVariants, setStockVariants] = useState<ReferenceLabelVariant[]>([]);

  // Session print activity entries prepended immediately before next bootstrap reload
  const [sessionJobs, setSessionJobs] = useState<PrintJobEntry[]>([]);

  // Local fallback toast when parent does not provide onToast
  const [localToast, setLocalToast] = useState<string | null>(null);
  const notify = useCallback(
    (msg: string) => {
      if (onToast) onToast(msg);
      else setLocalToast(msg);
    },
    [onToast]
  );

  useEffect(() => {
    aliveRef.current = true;
    const activeTimers = timersRef.current;
    return () => {
      aliveRef.current = false;
      Object.values(activeTimers).forEach((t) => clearTimeout(t));
    };
  }, []);

  useEffect(() => {
    if (!localToast) return;
    const t = setTimeout(() => setLocalToast(null), 2800);
    return () => clearTimeout(t);
  }, [localToast]);

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await printersApi.getBootstrap(true);
    if (!aliveRef.current) return;
    setLoading(false);
    if (!res.ok || !res.data) {
      setError(res.error?.message || 'Could not load printer configuration.');
      return;
    }
    setBoot(res.data);
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  // Lazily load Stock product variants when opening Label Design Studio for contextual preview
  const loadContextualVariants = useCallback(async () => {
    if (stockVariants.length > 0) return;
    const res = await stockApi.listProducts({ status: 'active' });
    if (!aliveRef.current || !res.ok || !res.data?.products) return;
    const list: ReferenceLabelVariant[] = [];
    for (const prod of res.data.products) {
      const variants = Array.isArray(prod.variants) ? prod.variants : [];
      for (const v of variants) {
        const barcode = String(v.barcode || v.sku || '').trim();
        if (!barcode) continue;
        list.push({
          variantId: v.id,
          productId: prod.id,
          name: prod.name || 'Product',
          alias: prod.sku || '',
          colour: v.colorName || '',
          size: v.sizeName || '',
          code: barcode,
          price: Number(v.sellingPrice ?? prod.sellingPrice ?? 0),
        });
        if (list.length >= 60) break;
      }
      if (list.length >= 60) break;
    }
    setStockVariants(list);
  }, [stockVariants.length]);

  const canManage = boot?.canManage !== false;
  const receiptPrinter: PrinterProfile | null = boot?.defaultReceiptPrinter || null;
  const labelPrinter: PrinterProfile | null = boot?.defaultLabelPrinter || null;
  const rcSettings: ReceiptSettingsProfile = useMemo(
    () =>
      boot?.receiptSettings || {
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
        printDesign: {
          name: '',
          contact: '',
          font: 'standard',
          rule: 'dashed',
          align: 'center',
          emphasis: false,
        },
      },
    [boot]
  );

  const paperWidth: 58 | 80 = rcSettings.paperWidthMm === 58 ? 58 : 80;
  const labelMedia: LabelMediaSize = useMemo(() => {
    const raw =
      labelPrinter?.labelMediaSize ||
      boot?.defaultLabelTemplate?.mediaSize ||
      '38x25';
    return raw === '38.1x25.4' || raw === '50x30' || raw === '38x25' ? raw : '38x25';
  }, [labelPrinter, boot]);

  const labelDpi: 203 | 300 =
    labelPrinter?.dpi === 300 || boot?.defaultLabelTemplate?.dpi === 300 ? 300 : 203;

  const labelDesign: ReferenceLabelDesign = useMemo(() => {
    const tpl = boot?.defaultLabelTemplate;
    return {
      header: tpl?.designHeader || 'product',
      brand: tpl?.designBrand || '',
      weight: tpl?.designWeight || 'bold',
      price: Boolean(tpl?.showPrice),
    };
  }, [boot]);

  const receiptBusy = tests.receipt?.state === 'running';
  const labelBusy = tests.label?.state === 'running';

  const resetSimulatedTest = (kind: 'receipt' | 'label') => {
    setTests((prev) => (prev[kind] ? { ...prev, [kind]: null } : prev));
  };

  // Trigger searching animation inside the inline Choose Printer panel
  const triggerSearchRefresh = useCallback(() => {
    if (receiptBusy) return;
    setSearching(true);
    if (timersRef.current.find) clearTimeout(timersRef.current.find);
    timersRef.current.find = setTimeout(() => {
      if (aliveRef.current) setSearching(false);
    }, 380);
  }, [receiptBusy]);

  const openChooseReceiptPrinter = () => {
    if (receiptBusy || !canManage) {
      if (!canManage) notify('Only owners, managers, or stockkeepers can change printer settings.');
      return;
    }
    setAdding(true);
    triggerSearchRefresh();
  };

  const closeChooseReceiptPrinter = () => {
    if (timersRef.current.find) clearTimeout(timersRef.current.find);
    setAdding(false);
    setSearching(false);
    setCustomPrinterName('');
  };

  // Persist "At each sale" toggle switches
  const handleToggleSaleRule = async (
    key: 'autoPrint' | 'quickNextSale' | 'twoCopies'
  ) => {
    if (!canManage || saving) {
      if (!canManage) notify('Only owners, managers, or stockkeepers can change printer settings.');
      return;
    }
    const nextSettings: ReceiptSettingsProfile = {
      ...rcSettings,
      autoPrint: key === 'autoPrint' ? !rcSettings.autoPrint : rcSettings.autoPrint,
      quickNextSale:
        key === 'quickNextSale' ? !rcSettings.quickNextSale : rcSettings.quickNextSale,
      copies: key === 'twoCopies' ? (rcSettings.copies >= 2 ? 1 : 2) : rcSettings.copies,
      ...(key === 'autoPrint' ? { autoPrintExplicit: true } : {}),
    };

    setSaving(true);
    const res = await printersApi.updateReceiptSettings(nextSettings);
    if (!aliveRef.current) return;
    setSaving(false);

    if (!res.ok || !res.data?.bootstrap) {
      notify(res.error?.message || 'Could not update checkout print setting.');
      return;
    }
    setBoot(res.data.bootstrap);
    notify('Sale print preference saved.');
  };

  // Assign a receipt printer profile (preset or custom) and persist to DB without duplicates
  const handleAssignReceiptPrinter = async (device: {
    name: string;
    connectionType: PrinterConnectionType;
    width: 58 | 80;
    existingId?: string;
  }) => {
    if (!canManage || receiptBusy || saving) return;
    const trimmed = device.name.trim();
    if (trimmed.length < 2) {
      notify('Enter a printer name (at least 2 characters).');
      return;
    }

    setSaving(true);
    let res: { ok: boolean; data?: { bootstrap: PrintersBootstrapResponse }; error?: { message?: string } };

    if (device.existingId) {
      res = await printersApi.updatePrinter(device.existingId, {
        name: trimmed,
        purpose: 'receipt',
        connectionType: device.connectionType,
        paperWidthMm: device.width,
        isDefault: true,
        isActive: true,
      });
    } else {
      res = await printersApi.createPrinter({
        name: trimmed,
        purpose: 'receipt',
        connectionType: device.connectionType,
        paperWidthMm: device.width,
        marginsMm: 3,
        orientation: 'portrait',
        defaultCopies: rcSettings.copies || 1,
        autoPrint: rcSettings.autoPrint,
        quickNextSale: rcSettings.quickNextSale,
        isDefault: true,
        isActive: true,
      });
    }

    // Keep receiptSettings.paperWidthMm synced with the assigned printer width
    if (res.ok && res.data?.bootstrap) {
      const latestRc = res.data.bootstrap.receiptSettings;
      if (latestRc.paperWidthMm !== device.width) {
        const rcRes = await printersApi.updateReceiptSettings({
          ...latestRc,
          paperWidthMm: device.width,
        });
        if (rcRes.ok && rcRes.data?.bootstrap) {
          res = rcRes;
        }
      }
    }

    if (!aliveRef.current) return;
    setSaving(false);

    if (!res.ok || !res.data?.bootstrap) {
      notify(res.error?.message || 'Could not assign receipt printer.');
      return;
    }

    resetSimulatedTest('receipt');
    setBoot(res.data.bootstrap);
    setAdding(false);
    setSearching(false);
    setCustomPrinterName('');
    notify(`Profile assigned · ${trimmed} · no physical connection verified`);
  };

  // Unassign active receipt printer
  const handleRemoveReceiptPrinter = async () => {
    if (!canManage || !receiptPrinter || receiptBusy || saving) return;
    setSaving(true);
    const res = await printersApi.updatePrinter(receiptPrinter.id, {
      isDefault: false,
      isActive: false,
    });
    if (!aliveRef.current) return;
    setSaving(false);
    if (!res.ok || !res.data?.bootstrap) {
      notify(res.error?.message || 'Could not remove receipt printer assignment.');
      return;
    }
    resetSimulatedTest('receipt');
    setBoot(res.data.bootstrap);
    setAdding(false);
    notify('Receipt printer assignment removed.');
  };

  // Switch paper width (80 mm / 58 mm) and persist to receipt settings + default receipt printer
  const handlePickPaperWidth = async (width: 58 | 80) => {
    if (!canManage || receiptBusy || saving || width === paperWidth) {
      if (!canManage) notify('Only owners, managers, or stockkeepers can change paper width.');
      return;
    }
    setSaving(true);
    const rcRes = await printersApi.updateReceiptSettings({
      ...rcSettings,
      paperWidthMm: width,
    });
    let finalBoot = rcRes.data?.bootstrap || null;
    if (rcRes.ok && receiptPrinter) {
      const pRes = await printersApi.updatePrinter(receiptPrinter.id, {
        paperWidthMm: width,
      });
      if (pRes.ok && pRes.data?.bootstrap) {
        finalBoot = pRes.data.bootstrap;
      }
    }
    if (!aliveRef.current) return;
    setSaving(false);
    if (!rcRes.ok || !finalBoot) {
      notify(rcRes.error?.message || 'Could not update paper width.');
      return;
    }
    resetSimulatedTest('receipt');
    setBoot(finalBoot);
    notify(`Receipt paper width set to ${width} mm.`);
  };

  // Assign or remove Barcode Label Printer (XP-365B)
  const handleToggleLabelPrinter = async () => {
    if (!canManage || labelBusy || saving) {
      if (!canManage) notify('Only owners, managers, or stockkeepers can change label printer settings.');
      return;
    }
    setSaving(true);
    let res: { ok: boolean; data?: { bootstrap: PrintersBootstrapResponse }; error?: { message?: string } };

    if (labelPrinter) {
      res = await printersApi.updatePrinter(labelPrinter.id, {
        isDefault: false,
        isActive: false,
      });
    } else {
      // Reuse an existing inactive label printer if present, otherwise create Xprinter XP-365B
      const existingLabel = (boot?.printers || []).find(
        (p) => p.purpose === 'label' || p.name.toLowerCase().includes('xp-365b')
      );
      if (existingLabel) {
        res = await printersApi.updatePrinter(existingLabel.id, {
          purpose: 'label',
          labelMediaSize: labelMedia,
          dpi: labelDpi,
          isDefault: true,
          isActive: true,
        });
      } else {
        res = await printersApi.createPrinter({
          name: 'Xprinter XP-365B',
          purpose: 'label',
          connectionType: 'usb',
          paperWidthMm: 38,
          labelMediaSize: labelMedia,
          dpi: labelDpi,
          marginsMm: 1,
          orientation: 'portrait',
          defaultCopies: 1,
          autoPrint: false,
          quickNextSale: true,
          isDefault: true,
          isActive: true,
        });
      }
    }

    if (!aliveRef.current) return;
    setSaving(false);
    if (!res.ok || !res.data?.bootstrap) {
      notify(res.error?.message || 'Could not update label printer profile.');
      return;
    }
    resetSimulatedTest('label');
    setBoot(res.data.bootstrap);
    notify(
      labelPrinter
        ? 'Barcode label printer profile removed.'
        : 'Xprinter XP-365B assigned · no physical connection verified.'
    );
  };

  // Persist Sticker Size or Driver DPI across BOTH default label printer and default label template
  const handleUpdateLabelMediaOrDpi = async (patch: {
    mediaSize?: LabelMediaSize;
    dpi?: 203 | 300;
  }) => {
    if (!canManage || labelBusy || saving) {
      if (!canManage) notify('Only owners, managers, or stockkeepers can change label media settings.');
      return;
    }
    const nextMedia = patch.mediaSize || labelMedia;
    const nextDpi = patch.dpi || labelDpi;
    if (nextMedia === labelMedia && nextDpi === labelDpi) return;

    setSaving(true);
    let latestBoot: PrintersBootstrapResponse | null = null;

    if (labelPrinter) {
      const pRes = await printersApi.updatePrinter(labelPrinter.id, {
        labelMediaSize: nextMedia,
        dpi: nextDpi,
      });
      if (pRes.ok && pRes.data?.bootstrap) {
        latestBoot = pRes.data.bootstrap;
      }
    }

    const tpl = boot?.defaultLabelTemplate;
    const isUuid =
      tpl?.id &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tpl.id);
    const tplPayload = {
      name: tpl?.name || 'Standard Retail Sticker',
      mediaSize: nextMedia,
      dpi: nextDpi,
      barcodeFormat: tpl?.barcodeFormat || ('CODE128' as const),
      marginsMm: tpl?.marginsMm ?? 1,
      showShopName: tpl?.showShopName !== false,
      showSku: tpl?.showSku !== false,
      showSize: tpl?.showSize !== false,
      showColor: tpl?.showColor !== false,
      showPrice: tpl?.showPrice ?? false,
      showSalePrice: tpl?.showSalePrice ?? false,
      showBarcodeText: tpl?.showBarcodeText !== false,
      isDefault: true,
      designHeader: tpl?.designHeader || 'product',
      designBrand: tpl?.designBrand || '',
      designWeight: tpl?.designWeight || 'bold',
    };

    const tRes = isUuid
      ? await printersApi.updateLabelTemplate(tpl.id, tplPayload)
      : await printersApi.createLabelTemplate(tplPayload);

    if (tRes.ok && tRes.data?.bootstrap) {
      latestBoot = tRes.data.bootstrap;
    }

    if (!aliveRef.current) return;
    setSaving(false);

    if (!latestBoot) {
      notify(tRes.error?.message || 'Could not update label media configuration.');
      return;
    }

    resetSimulatedTest('label');
    setBoot(latestBoot);
    notify(
      patch.dpi
        ? `Label resolution set to ${nextDpi} DPI.`
        : `Sticker size set to ${formatStickerDimensions(nextMedia)}.`
    );
  };

  // Separate browser print / download diagnostic documents (exact reference downloadDiagnostic)
  const handleDiagnostic = (kind: 'receipt' | 'label', printNow: boolean) => {
    try {
      const doc =
        kind === 'label'
          ? buildLabelDiagnosticDocument(labelMedia, labelDpi)
          : buildReceiptDiagnosticDocument(paperWidth, boot?.shop?.name);

      const message = printNow
        ? printDiagnosticDocument(doc.html, kind)
        : downloadDiagnosticDocument(doc.html, doc.filename);

      notify(message);

      const jobStatus = printNow ? 'dialog_opened' : 'downloaded';
      const refLabel =
        kind === 'label'
          ? `Label test (${doc.mediaLabel} · ${labelDpi} DPI)`
          : `Receipt test (${paperWidth} mm)`;

      // Prepend optimistically to Receipt print activity if receipt test
      if (kind === 'receipt') {
        const localEntry: PrintJobEntry = {
          id: `TEST-${Date.now().toString(36).toUpperCase().slice(-5)}`,
          printerId: receiptPrinter?.id || null,
          documentType: 'test_receipt',
          referenceLabel: refLabel,
          mediaSize: `${paperWidth}mm`,
          copies: 1,
          status: jobStatus,
          saleId: null,
          createdAt: new Date().toISOString(),
        };
        setSessionJobs((prev) => [localEntry, ...prev].slice(0, 20));
      }

      void printersApi.logPrintJob({
        printerId: kind === 'label' ? labelPrinter?.id || null : receiptPrinter?.id || null,
        documentType: kind === 'label' ? 'test_label' : 'test_receipt',
        referenceLabel: refLabel,
        mediaSize: doc.mediaLabel,
        copies: 1,
        status: jobStatus,
      });
    } catch (err: any) {
      notify(err?.message || 'Could not prepare diagnostic test page.');
    }
  };

  // Software-only combined test simulation (exact match to reference `test(['receipt', 'label'])`)
  const handleRunCombinedTest = () => {
    if (receiptBusy || labelBusy || !receiptPrinter || !labelPrinter) return;
    if (receiptPrinter.id === labelPrinter.id) {
      notify('Choose a different printer profile for each purpose.');
      return;
    }

    const rSeq = ++testSeqRef.current;
    const lSeq = ++testSeqRef.current;

    setTests({
      receipt: {
        id: rSeq,
        state: 'running',
        device: receiptPrinter.name,
        media: `${paperWidth} mm`,
        dpi: null,
      },
      label: {
        id: lSeq,
        state: 'running',
        device: labelPrinter.name,
        media: formatStickerDimensions(labelMedia),
        dpi: labelDpi,
      },
    });

    if (timersRef.current.receipt) clearTimeout(timersRef.current.receipt);
    if (timersRef.current.label) clearTimeout(timersRef.current.label);

    timersRef.current.receipt = setTimeout(() => {
      if (!aliveRef.current) return;
      setTests((prev) =>
        prev.receipt && prev.receipt.id === rSeq
          ? { ...prev, receipt: { ...prev.receipt, state: 'complete' } }
          : prev
      );
    }, 650);

    timersRef.current.label = setTimeout(() => {
      if (!aliveRef.current) return;
      setTests((prev) =>
        prev.label && prev.label.id === lSeq
          ? { ...prev, label: { ...prev.label, state: 'complete' } }
          : prev
      );
    }, 1150);
  };

  // Save Receipt Design from Print Design Studio
  const handleSaveReceiptDesign = async (nextSettings: ReceiptSettingsProfile) => {
    if (!canManage) {
      notify('Only owners, managers, or stockkeepers can save receipt design.');
      return;
    }
    setStudioSaving(true);
    const res = await printersApi.updateReceiptSettings(nextSettings);
    if (!aliveRef.current) return;
    setStudioSaving(false);
    if (!res.ok || !res.data?.bootstrap) {
      notify(res.error?.message || 'Could not save receipt design.');
      return;
    }
    setBoot(res.data.bootstrap);
    setReceiptStudioOpen(false);
    notify('Receipt design saved for future bills.');
  };

  // Save Label Design from Print Design Studio
  const handleSaveLabelDesign = async (design: ReferenceLabelDesign) => {
    if (!canManage) {
      notify('Only owners, managers, or stockkeepers can save label design.');
      return;
    }
    setStudioSaving(true);
    const tpl = boot?.defaultLabelTemplate;
    const isUuid =
      tpl?.id &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tpl.id);

    const payload = {
      name: tpl?.name || 'Standard Retail Sticker',
      mediaSize: labelMedia,
      dpi: labelDpi,
      barcodeFormat: tpl?.barcodeFormat || ('CODE128' as const),
      marginsMm: tpl?.marginsMm ?? 1,
      showShopName: design.header === 'brand',
      showSku: design.header === 'article' || tpl?.showSku !== false,
      showSize: tpl?.showSize !== false,
      showColor: tpl?.showColor !== false,
      showPrice: design.price,
      showSalePrice: design.price,
      showBarcodeText: true,
      isDefault: true,
      designHeader: design.header,
      designBrand: design.brand,
      designWeight: design.weight,
    };

    const res = isUuid
      ? await printersApi.updateLabelTemplate(tpl.id, payload)
      : await printersApi.createLabelTemplate(payload);

    if (!aliveRef.current) return;
    setStudioSaving(false);

    if (!res.ok || !res.data?.bootstrap) {
      notify(res.error?.message || 'Could not save label design.');
      return;
    }
    setBoot(res.data.bootstrap);
    setLabelStudioOpen(false);
    notify('Label design saved for future jobs.');
  };

  // Available receipt profiles shown inside the inline Choose Printer panel
  const foundReceiptDevices = useMemo(() => {
    const connType = connectionTabToType(way);
    const presets = SAMPLE_RECEIPT_DEVICES[way].map((d) => ({
      key: d.key,
      name: d.name,
      connectionType: d.connectionType,
      sub: `${d.sub} · ${d.width} mm`,
      width: d.width,
      existingId: (boot?.printers || []).find(
        (p) =>
          (p.purpose === 'receipt' || p.purpose === 'both') &&
          p.name.trim().toLowerCase() === d.name.toLowerCase()
      )?.id,
    }));

    // Also surface any custom saved receipt printers for this connection type
    const presetNames = new Set(presets.map((p) => p.name.toLowerCase()));
    const savedCustom = (boot?.printers || [])
      .filter((p) => {
        if (p.purpose === 'label') return false;
        const normalizedConn = p.connectionType === 'network' ? 'wifi' : p.connectionType;
        return normalizedConn === connType && !presetNames.has(p.name.trim().toLowerCase());
      })
      .map((p) => ({
        key: `saved-${p.id}`,
        name: p.name,
        connectionType: p.connectionType,
        sub: `${formatConnectionLabel(p.connectionType)} · Saved profile · ${p.paperWidthMm === 58 ? 58 : 80} mm`,
        width: (p.paperWidthMm === 58 ? 58 : 80) as 58 | 80,
        existingId: p.id,
      }));

    return [...savedCustom, ...presets];
  }, [way, boot]);

  // Last 20 receipt print attempts (live DB + current session)
  const receiptPrintActivity = useMemo(() => {
    const dbJobs = (boot?.recentJobs || []).filter((j) =>
      ['receipt', 'invoice', 'test_receipt'].includes(String(j.documentType || '').toLowerCase())
    );
    const seen = new Set<string>();
    const merged: PrintJobEntry[] = [];
    for (const j of [...sessionJobs, ...dbJobs]) {
      const k = `${j.id}:${j.referenceLabel}:${j.createdAt.slice(0, 16)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      merged.push(j);
      if (merged.length >= 20) break;
    }
    return merged;
  }, [boot, sessionJobs]);

  const saleRules = [
    {
      key: 'autoPrint' as const,
      title: 'Print the bill after every sale',
      sub: 'Open the receipt print dialog automatically after payment',
      on: Boolean(rcSettings.autoPrint),
    },
    {
      key: 'quickNextSale' as const,
      title: 'Quick next sale',
      sub: 'Return directly to an empty Sell register after payment',
      on: rcSettings.quickNextSale !== false,
    },
    {
      key: 'twoCopies' as const,
      title: 'Print two copies (manual)',
      sub: 'Choose two copies in the print dialog',
      on: Number(rcSettings.copies || 1) >= 2,
    },
  ];

  const bothDisabled = receiptBusy || labelBusy || !receiptPrinter || !labelPrinter;

  const combinedTestRows = (['receipt', 'label'] as const).map((k) => {
    const t = tests[k];
    const isReceipt = k === 'receipt';
    const detail = t
      ? `${t.device} · ${t.media}${t.dpi ? ` · ${t.dpi} DPI` : ''} · Test ${t.id}`
      : isReceipt
        ? receiptPrinter
          ? `${receiptPrinter.name} · ${paperWidth} mm`
          : 'No profile assigned'
        : labelPrinter
          ? `${labelPrinter.name} · ${formatStickerDimensions(labelMedia)}`
          : 'No profile assigned';

    const status = t
      ? t.state === 'running'
        ? 'Simulating'
        : t.state === 'interrupted'
          ? 'Simulation interrupted · retry'
          : 'Simulation complete'
      : 'Not tested';

    const bg =
      t && t.state === 'complete' ? '#E8F6EE' : t ? '#EAF2FD' : '#F6F0E7';
    const fg =
      t && t.state === 'complete' ? '#14532D' : '#454F70';

    return {
      key: k,
      title: isReceipt ? 'Receipt queue' : 'Label queue',
      detail,
      status,
      bg,
      fg,
    };
  });

  const labelMediaDisplay = formatStickerDimensions(labelMedia);

  return (
    <div
      className="zyro-printers-page"
      style={{
        height: '100%',
        width: '100%',
        overflowY: 'auto',
        background: '#F1E4D1',
        color: '#162660',
        fontFamily: "Outfit, 'Segoe UI', Roboto, system-ui, sans-serif",
        fontSize: '15px',
      }}
    >
      <div
        className="orba-service-workspace"
        data-view="hardware"
        style={{
          maxWidth: '960px',
          margin: '0 auto',
          padding: isPhone ? '12px 12px 28px' : '18px 20px 32px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        {/* Reference .df-service-heading */}
        <header className="df-service-heading">
          <div className="df-service-icon">
            <Printer size={24} className="df-icon" aria-hidden="true" />
          </div>
          <div>
            <h1>Printers</h1>
            <p>Set up and test receipt and label printers separately.</p>
          </div>
        </header>

        {/* Reference 2-card summary overview */}
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
            gap: '10px',
          }}
        >
          <div
            style={{
              padding: '14px',
              background: '#ffffff',
              border: '1px solid #D9CFC0',
              borderRadius: '14px',
            }}
          >
            <b style={{ fontWeight: 600 }}>Receipt profile</b>
            <div style={{ fontSize: '22px', fontWeight: 600, margin: '6px 0' }}>
              {paperWidth} mm
            </div>
            <span style={{ fontSize: '12px', color: '#5B6585' }}>
              {receiptPrinter
                ? `${receiptPrinter.name} · hardware unverified`
                : 'No profile selected'}
            </span>
          </div>

          <div
            style={{
              padding: '14px',
              background: '#ffffff',
              border: '1px solid #D9CFC0',
              borderRadius: '14px',
            }}
          >
            <b style={{ fontWeight: 600 }}>Label profile</b>
            <div style={{ fontSize: '18px', fontWeight: 600, margin: '6px 0' }}>
              {labelMediaDisplay} · {labelDpi} DPI
            </div>
            <span style={{ fontSize: '12px', color: '#5B6585' }}>
              {labelPrinter
                ? `${labelPrinter.name} · hardware unverified`
                : 'No profile selected'}
            </span>
          </div>
        </section>

        {/* Reference honest browser printing note */}
        <div
          className="orba-printer-note"
          role="note"
          style={{
            background: '#EAF2FD',
            borderRadius: '14px',
            padding: '10px 12px',
            color: '#24398A',
            fontSize: '13px',
            lineHeight: 1.5,
          }}
        >
          <b style={{ fontWeight: 600 }}>Browser printing · separate documents</b>
          <br />
          Choose media below, then use Print receipt test or Print label test and select the
          actual printer in the print dialog. Saved profiles do not detect your hardware.
          Silent automatic routing requires a device service.
        </div>

        {/* Reference Labels and printers workspace switcher */}
        <div
          role="group"
          aria-label="Labels and printers workspace"
          style={{
            display: 'flex',
            gap: '6px',
            background: '#F8F2E9',
            border: '1px solid #D9CFC0',
            padding: '4px',
            borderRadius: '12px',
          }}
        >
          <button
            type="button"
            aria-pressed="true"
            style={{
              flex: 1,
              minHeight: '44px',
              border: 0,
              borderRadius: '9px',
              color: '#162660',
              background: '#D0E6FD',
              boxShadow: 'inset 0 0 0 1px #162660',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '7px',
            }}
          >
            <Printer size={18} className="df-icon" aria-hidden="true" />
            <span>Printer setup</span>
          </button>

          <button
            type="button"
            aria-pressed="false"
            onClick={() => onNavigate?.('labels')}
            style={{
              flex: 1,
              minHeight: '44px',
              border: 0,
              borderRadius: '9px',
              color: '#162660',
              background: 'transparent',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '7px',
            }}
          >
            <ScanBarcode size={18} className="df-icon" aria-hidden="true" />
            <span>Labels workspace</span>
          </button>
        </div>

        {/* Reference Print Design Studio entry buttons */}
        <div className="pd-entry-row">
          <button
            type="button"
            className="pd-entry"
            onClick={() => setReceiptStudioOpen(true)}
          >
            <Pencil size={18} aria-hidden="true" />
            <span>Edit receipt design</span>
          </button>

          <button
            type="button"
            className="pd-entry"
            onClick={() => {
              void loadContextualVariants();
              setLabelStudioOpen(true);
            }}
          >
            <Pencil size={18} aria-hidden="true" />
            <span>Edit label design</span>
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            style={{
              padding: '12px 14px',
              borderRadius: '12px',
              background: '#FDF0EF',
              border: '1px solid #F4B9B4',
              color: '#B42318',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <AlertCircle size={16} /> {error}
            </span>
            <button
              type="button"
              onClick={() => void loadBootstrap()}
              style={{
                minHeight: '34px',
                padding: '0 10px',
                borderRadius: '8px',
                border: '1px solid #F4B9B4',
                background: '#ffffff',
                color: '#B42318',
                fontSize: '12px',
              }}
            >
              Retry
            </button>
          </div>
        ) : null}

        {loading && !boot ? (
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #D9CFC0',
              borderRadius: '18px',
              padding: '28px 18px',
              textAlign: 'center',
              color: '#5B6585',
              fontSize: '14px',
            }}
          >
            Loading printer configuration…
          </div>
        ) : (
          <>
            {/* SECTION 1: At each sale */}
            <section
              aria-labelledby="ps-h"
              style={{
                background: '#ffffff',
                border: '1px solid #D9CFC0',
                borderRadius: '18px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '6px 10px',
                  padding: '12px 18px',
                  borderBottom: '1px solid #F6F0E7',
                }}
              >
                <h3
                  id="ps-h"
                  style={{ margin: 0, flex: 1, minWidth: '160px', fontSize: '15px' }}
                >
                  At each sale
                </h3>
              </div>

              {saleRules.map((rule, idx) => (
                <div
                  key={rule.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    minHeight: '60px',
                    padding: '6px 8px 6px 18px',
                    borderBottom:
                      idx < saleRules.length - 1 ? '1px solid #F6F0E7' : 'none',
                  }}
                >
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px',
                    }}
                  >
                    <span style={{ fontSize: '15px', fontWeight: 500 }}>{rule.title}</span>
                    <span style={{ fontSize: '13px', color: '#5B6585' }}>{rule.sub}</span>
                  </span>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={rule.on}
                    aria-label={rule.title}
                    disabled={!canManage || saving}
                    onClick={() => void handleToggleSaleRule(rule.key)}
                    style={{
                      width: '56px',
                      height: '44px',
                      flex: 'none',
                      border: 0,
                      background: 'transparent',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: !canManage ? 0.55 : 1,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        position: 'relative',
                        width: '48px',
                        height: '28px',
                        borderRadius: '999px',
                        background: rule.on ? '#162660' : '#D9CFC0',
                        transition: 'background-color .15s ease-out',
                      }}
                    >
                      <span
                        style={{
                          position: 'absolute',
                          top: '3px',
                          left: rule.on ? '23px' : '3px',
                          width: '22px',
                          height: '22px',
                          borderRadius: '999px',
                          background: '#ffffff',
                          boxShadow: '0 1px 3px rgba(12,20,50,.3)',
                          transition: 'left .15s ease-out',
                        }}
                      />
                    </span>
                  </button>
                </div>
              ))}
            </section>

            {/* SECTION 2: Receipt printer */}
            <section
              aria-labelledby="pr-h"
              style={{
                background: '#ffffff',
                border: '1px solid #D9CFC0',
                borderRadius: '18px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '6px 10px',
                  padding: '12px 18px',
                  borderBottom: '1px solid #F6F0E7',
                }}
              >
                <h3
                  id="pr-h"
                  style={{ margin: 0, flex: 1, minWidth: '160px', fontSize: '15px' }}
                >
                  Receipt printer
                </h3>
                <button
                  type="button"
                  className="bs"
                  disabled={receiptBusy || !canManage}
                  onClick={openChooseReceiptPrinter}
                  style={{
                    height: '40px',
                    padding: '0 14px',
                    border: '1px solid #D9CFC0',
                    borderRadius: '12px',
                    background: '#ffffff',
                    color: '#162660',
                    fontSize: '14px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '7px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <Plus size={17} aria-hidden="true" />
                  <span>Choose printer</span>
                </button>
              </div>

              {/* Active receipt printer row */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px 12px',
                  minHeight: '64px',
                  padding: '8px 18px',
                  borderBottom: adding ? '1px solid #F6F0E7' : 'none',
                }}
              >
                <span
                  style={{
                    width: '40px',
                    height: '40px',
                    flex: 'none',
                    borderRadius: '12px',
                    background: '#F6F0E7',
                    color: '#454F70',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Printer size={18} aria-hidden="true" />
                </span>

                <span
                  style={{
                    flex: '1 1 200px',
                    minWidth: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                  }}
                >
                  <span style={{ fontSize: '15px', fontWeight: 600 }}>
                    {receiptPrinter ? receiptPrinter.name : 'No receipt printer assigned'}
                  </span>
                  <span style={{ fontSize: '13px', color: '#5B6585' }}>
                    {receiptPrinter
                      ? `${formatConnectionLabel(receiptPrinter.connectionType)} · Receipt printer · ${paperWidth} mm`
                      : 'Choose a printer profile first'}
                  </span>
                </span>

                <span
                  style={{
                    height: '24px',
                    padding: '0 9px',
                    borderRadius: '999px',
                    background: receiptPrinter ? '#F6F0E7' : '#FFF3C4',
                    color: receiptPrinter ? '#454F70' : '#6B4E00',
                    fontSize: '12px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {receiptBusy
                    ? 'Simulating'
                    : receiptPrinter
                      ? 'Profile saved'
                      : 'Not assigned'}
                </span>

                <button
                  type="button"
                  className="bs"
                  disabled={receiptBusy || !receiptPrinter}
                  onClick={() => handleDiagnostic('receipt', true)}
                  style={{
                    height: '40px',
                    padding: '0 14px',
                    border: '1px solid #D9CFC0',
                    borderRadius: '12px',
                    background: '#ffffff',
                    color: '#162660',
                    fontSize: '14px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    whiteSpace: 'nowrap',
                    opacity: receiptBusy || !receiptPrinter ? 0.55 : 1,
                  }}
                >
                  Print receipt test
                </button>
              </div>

              {/* Inline Choose Printer drawer (exact reference #F8F2E9 block) */}
              {adding ? (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                    padding: '16px 18px',
                    background: '#F8F2E9',
                  }}
                >
                  <span
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                    }}
                  >
                    <span
                      style={{ fontSize: '13px', fontWeight: 600, color: '#454F70' }}
                    >
                      Connection type
                    </span>
                    <div
                      role="tablist"
                      aria-label="Connection"
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '4px',
                        padding: '4px',
                        borderRadius: '14px',
                        background: '#ECE4D8',
                        alignSelf: 'flex-start',
                        maxWidth: '100%',
                        boxSizing: 'border-box',
                      }}
                    >
                      {(
                        [
                          ['bt', 'Bluetooth'],
                          ['usb', 'USB'],
                          ['wifi', 'Wi-Fi'],
                        ] as const
                      ).map(([id, label]) => {
                        const on = way === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            role="tab"
                            aria-selected={on}
                            disabled={receiptBusy}
                            onClick={() => {
                              setWay(id);
                              triggerSearchRefresh();
                            }}
                            style={{
                              height: '40px',
                              padding: '0 16px',
                              border: 0,
                              borderRadius: '11px',
                              background: on ? '#ffffff' : 'transparent',
                              color: on ? '#162660' : '#454F70',
                              boxShadow: on ? '0 1px 2px rgba(22,30,60,.12)' : 'none',
                              fontSize: '14px',
                              fontWeight: on ? 600 : 500,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </span>

                  {searching ? (
                    <span
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        fontSize: '14px',
                        color: '#454F70',
                      }}
                    >
                      <span
                        style={{
                          width: '20px',
                          height: '20px',
                          borderRadius: '999px',
                          border: '3px solid #E9E1D5',
                          borderTopColor: '#162660',
                          animation: 'zyro-printer-spin .8s linear infinite',
                        }}
                      />
                      Loading printer profiles…
                    </span>
                  ) : (
                    <>
                      {foundReceiptDevices.map((f) => {
                        const isCurrent =
                          receiptPrinter?.name.trim().toLowerCase() ===
                          f.name.trim().toLowerCase();
                        return (
                          <button
                            key={f.key}
                            type="button"
                            className="row"
                            disabled={saving}
                            onClick={() =>
                              void handleAssignReceiptPrinter({
                                name: f.name,
                                connectionType: f.connectionType,
                                width: f.width,
                                existingId: f.existingId,
                              })
                            }
                            style={{
                              minHeight: '56px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '12px',
                              padding: '6px 14px',
                              borderRadius: '12px',
                              border: isCurrent
                                ? '1.5px solid #162660'
                                : '1px solid #D9CFC0',
                              background: '#ffffff',
                              textAlign: 'left',
                              color: '#162660',
                            }}
                          >
                            <span
                              style={{
                                flex: 1,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '2px',
                              }}
                            >
                              <span style={{ fontSize: '15px', fontWeight: 600 }}>
                                {f.name}
                              </span>
                              <span style={{ fontSize: '13px', color: '#5B6585' }}>
                                {f.sub}
                              </span>
                            </span>
                            <span
                              style={{
                                fontSize: '14px',
                                fontWeight: 600,
                                color: '#2E46A0',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {isCurrent ? 'Assigned' : 'Assign'}
                            </span>
                          </button>
                        );
                      })}

                      {/* Inline custom printer entry so shops can save their own model name */}
                      <div
                        style={{
                          display: 'flex',
                          gap: '8px',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          paddingTop: '4px',
                        }}
                      >
                        <input
                          type="text"
                          value={customPrinterName}
                          maxLength={80}
                          onChange={(e) => setCustomPrinterName(e.target.value)}
                          placeholder="Or enter another printer model (e.g. Star TSP143)"
                          aria-label="Custom receipt printer model name"
                          style={{
                            flex: '1 1 220px',
                            minHeight: '42px',
                            padding: '8px 12px',
                            borderRadius: '10px',
                            border: '1px solid #D9CFC0',
                            background: '#ffffff',
                            color: '#162660',
                            fontSize: '14px',
                          }}
                        />
                        <button
                          type="button"
                          disabled={saving || customPrinterName.trim().length < 2}
                          onClick={() =>
                            void handleAssignReceiptPrinter({
                              name: customPrinterName,
                              connectionType: connectionTabToType(way),
                              width: paperWidth,
                            })
                          }
                          style={{
                            minHeight: '42px',
                            padding: '0 14px',
                            borderRadius: '10px',
                            border: '1px solid #162660',
                            background: '#162660',
                            color: '#ffffff',
                            fontSize: '14px',
                            fontWeight: 600,
                            opacity:
                              saving || customPrinterName.trim().length < 2 ? 0.5 : 1,
                          }}
                        >
                          Assign custom
                        </button>
                      </div>
                    </>
                  )}

                  <span style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="bs"
                      onClick={triggerSearchRefresh}
                      style={{
                        height: '44px',
                        padding: '0 14px',
                        border: '1px solid #D9CFC0',
                        borderRadius: '12px',
                        background: '#ffffff',
                        color: '#162660',
                        fontSize: '14px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <RefreshCw size={16} aria-hidden="true" />
                      <span>Refresh list</span>
                    </button>

                    <button
                      type="button"
                      className="bs"
                      onClick={closeChooseReceiptPrinter}
                      style={{
                        height: '44px',
                        padding: '0 14px',
                        border: '1px solid #D9CFC0',
                        borderRadius: '12px',
                        background: '#ffffff',
                        color: '#162660',
                        fontSize: '14px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Cancel
                    </button>

                    {receiptPrinter ? (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleRemoveReceiptPrinter()}
                        style={{
                          height: '44px',
                          padding: '0 14px',
                          border: '1px solid #F4B9B4',
                          borderRadius: '12px',
                          background: '#FDF0EF',
                          color: '#B42318',
                          fontSize: '14px',
                          marginLeft: 'auto',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        Remove assignment
                      </button>
                    ) : null}
                  </span>
                </div>
              ) : null}
            </section>

            {/* SECTION 3: Paper width */}
            <section
              aria-labelledby="pp-h"
              style={{
                background: '#ffffff',
                border: '1px solid #D9CFC0',
                borderRadius: '18px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '6px 10px',
                  padding: '12px 18px',
                  borderBottom: '1px solid #F6F0E7',
                }}
              >
                <h3
                  id="pp-h"
                  style={{ margin: 0, flex: 1, minWidth: '160px', fontSize: '15px' }}
                >
                  Paper width
                </h3>
                <div
                  role="tablist"
                  aria-label="Receipt paper"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '4px',
                    padding: '4px',
                    borderRadius: '14px',
                    background: '#ECE4D8',
                    alignSelf: 'flex-start',
                    maxWidth: '100%',
                    boxSizing: 'border-box',
                  }}
                >
                  {([80, 58] as const).map((w) => {
                    const on = paperWidth === w;
                    return (
                      <button
                        key={w}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        disabled={receiptBusy || saving || !canManage}
                        onClick={() => void handlePickPaperWidth(w)}
                        style={{
                          height: '40px',
                          padding: '0 16px',
                          border: 0,
                          borderRadius: '11px',
                          background: on ? '#ffffff' : 'transparent',
                          color: on ? '#162660' : '#454F70',
                          boxShadow: on ? '0 1px 2px rgba(22,30,60,.12)' : 'none',
                          fontSize: '14px',
                          fontWeight: on ? 600 : 500,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {w} mm
                      </button>
                    );
                  })}
                </div>
              </div>
              <p
                style={{
                  margin: 0,
                  padding: '12px 18px 14px',
                  fontSize: '14px',
                  color: '#454F70',
                }}
              >
                Match the actual roll and driver. For A4 receipts, use the Bill Book receipt
                archive.
              </p>
            </section>

            {/* SECTION 4: Barcode label printer */}
            <section
              aria-labelledby="lb-h"
              style={{
                background: '#ffffff',
                border: '1px solid #D9CFC0',
                borderRadius: '18px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px 10px',
                  padding: '12px 18px',
                  borderBottom: '1px solid #F6F0E7',
                  flexWrap: 'wrap',
                }}
              >
                <h3
                  id="lb-h"
                  style={{ margin: 0, flex: 1, minWidth: '160px', fontSize: '15px' }}
                >
                  Barcode label printer
                </h3>
                <span style={{ fontSize: '12px', fontWeight: 600, color: '#454F70' }}>
                  {labelBusy
                    ? 'Simulating'
                    : labelPrinter
                      ? 'Profile saved'
                      : 'Not assigned'}
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px 12px',
                  minHeight: '64px',
                  padding: '8px 18px',
                }}
              >
                <span
                  style={{
                    width: '40px',
                    height: '40px',
                    flex: 'none',
                    borderRadius: '12px',
                    background: '#F6F0E7',
                    color: '#454F70',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ScanBarcode size={18} aria-hidden="true" />
                </span>

                <span
                  style={{
                    flex: '1 1 170px',
                    minWidth: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                  }}
                >
                  <b style={{ fontSize: '15px', fontWeight: 600 }}>
                    {labelPrinter ? labelPrinter.name : 'No label printer assigned'}
                  </b>
                  <span style={{ fontSize: '13px', color: '#5B6585' }}>
                    {labelPrinter
                      ? `${formatConnectionLabel(labelPrinter.connectionType)} · Thermal label printer`
                      : 'Assign a label printer profile to run label tests'}
                  </span>
                </span>

                <button
                  type="button"
                  className="bs"
                  disabled={labelBusy || saving || !canManage}
                  onClick={() => void handleToggleLabelPrinter()}
                  style={{
                    height: '40px',
                    padding: '0 12px',
                    border: '1px solid #D9CFC0',
                    borderRadius: '12px',
                    background: '#ffffff',
                    color: '#162660',
                    fontSize: '13px',
                    fontWeight: 600,
                  }}
                >
                  {labelPrinter ? 'Remove profile' : 'Assign XP-365B'}
                </button>
              </div>

              <div
                style={{
                  padding: '12px 18px',
                  borderTop: '1px solid #F6F0E7',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#454F70' }}>
                  Sticker size
                </span>
                <div
                  role="tablist"
                  aria-label="Label size"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '4px',
                    padding: '4px',
                    borderRadius: '14px',
                    background: '#ECE4D8',
                    alignSelf: 'flex-start',
                    maxWidth: '100%',
                    boxSizing: 'border-box',
                  }}
                >
                  {(
                    [
                      ['38.1x25.4', '1.5 × 1 inch'],
                      ['38x25', '38 × 25 mm'],
                      ['50x30', '50 × 30 mm'],
                    ] as const
                  ).map(([val, label]) => {
                    const on = labelMedia === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        disabled={labelBusy || saving || !canManage}
                        onClick={() => void handleUpdateLabelMediaOrDpi({ mediaSize: val })}
                        style={{
                          height: '40px',
                          padding: '0 12px',
                          border: 0,
                          borderRadius: '11px',
                          background: on ? '#ffffff' : 'transparent',
                          color: on ? '#162660' : '#454F70',
                          boxShadow: on ? '0 1px 2px rgba(22,30,60,.12)' : 'none',
                          fontSize: '14px',
                          fontWeight: on ? 600 : 500,
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <span style={{ fontSize: '13px', color: '#5B6585' }}>
                  {labelMediaDisplay} · select the exact sticker dimensions.
                </span>

                <span style={{ fontSize: '13px', fontWeight: 600, color: '#454F70' }}>
                  Printer resolution (match driver)
                </span>
                <div
                  role="tablist"
                  aria-label="Label resolution"
                  style={{
                    display: 'flex',
                    gap: '4px',
                    padding: '4px',
                    borderRadius: '14px',
                    background: '#ECE4D8',
                    alignSelf: 'flex-start',
                  }}
                >
                  {([203, 300] as const).map((d) => {
                    const on = labelDpi === d;
                    return (
                      <button
                        key={d}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        disabled={labelBusy || saving || !canManage}
                        onClick={() => void handleUpdateLabelMediaOrDpi({ dpi: d })}
                        style={{
                          height: '40px',
                          padding: '0 14px',
                          border: 0,
                          borderRadius: '11px',
                          background: on ? '#ffffff' : 'transparent',
                          color: on ? '#162660' : '#454F70',
                          boxShadow: on ? '0 1px 2px rgba(22,30,60,.12)' : 'none',
                          fontSize: '14px',
                          fontWeight: on ? 600 : 500,
                        }}
                      >
                        {d} DPI
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="bs"
                  disabled={labelBusy || !labelPrinter}
                  onClick={() => handleDiagnostic('label', true)}
                  style={{
                    minHeight: '44px',
                    padding: '8px 14px',
                    border: '1px solid #D9CFC0',
                    borderRadius: '12px',
                    background: '#ffffff',
                    color: '#162660',
                    fontSize: '15px',
                    fontWeight: 600,
                    alignSelf: 'flex-start',
                    opacity: labelBusy || !labelPrinter ? 0.55 : 1,
                  }}
                >
                  Print label test
                </button>
              </div>
            </section>

            {/* SECTION 5: Test both printers */}
            <section
              aria-labelledby="pt-h"
              style={{
                background: '#ffffff',
                border: '1px solid #D9CFC0',
                borderRadius: '18px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  padding: '14px 18px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '10px',
                  alignItems: 'center',
                  borderBottom: '1px solid #F6F0E7',
                }}
              >
                <span
                  style={{
                    flex: '1 1 180px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                  }}
                >
                  <h3 id="pt-h" style={{ margin: 0, fontSize: '15px' }}>
                    Test both printers
                  </h3>
                  <span style={{ fontSize: '13px', color: '#5B6585', lineHeight: 1.5 }}>
                    Two software-only jobs; does not send physical output.
                  </span>
                </span>
                <button
                  type="button"
                  className="zyro-printer-primary-btn"
                  disabled={bothDisabled}
                  onClick={handleRunCombinedTest}
                  style={{
                    minHeight: '44px',
                    padding: '8px 14px',
                    border: 0,
                    borderRadius: '12px',
                    background: bothDisabled ? '#ECE4D8' : '#162660',
                    color: bothDisabled ? '#5B6585' : '#ffffff',
                    fontSize: '14px',
                  }}
                >
                  Run combined test
                </button>
              </div>

              {combinedTestRows.map((r) => (
                <div
                  key={r.key}
                  style={{
                    padding: '12px 18px',
                    borderBottom: '1px solid #F6F0E7',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: '6px 12px',
                  }}
                >
                  <span
                    style={{
                      flex: '1 1 180px',
                      minWidth: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '3px',
                    }}
                  >
                    <b style={{ fontSize: '14px', fontWeight: 600 }}>{r.title}</b>
                    <span
                      style={{
                        fontSize: '12px',
                        color: '#5B6585',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {r.detail}
                    </span>
                  </span>
                  <span
                    role="status"
                    style={{
                      padding: '5px 9px',
                      borderRadius: '999px',
                      background: r.bg,
                      color: r.fg,
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  >
                    {r.status}
                  </span>
                </div>
              ))}

              <p
                style={{
                  margin: 0,
                  padding: '12px 18px',
                  color: '#5B6585',
                  fontSize: '12px',
                  lineHeight: 1.55,
                }}
              >
                {!receiptPrinter || !labelPrinter
                  ? 'Assign both printer profiles before running the combined test.'
                  : 'Each test is a simulation; no sales, stock movements, physical print jobs or spooler confirmation. For physical testing use the separate printable test pages below.'}
              </p>
            </section>

            {/* SECTION 6: Receipt print activity */}
            <section
              style={{
                background: '#ffffff',
                border: '1px solid #D9CFC0',
                borderRadius: '18px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <h2 style={{ fontSize: '18px', margin: 0 }}>Receipt print activity</h2>
              <span style={{ fontSize: '13px', color: '#5B6585' }}>
                Last 20 receipt attempts. Browser printing requires inspecting paper before
                reprinting. Do not automatically resend.
              </span>

              {receiptPrintActivity.length > 0 ? (
                receiptPrintActivity.map((job) => {
                  const isBill =
                    job.documentType === 'receipt' || job.documentType === 'invoice';
                  return (
                    <div
                      key={job.id}
                      style={{
                        borderTop: '1px solid #E9E1D5',
                        paddingTop: '10px',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '8px',
                        alignItems: 'center',
                      }}
                    >
                      <div style={{ flex: 1, minWidth: '140px' }}>
                        <b style={{ fontWeight: 600 }}>
                          {job.referenceLabel} · {job.mediaSize}
                        </b>
                        <div style={{ fontSize: '12px', color: '#5B6585' }}>
                          {formatShortTime(job.createdAt)} · {job.id.slice(0, 8)}
                        </div>
                        <div style={{ fontSize: '13px', fontWeight: 500, marginTop: '2px' }}>
                          {formatActivityStatus(job.status)}
                        </div>
                      </div>

                      {isBill && onNavigate ? (
                        <button
                          type="button"
                          onClick={() => onNavigate('bills')}
                          style={{
                            minHeight: '44px',
                            padding: '8px 12px',
                            border: '1px solid #D9CFC0',
                            borderRadius: '9px',
                            background: '#ffffff',
                            color: '#162660',
                            fontWeight: 600,
                          }}
                        >
                          Review bill
                        </button>
                      ) : null}
                    </div>
                  );
                })
              ) : (
                <span style={{ fontSize: '13px', color: '#5B6585' }}>
                  No receipt print attempts yet.
                </span>
              )}
            </section>

            {/* SECTION 7: Print or download separate test documents */}
            <section
              style={{
                background: '#ffffff',
                border: '1px solid #D9CFC0',
                borderRadius: '18px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              <b style={{ fontWeight: 600 }}>Print or download separate test documents</b>
              <span style={{ fontSize: '13px', color: '#5B6585', lineHeight: 1.5 }}>
                Download either isolated test file as a fallback. Use Print receipt test or
                Print label test above to open the browser dialog. This is not automatic
                routing; no label or sale records change.
              </span>
              <button
                type="button"
                onClick={() => handleDiagnostic('receipt', false)}
                style={{
                  minHeight: '44px',
                  background: '#ffffff',
                  color: '#162660',
                  border: '1px solid #D9CFC0',
                  borderRadius: '10px',
                  fontWeight: 600,
                }}
              >
                Download receipt test page
              </button>
              <button
                type="button"
                onClick={() => handleDiagnostic('label', false)}
                style={{
                  minHeight: '44px',
                  background: '#ffffff',
                  color: '#162660',
                  border: '1px solid #D9CFC0',
                  borderRadius: '10px',
                  fontWeight: 600,
                }}
              >
                Download label test page
              </button>
            </section>
          </>
        )}

        {/* Sticky fallback toast */}
        {localToast ? (
          <div
            role="status"
            style={{
              position: 'sticky',
              bottom: '12px',
              alignSelf: 'center',
              zIndex: 5,
              minHeight: '48px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '0 16px',
              borderRadius: '14px',
              background: '#162660',
              color: '#ffffff',
              fontSize: '14px',
              boxShadow: '0 12px 28px rgba(12,20,50,.28)',
            }}
          >
            {localToast}
          </div>
        ) : null}
      </div>

      {/* Print Design Studio: Receipt Design */}
      <ReceiptDesignStudioDialog
        open={receiptStudioOpen}
        initialSettings={rcSettings}
        shop={{
          name: boot?.shop?.name || 'ZYRO Shop',
          branchName: boot?.shop?.branchName || 'Main branch',
          address: boot?.shop?.address || '',
          city: boot?.shop?.city || '',
          phone: boot?.shop?.phone || '',
          currency: boot?.shop?.currency || 'PKR',
        }}
        initialMedia={paperWidth}
        saving={studioSaving}
        onClose={() => setReceiptStudioOpen(false)}
        onSave={handleSaveReceiptDesign}
      />

      {/* Print Design Studio: Label Design (reused from Labels module) */}
      <LabelDesignStudioDialog
        open={labelStudioOpen}
        initialDesign={labelDesign}
        shopName={boot?.shop?.name || 'ZYRO Shop'}
        initialMedia={labelMedia}
        initialDpi={labelDpi}
        contextVariants={stockVariants}
        saving={studioSaving}
        onClose={() => setLabelStudioOpen(false)}
        onSave={handleSaveLabelDesign}
      />
    </div>
  );
}
