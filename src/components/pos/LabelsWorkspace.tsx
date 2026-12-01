'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Check,
  Download,
  History,
  Layers,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings2,
  Tag,
  Trash2,
  XCircle,
} from 'lucide-react';
import { stockApi } from '@/lib/stockApi';
import {
  printersApi,
  type LabelMediaSize,
  type LabelTemplateProfile,
  type PrintersBootstrapResponse,
} from '@/lib/printersApi';
import {
  downloadLabelSheet,
  printLabelsDirect,
  renderCode128BarsSvg,
  formatLabelAttributeLine,
  type LabelStickerData,
} from '@/lib/labelPrint';

export interface LabelsWorkspaceProps {
  size?: 'wide' | 'medium' | 'phone';
  onToast?: (msg: string) => void;
  onNavigate?: (page: string, opts?: Record<string, any>) => void;
}

interface QueueEntry {
  variantId: string;
  productId: string;
  productName: string;
  productType: string;
  sku: string;
  barcode: string;
  variantLabel: string;
  colorName: string | null;
  sizeName: string | null;
  price: number;
  salePrice: number | null;
  available: number;
  qty: number;
}

const MEDIA_SIZE_OPTIONS: Array<{ id: LabelMediaSize; label: string; w: number; h: number }> = [
  { id: '38x25', label: '38 × 25 mm (Thermal)', w: 38, h: 25 },
  { id: '38.1x25.4', label: '38.1 × 25.4 mm (1.5 × 1 in)', w: 38.1, h: 25.4 },
  { id: '50x25', label: '50 × 25 mm (Wide)', w: 50, h: 25 },
  { id: '50x30', label: '50 × 30 mm (Large)', w: 50, h: 30 },
  { id: 'A4', label: 'A4 Sheet (24-up stickers)', w: 210, h: 297 },
];

function StickerLiveCard({
  item,
  template,
}: {
  item: LabelStickerData;
  template: Partial<LabelTemplateProfile> & { mediaSize: LabelMediaSize };
}) {
  const code = (item.barcode || item.sku || '000000').trim();
  const attr = formatLabelAttributeLine(item, {
    showColor: template.showColor,
    showSize: template.showSize,
    showSku: template.showSku,
  });
  const hasSale =
    template.showSalePrice !== false &&
    item.salePrice != null &&
    Number(item.salePrice) > 0 &&
    Number(item.salePrice) < Number(item.price || 0);
  const priceDisplay = hasSale ? Number(item.salePrice) : Number(item.price || 0);

  return (
    <div
      style={{
        width: '214px',
        minHeight: '132px',
        padding: '9px 10px',
        borderRadius: '10px',
        background: '#FFFFFF',
        border: '1px dashed #8A8276',
        color: '#111111',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '4px',
        boxShadow: '0 2px 8px rgba(12,20,50,0.06)',
      }}
    >
      <div>
        {template.showShopName !== false ? (
          <div
            style={{
              fontSize: '10px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              textAlign: 'center',
              color: '#333333',
            }}
          >
            {item.shopName}
          </div>
        ) : null}
        <div
          style={{
            fontSize: '12px',
            fontWeight: 700,
            textAlign: 'center',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {item.productName}
        </div>
        {attr ? (
          <div
            style={{
              fontSize: '10.5px',
              color: '#444444',
              textAlign: 'center',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {attr}
          </div>
        ) : null}
      </div>

      <div style={{ height: '38px', width: '100%', overflow: 'hidden' }}>
        <img
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderCode128BarsSvg(code, 34, '100%'))}`}
          alt={`Barcode ${code}`}
          style={{ width: '100%', height: '38px', display: 'block' }}
        />
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: '6px',
        }}
      >
        <span style={{ fontFamily: 'monospace', fontSize: '10px', fontWeight: 700 }}>
          {template.showBarcodeText !== false ? code : ''}
        </span>
        {template.showPrice !== false ? (
          <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: '4px' }}>
            {hasSale ? (
              <span style={{ fontSize: '9.5px', textDecoration: 'line-through', color: '#666' }}>
                Rs {Number(item.price || 0).toLocaleString()}
              </span>
            ) : null}
            <span style={{ fontSize: '12.5px', fontWeight: 800 }}>
              Rs {priceDisplay.toLocaleString()}
            </span>
          </span>
        ) : null}
      </div>
    </div>
  );
}

export default function LabelsWorkspace({ size, onToast, onNavigate }: LabelsWorkspaceProps) {
  const isPhone = size === 'phone';
  const [tab, setTab] = useState<'pending' | 'generate' | 'templates' | 'history'>('pending');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [printBoot, setPrintBoot] = useState<PrintersBootstrapResponse | null>(null);
  const [batches, setBatches] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [barcodes, setBarcodes] = useState<any[]>([]);

  // Active template selection
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');

  // Generate Labels state
  const [prodSearch, setProdSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [batchNote, setBatchNote] = useState('');

  // Pending batch inspection
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);

  // Template editor form
  const [tplName, setTplName] = useState('');
  const [tplMedia, setTplMedia] = useState<LabelMediaSize>('38x25');
  const [tplDpi, setTplDpi] = useState<203 | 300>(203);
  const [tplMargins, setTplMargins] = useState('1');
  const [tplShowShop, setTplShowShop] = useState(true);
  const [tplShowSku, setTplShowSku] = useState(true);
  const [tplShowSize, setTplShowSize] = useState(true);
  const [tplShowColor, setTplShowColor] = useState(true);
  const [tplShowPrice, setTplShowPrice] = useState(true);
  const [tplShowSalePrice, setTplShowSalePrice] = useState(true);
  const [tplShowBarcodeText, setTplShowBarcodeText] = useState(true);
  const [tplIsDefault, setTplIsDefault] = useState(true);

  // Barcode assignment form
  const [bcProdId, setBcProdId] = useState('');
  const [bcVarId, setBcVarId] = useState('');
  const [bcCustomCode, setBcCustomCode] = useState('');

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
    const t = setTimeout(() => setLocalToast(null), 3200);
    return () => clearTimeout(t);
  }, [localToast]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [pRes, bRes, prodRes, bcRes] = await Promise.all([
      printersApi.getBootstrap(true),
      stockApi.listLabelBatches({ status: 'all' }),
      stockApi.listProducts({ status: 'active' }),
      stockApi.listBarcodes({}),
    ]);
    setLoading(false);

    if (pRes.ok && pRes.data) {
      setPrintBoot(pRes.data);
      setSelectedTemplateId((prev) => prev || pRes.data!.defaultLabelTemplate.id);
    }
    if (bRes.ok) {
      const list = bRes.data?.batches || [];
      setBatches(list);
      const firstPending = list.find((x: any) => x.remainingQty > 0 && x.status !== 'cancelled');
      setActiveBatchId((prev) => prev || firstPending?.id || null);
    } else {
      setError(bRes.error?.message || 'Could not load label batches.');
    }
    if (prodRes.ok) {
      const list = prodRes.data?.products || [];
      setProducts(list);
      if (list.length > 0) {
        setSelectedProductId((prev) => prev || list[0].id);
        setBcProdId((prev) => prev || list[0].id);
        setBcVarId((prev) => prev || list[0].variants?.[0]?.id || '');
      }
    }
    if (bcRes.ok) {
      setBarcodes(bcRes.data?.barcodes || []);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const shopName = printBoot?.shop?.name || 'ZYRO Shop';

  const activeTemplate: LabelTemplateProfile = useMemo(() => {
    const list = printBoot?.labelTemplates || [];
    const found = list.find((t) => t.id === selectedTemplateId);
    if (found) return found;
    if (printBoot?.defaultLabelTemplate) return printBoot.defaultLabelTemplate;
    return {
      id: 'default-38x25',
      name: 'Standard Retail Sticker (38 × 25 mm)',
      mediaSize: printBoot?.defaultLabelPrinter?.labelMediaSize || '38x25',
      labelWidthMm: 38,
      labelHeightMm: 25,
      dpi: printBoot?.defaultLabelPrinter?.dpi || 203,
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
      updatedAt: '',
    };
  }, [printBoot, selectedTemplateId]);

  const pendingBatches = useMemo(
    () => batches.filter((b) => b.remainingQty > 0 && b.status !== 'cancelled'),
    [batches]
  );
  const historyBatches = useMemo(
    () => batches.filter((b) => b.remainingQty === 0 || b.status === 'cancelled'),
    [batches]
  );
  const totalPendingStickers = useMemo(
    () => pendingBatches.reduce((sum, b) => sum + Number(b.remainingQty || 0), 0),
    [pendingBatches]
  );

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.sku || '').toLowerCase().includes(q) ||
        String(p.brand || '').toLowerCase().includes(q)
    );
  }, [products, prodSearch]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || filteredProducts[0] || null,
    [products, filteredProducts, selectedProductId]
  );

  const bcProduct = useMemo(
    () => products.find((p) => p.id === bcProdId) || null,
    [products, bcProdId]
  );

  const addVariantToQueue = (product: any, variant: any, qty = 1) => {
    const safeQty = Math.max(1, Math.min(200, Math.round(qty)));
    setQueue((prev) => {
      const idx = prev.findIndex((q) => q.variantId === variant.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: Math.min(200, next[idx].qty + safeQty) };
        return next;
      }
      return [
        ...prev,
        {
          variantId: variant.id,
          productId: product.id,
          productName: product.name,
          productType: product.productType || 'shoe',
          sku: variant.sku || product.sku || '',
          barcode: variant.barcode || variant.sku || product.sku || '',
          variantLabel: variant.variantName || '',
          colorName: variant.colourName || null,
          sizeName: variant.sizeName || null,
          price: Number(variant.sellingPrice ?? product.sellingPrice ?? 0),
          salePrice: variant.salePrice != null ? Number(variant.salePrice) : product.salePrice ?? null,
          available: Number(variant.available ?? 0),
          qty: safeQty,
        },
      ];
    });
  };

  const addAllProductVariantsToQueue = (product: any, matchAvailableStock: boolean) => {
    const vars = product.variants || [];
    for (const v of vars) {
      const qty = matchAvailableStock ? Number(v.available || 0) : 1;
      if (qty > 0) addVariantToQueue(product, v, qty);
    }
    notify(
      matchAvailableStock
        ? `Added in-stock variants of ${product.name} to queue.`
        : `Added 1 sticker per variant of ${product.name}.`
    );
  };

  const updateQueueQty = (variantId: string, nextQty: number) => {
    if (nextQty <= 0) {
      setQueue((prev) => prev.filter((q) => q.variantId !== variantId));
      return;
    }
    setQueue((prev) =>
      prev.map((q) => (q.variantId === variantId ? { ...q, qty: Math.min(200, nextQty) } : q))
    );
  };

  const buildBatchStickers = (batch: any, useRequested = false): LabelStickerData[] => {
    return (batch.items || [])
      .map((it: any) => {
        const qty = useRequested ? Number(it.requestedQty || 1) : Number(it.remainingQty || it.requestedQty || 1);
        const parts = String(it.variantLabel || '')
          .split('·')
          .map((s) => s.trim())
          .filter(Boolean);
        return {
          shopName,
          productName: it.productName || 'Product',
          sku: it.sku || '',
          barcode: it.barcode || it.sku || '000000',
          variantLabel: it.variantLabel || '',
          colorName: parts[0] || null,
          sizeName: parts[1] || null,
          price: Number(it.price || 0),
          salePrice: it.salePrice != null ? Number(it.salePrice) : null,
          quantity: Math.max(1, qty),
        };
      })
      .filter((s: LabelStickerData) => (s.quantity || 0) > 0);
  };

  const handlePrintBatch = (batch: any, isReprint = false) => {
    try {
      const stickers = buildBatchStickers(batch, isReprint);
      const msg = printLabelsDirect(stickers, activeTemplate, `Batch ${batch.batchNumber}`);
      notify(msg);
      const totalCopies = stickers.reduce((s, x) => s + (x.quantity || 1), 0);
      void printersApi.logPrintJob({
        printerId: printBoot?.defaultLabelPrinter?.id || null,
        documentType: 'label',
        referenceLabel: `Batch ${batch.batchNumber}${isReprint ? ' (Reprint)' : ''}`,
        mediaSize: activeTemplate.mediaSize,
        copies: totalCopies,
        labelBatchId: batch.id,
        status: 'dialog_opened',
      });
    } catch (err: any) {
      notify(err?.message || 'Could not open label print dialog.');
    }
  };

  const handleDownloadBatch = (batch: any) => {
    try {
      const stickers = buildBatchStickers(batch, false);
      const msg = downloadLabelSheet(stickers, activeTemplate, `Batch_${batch.batchNumber}`);
      notify(msg);
    } catch (err: any) {
      notify(err?.message || 'Could not download label sheet.');
    }
  };

  const handleBatchStatus = async (batchId: string, action: 'mark_printed' | 'mark_cancelled') => {
    setBusy(true);
    const res = await stockApi.updateLabelBatch(batchId, { action });
    setBusy(false);
    if (!res.ok) {
      notify(res.error?.message || 'Could not update batch status.');
      return;
    }
    notify(
      action === 'mark_printed'
        ? 'Batch marked as printed (inventory unchanged).'
        : 'Pending label batch cancelled.'
    );
    await loadAll();
  };

  const handleQueueAndPrint = async (printImmediately: boolean) => {
    if (queue.length === 0) {
      notify('Add at least one variant to your label queue first.');
      return;
    }
    setBusy(true);
    const res = await stockApi.createLabelBatch({
      sourceType: 'manual',
      mediaSize: activeTemplate.mediaSize,
      dpi: activeTemplate.dpi,
      notes: batchNote.trim() || undefined,
      items: queue.map((q) => ({ variantId: q.variantId, requestedQty: q.qty })),
    });
    setBusy(false);

    if (!res.ok || !res.data?.batch) {
      notify(res.error?.message || 'Could not create label batch.');
      return;
    }

    const created = res.data.batch;
    setQueue([]);
    setBatchNote('');
    await loadAll();
    setActiveBatchId(created.id);
    setTab('pending');

    if (printImmediately) {
      handlePrintBatch(created, false);
    } else {
      notify(`Queued label batch ${created.batchNumber}.`);
    }
  };

  const handleDirectPrintQueue = () => {
    if (queue.length === 0) {
      notify('Add at least one variant to print.');
      return;
    }
    try {
      const stickers: LabelStickerData[] = queue.map((q) => ({
        shopName,
        productName: q.productName,
        sku: q.sku,
        barcode: q.barcode,
        variantLabel: q.variantLabel,
        colorName: q.colorName,
        sizeName: q.sizeName,
        productType: q.productType,
        price: q.price,
        salePrice: q.salePrice,
        quantity: q.qty,
      }));
      const msg = printLabelsDirect(stickers, activeTemplate, 'Quick Label Print');
      notify(msg);
      void printersApi.logPrintJob({
        printerId: printBoot?.defaultLabelPrinter?.id || null,
        documentType: 'label',
        referenceLabel: `Quick Labels (${stickers.length} variant${stickers.length === 1 ? '' : 's'})`,
        mediaSize: activeTemplate.mediaSize,
        copies: stickers.reduce((s, x) => s + (x.quantity || 1), 0),
        status: 'dialog_opened',
      });
    } catch (err: any) {
      notify(err?.message || 'Could not print labels.');
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tplName.trim().length < 2) {
      notify('Enter a template name (at least 2 characters).');
      return;
    }
    const preset = MEDIA_SIZE_OPTIONS.find((m) => m.id === tplMedia) || MEDIA_SIZE_OPTIONS[0];
    setBusy(true);
    const res = await printersApi.createLabelTemplate({
      name: tplName.trim(),
      mediaSize: tplMedia,
      labelWidthMm: preset.w,
      labelHeightMm: preset.h,
      dpi: tplDpi,
      barcodeFormat: 'CODE128',
      marginsMm: Number(tplMargins || 1),
      showShopName: tplShowShop,
      showSku: tplShowSku,
      showSize: tplShowSize,
      showColor: tplShowColor,
      showPrice: tplShowPrice,
      showSalePrice: tplShowSalePrice,
      showBarcodeText: tplShowBarcodeText,
      isDefault: tplIsDefault,
    });
    setBusy(false);
    if (!res.ok || !res.data?.bootstrap) {
      notify(res.error?.message || 'Could not save label template.');
      return;
    }
    setPrintBoot(res.data.bootstrap);
    setSelectedTemplateId(res.data.bootstrap.defaultLabelTemplate.id);
    setTplName('');
    notify('Label template saved to database.');
  };

  const handleAssignBarcode = async () => {
    if (!bcVarId) {
      notify('Select a variant first.');
      return;
    }
    setBusy(true);
    const res = await stockApi.generateOrAssignBarcode({
      variantId: bcVarId,
      barcode: bcCustomCode.trim() || undefined,
      makePrimary: true,
    });
    setBusy(false);
    if (!res.ok) {
      notify(res.error?.message || 'Could not assign barcode.');
      return;
    }
    setBcCustomCode('');
    notify(`Assigned barcode ${res.data.barcode.barcode}`);
    await loadAll();
  };

  const sampleSticker: LabelStickerData = useMemo(() => {
    const firstQ = queue[0];
    if (firstQ) {
      return {
        shopName,
        productName: firstQ.productName,
        sku: firstQ.sku,
        barcode: firstQ.barcode,
        variantLabel: firstQ.variantLabel,
        colorName: firstQ.colorName,
        sizeName: firstQ.sizeName,
        productType: firstQ.productType,
        price: firstQ.price,
        salePrice: firstQ.salePrice,
      };
    }
    const p = products[0];
    const v = p?.variants?.[0];
    if (p && v) {
      return {
        shopName,
        productName: p.name,
        sku: v.sku || p.sku || '',
        barcode: v.barcode || v.sku || p.sku || '890123456789',
        variantLabel: v.variantName || '',
        colorName: v.colourName || null,
        sizeName: v.sizeName || null,
        productType: p.productType || 'shoe',
        price: Number(v.sellingPrice ?? p.sellingPrice ?? 0),
        salePrice: v.salePrice != null ? Number(v.salePrice) : null,
      };
    }
    return {
      shopName,
      productName: 'Classic Leather Loafer',
      sku: 'ART-1042-BLK-42',
      barcode: '891042000421',
      colorName: 'Black',
      sizeName: 'EU 42',
      productType: 'shoe',
      price: 4500,
      salePrice: null,
    };
  }, [queue, products, shopName]);

  const queueTotalStickers = useMemo(
    () => queue.reduce((s, q) => s + q.qty, 0),
    [queue]
  );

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
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: isPhone ? '20px' : '24px', fontWeight: 700 }}>
              Labels &amp; Barcodes
            </h1>
            <p style={{ margin: '2px 0 0', fontSize: '13.5px', color: '#5B6585' }}>
              Generate scannable Code-128 retail stickers directly from live Stock variants and print pending batches.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <select
              aria-label="Active label template"
              value={activeTemplate.id}
              onChange={(e) => setSelectedTemplateId(e.target.value)}
              style={{
                height: '38px',
                padding: '0 10px',
                borderRadius: '10px',
                border: '1px solid #D9CFC0',
                background: '#FFFFFF',
                color: '#162660',
                fontSize: '13px',
                fontWeight: 600,
                fontFamily: 'inherit',
              }}
            >
              {(printBoot?.labelTemplates || [activeTemplate]).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.mediaSize})
                </option>
              ))}
            </select>

            {onNavigate ? (
              <button
                type="button"
                onClick={() => onNavigate('printers')}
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
                <Printer size={14} />
                {printBoot?.defaultLabelPrinter?.name || 'Configure Label Printer'}
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => void loadAll()}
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
          </div>
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {(
            [
              ['pending', `Pending Batches (${totalPendingStickers})`, Layers],
              ['generate', `Generate Labels${queueTotalStickers ? ` (${queueTotalStickers})` : ''}`, Tag],
              ['templates', 'Templates & Barcodes', Settings2],
              ['history', `History (${historyBatches.length})`, History],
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
        <div style={{ maxWidth: '1120px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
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
                fontSize: '13.5px',
              }}
            >
              <AlertCircle size={17} /> {error}
            </div>
          ) : null}

          {loading ? (
            <div style={{ padding: '40px', textAlign: 'center', color: '#5B6585' }}>
              Loading Stock products, label batches, and printer settings…
            </div>
          ) : null}

          {/* TAB 1: PENDING BATCHES */}
          {!loading && tab === 'pending' ? (
            pendingBatches.length === 0 ? (
              <div
                style={{
                  padding: '38px 24px',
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
                <Tag size={30} color="#5B6585" />
                <div style={{ fontSize: '17px', fontWeight: 700 }}>
                  Zero pending label batches
                </div>
                <div style={{ fontSize: '13.5px', color: '#5B6585', maxWidth: '420px' }}>
                  Labels queued when receiving stock in the Stock module appear here automatically. You can also generate labels for any product right now.
                </div>
                <button
                  type="button"
                  onClick={() => setTab('generate')}
                  style={{
                    marginTop: '4px',
                    height: '42px',
                    padding: '0 18px',
                    borderRadius: '12px',
                    border: 0,
                    background: '#162660',
                    color: '#FFFFFF',
                    fontSize: '14px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  + Generate Labels from Stock
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {pendingBatches.map((batch) => {
                  const expanded = activeBatchId === batch.id;
                  const stickers = buildBatchStickers(batch, false);
                  return (
                    <div
                      key={batch.id}
                      style={{
                        background: '#FFFFFF',
                        borderRadius: '16px',
                        border: expanded ? '2px solid #162660' : '1px solid #E9E1D5',
                        padding: '16px 18px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '12px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span className="num" style={{ fontSize: '16px', fontWeight: 700 }}>
                              {batch.batchNumber}
                            </span>
                            <span
                              style={{
                                fontSize: '12px',
                                fontWeight: 700,
                                padding: '2px 9px',
                                borderRadius: '999px',
                                background: '#FEF3C7',
                                color: '#92400E',
                              }}
                            >
                              {batch.remainingQty} stickers pending
                            </span>
                            <span
                              style={{
                                fontSize: '12px',
                                color: '#5B6585',
                                background: '#F6F0E7',
                                padding: '2px 8px',
                                borderRadius: '8px',
                              }}
                            >
                              Source: {batch.sourceType}
                            </span>
                          </div>
                          <div style={{ fontSize: '12.5px', color: '#5B6585', marginTop: '3px' }}>
                            Queued {new Date(batch.createdAt).toLocaleString()}
                            {batch.notes ? ` · ${batch.notes}` : ''}
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => setActiveBatchId(expanded ? null : batch.id)}
                            style={{
                              height: '36px',
                              padding: '0 12px',
                              borderRadius: '9px',
                              border: '1px solid #D9CFC0',
                              background: '#FAF6F0',
                              color: '#162660',
                              fontSize: '13px',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {expanded ? 'Hide Preview' : 'Preview Stickers'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintBatch(batch, false)}
                            style={{
                              height: '36px',
                              padding: '0 13px',
                              borderRadius: '9px',
                              border: 0,
                              background: '#162660',
                              color: '#FFFFFF',
                              fontSize: '13px',
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              cursor: 'pointer',
                            }}
                          >
                            <Printer size={14} /> Print ({activeTemplate.mediaSize})
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadBatch(batch)}
                            style={{
                              height: '36px',
                              padding: '0 12px',
                              borderRadius: '9px',
                              border: '1px solid #D9CFC0',
                              background: '#FFFFFF',
                              color: '#162660',
                              fontSize: '13px',
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              cursor: 'pointer',
                            }}
                          >
                            <Download size={14} /> Sheet
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleBatchStatus(batch.id, 'mark_printed')}
                            style={{
                              height: '36px',
                              padding: '0 12px',
                              borderRadius: '9px',
                              border: '1px solid #14532D',
                              background: '#E8F6EE',
                              color: '#14532D',
                              fontSize: '13px',
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              cursor: 'pointer',
                            }}
                          >
                            <Check size={14} /> Mark Printed
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleBatchStatus(batch.id, 'mark_cancelled')}
                            style={{
                              height: '36px',
                              padding: '0 10px',
                              borderRadius: '9px',
                              border: '1px solid #F4B9B4',
                              background: '#FDF0EF',
                              color: '#B42318',
                              fontSize: '12.5px',
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              cursor: 'pointer',
                            }}
                          >
                            <XCircle size={14} /> Cancel
                          </button>
                        </div>
                      </div>

                      {/* Batch Variant Chips */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {(batch.items || []).map((it: any) => (
                          <span
                            key={it.id}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '8px',
                              background: '#FAF6F0',
                              border: '1px solid #E9E1D5',
                              fontSize: '12.5px',
                            }}
                          >
                            <b>{it.productName}</b>
                            {it.variantLabel ? ` (${it.variantLabel})` : ''} ·{' '}
                            <b>×{it.remainingQty}</b> ·{' '}
                            <span style={{ fontFamily: 'monospace', color: '#5B6585' }}>{it.barcode}</span>
                          </span>
                        ))}
                      </div>

                      {/* Live Code-128 Sticker Preview */}
                      {expanded ? (
                        <div
                          style={{
                            padding: '14px',
                            borderRadius: '12px',
                            background: '#FAF6F0',
                            border: '1px solid #E9E1D5',
                          }}
                        >
                          <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#5B6585', marginBottom: '10px' }}>
                            Live Barcode Preview — Template: {activeTemplate.name} ({activeTemplate.mediaSize}, {activeTemplate.dpi} DPI)
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                            {stickers.slice(0, 8).map((st, idx) => (
                              <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'center' }}>
                                <StickerLiveCard item={st} template={activeTemplate} />
                                <span style={{ fontSize: '11.5px', fontWeight: 600, color: '#5B6585' }}>
                                  Qty: {st.quantity} sticker{(st.quantity || 1) === 1 ? '' : 's'}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )
          ) : null}

          {/* TAB 2: GENERATE LABELS FROM STOCK */}
          {!loading && tab === 'generate' ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isPhone ? '1fr' : '1.25fr 1fr',
                gap: '16px',
                alignItems: 'start',
              }}
            >
              {/* Left: Stock Product & Variant Selector */}
              <div
                style={{
                  background: '#FFFFFF',
                  borderRadius: '16px',
                  border: '1px solid #E9E1D5',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div style={{ fontSize: '15px', fontWeight: 700 }}>
                  1. Select Products &amp; Variants from Stock
                </div>

                <div
                  style={{
                    height: '40px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '0 10px',
                  }}
                >
                  <Search size={15} color="#5B6585" />
                  <input
                    type="search"
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    placeholder="Filter Stock products by name, SKU, or brand…"
                    style={{
                      flex: 1,
                      border: 0,
                      outline: 0,
                      background: 'transparent',
                      fontSize: '14px',
                      color: '#162660',
                      fontFamily: 'inherit',
                    }}
                  />
                </div>

                {filteredProducts.length === 0 ? (
                  <div style={{ padding: '20px', textAlign: 'center', color: '#5B6585', fontSize: '13.5px' }}>
                    No active Stock products found. Add products in the Stock module first.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div
                      style={{
                        display: 'flex',
                        gap: '6px',
                        overflowX: 'auto',
                        paddingBottom: '4px',
                      }}
                    >
                      {filteredProducts.slice(0, 24).map((p) => {
                        const active = selectedProduct?.id === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedProductId(p.id)}
                            style={{
                              flex: 'none',
                              padding: '8px 12px',
                              borderRadius: '10px',
                              border: active ? '2px solid #162660' : '1px solid #E9E1D5',
                              background: active ? '#EEF5FE' : '#FAF6F0',
                              color: '#162660',
                              textAlign: 'left',
                              cursor: 'pointer',
                            }}
                          >
                            <div style={{ fontSize: '13px', fontWeight: 700 }}>{p.name}</div>
                            <div style={{ fontSize: '11.5px', color: '#5B6585' }}>
                              {p.sku} · {p.variants?.length || 0} var · Rs {Number(p.sellingPrice || 0).toLocaleString()}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {selectedProduct ? (
                      <div
                        style={{
                          borderRadius: '12px',
                          border: '1px solid #E9E1D5',
                          background: '#FAF6F0',
                          padding: '12px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                          <div>
                            <div style={{ fontSize: '15px', fontWeight: 700 }}>{selectedProduct.name}</div>
                            <div style={{ fontSize: '12px', color: '#5B6585' }}>
                              SKU: {selectedProduct.sku} · Price: Rs {Number(selectedProduct.sellingPrice || 0).toLocaleString()}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={() => addAllProductVariantsToQueue(selectedProduct, false)}
                              style={{
                                height: '32px',
                                padding: '0 10px',
                                borderRadius: '8px',
                                border: '1px solid #D9CFC0',
                                background: '#FFFFFF',
                                color: '#162660',
                                fontSize: '12px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              +1 Each Variant
                            </button>
                            <button
                              type="button"
                              onClick={() => addAllProductVariantsToQueue(selectedProduct, true)}
                              style={{
                                height: '32px',
                                padding: '0 10px',
                                borderRadius: '8px',
                                border: 0,
                                background: '#162660',
                                color: '#FFFFFF',
                                fontSize: '12px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              + Match Stock Qty
                            </button>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '340px', overflowY: 'auto' }}>
                          {(selectedProduct.variants || []).map((v: any) => (
                            <div
                              key={v.id}
                              style={{
                                padding: '9px 11px',
                                borderRadius: '10px',
                                background: '#FFFFFF',
                                border: '1px solid #E9E1D5',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '10px',
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: '13.5px', fontWeight: 700 }}>
                                  {v.variantName || [v.colourName, v.sizeName].filter(Boolean).join(' · ') || 'Standard'}
                                </div>
                                <div style={{ fontSize: '12px', color: '#5B6585' }}>
                                  <span style={{ fontFamily: 'monospace' }}>{v.barcode || v.sku}</span> · In stock:{' '}
                                  <b>{v.available ?? 0}</b> · Rs{' '}
                                  {Number(v.salePrice ?? v.sellingPrice ?? selectedProduct.sellingPrice ?? 0).toLocaleString()}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => addVariantToQueue(selectedProduct, v, 1)}
                                style={{
                                  height: '32px',
                                  padding: '0 11px',
                                  borderRadius: '8px',
                                  border: '1px solid #162660',
                                  background: '#EEF5FE',
                                  color: '#162660',
                                  fontSize: '12.5px',
                                  fontWeight: 700,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  cursor: 'pointer',
                                }}
                              >
                                <Plus size={14} /> Add
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              {/* Right: Print Queue & Live Preview */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div
                  style={{
                    background: '#FFFFFF',
                    borderRadius: '16px',
                    border: '1px solid #E9E1D5',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '15px', fontWeight: 700 }}>
                      2. Print Queue ({queueTotalStickers} sticker{queueTotalStickers === 1 ? '' : 's'})
                    </span>
                    {queue.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setQueue([])}
                        style={{
                          border: 0,
                          background: 'transparent',
                          color: '#B42318',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Clear Queue
                      </button>
                    ) : null}
                  </div>

                  {queue.length === 0 ? (
                    <div
                      style={{
                        padding: '22px 14px',
                        borderRadius: '12px',
                        border: '1px dashed #D9CFC0',
                        textAlign: 'center',
                        fontSize: '13px',
                        color: '#5B6585',
                      }}
                    >
                      Add variants from the left panel to prepare a sticker batch.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '240px', overflowY: 'auto' }}>
                      {queue.map((q) => (
                        <div
                          key={q.variantId}
                          style={{
                            padding: '8px 10px',
                            borderRadius: '10px',
                            background: '#FAF6F0',
                            border: '1px solid #E9E1D5',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: '13px', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {q.productName}
                            </div>
                            <div style={{ fontSize: '11.5px', color: '#5B6585' }}>
                              {q.variantLabel || 'Standard'} · {q.barcode}
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <input
                              type="number"
                              min={1}
                              max={200}
                              aria-label={`Quantity for ${q.productName}`}
                              value={q.qty}
                              onChange={(e) => updateQueueQty(q.variantId, parseInt(e.target.value || '1', 10) || 1)}
                              style={{
                                width: '62px',
                                height: '32px',
                                textAlign: 'center',
                                borderRadius: '8px',
                                border: '1px solid #D9CFC0',
                                fontSize: '13px',
                                fontWeight: 700,
                                color: '#162660',
                              }}
                            />
                            <button
                              type="button"
                              aria-label="Remove from queue"
                              onClick={() => updateQueueQty(q.variantId, 0)}
                              style={{
                                width: '30px',
                                height: '30px',
                                borderRadius: '8px',
                                border: 0,
                                background: '#FDF0EF',
                                color: '#B42318',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <input
                    type="text"
                    value={batchNote}
                    onChange={(e) => setBatchNote(e.target.value)}
                    placeholder="Optional batch note (e.g., Shelf reprint or new display)"
                    style={{
                      height: '38px',
                      padding: '0 11px',
                      borderRadius: '10px',
                      border: '1px solid #D9CFC0',
                      fontSize: '13px',
                      color: '#162660',
                      fontFamily: 'inherit',
                    }}
                  />

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      disabled={busy || queue.length === 0}
                      onClick={() => void handleQueueAndPrint(true)}
                      style={{
                        flex: 1,
                        height: '42px',
                        padding: '0 14px',
                        borderRadius: '11px',
                        border: 0,
                        background: '#162660',
                        color: '#FFFFFF',
                        fontSize: '13.5px',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        cursor: queue.length === 0 ? 'not-allowed' : 'pointer',
                        opacity: queue.length === 0 ? 0.55 : 1,
                      }}
                    >
                      <Printer size={15} /> Save Batch &amp; Print
                    </button>
                    <button
                      type="button"
                      disabled={busy || queue.length === 0}
                      onClick={handleDirectPrintQueue}
                      style={{
                        height: '42px',
                        padding: '0 13px',
                        borderRadius: '11px',
                        border: '1px solid #D9CFC0',
                        background: '#FFFFFF',
                        color: '#162660',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: queue.length === 0 ? 'not-allowed' : 'pointer',
                        opacity: queue.length === 0 ? 0.55 : 1,
                      }}
                    >
                      Quick Print
                    </button>
                  </div>
                </div>

                {/* Live Sticker Preview Card */}
                <div
                  style={{
                    background: '#FFFFFF',
                    borderRadius: '16px',
                    border: '1px solid #E9E1D5',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                    <b>Live Sticker Preview</b>
                    <span style={{ color: '#5B6585' }}>
                      {activeTemplate.mediaSize} · {activeTemplate.dpi} DPI
                    </span>
                  </div>
                  <StickerLiveCard item={sampleSticker} template={activeTemplate} />
                  <div style={{ fontSize: '12px', color: '#5B6585', textAlign: 'center' }}>
                    Printing labels updates batch tracking only and never alters Stock quantities.
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* TAB 3: TEMPLATES & BARCODES */}
          {!loading && tab === 'templates' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isPhone ? '1fr' : '1.1fr 1fr',
                  gap: '16px',
                  alignItems: 'start',
                }}
              >
                {/* Create Template Form */}
                <form
                  onSubmit={handleSaveTemplate}
                  style={{
                    background: '#FFFFFF',
                    borderRadius: '16px',
                    border: '1px solid #E9E1D5',
                    padding: '18px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>
                    Create Label Layout Template
                  </h2>

                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                      Template Name
                    </label>
                    <input
                      type="text"
                      required
                      value={tplName}
                      onChange={(e) => setTplName(e.target.value)}
                      placeholder="e.g., Shoe Box Sticker 50×30"
                      style={{
                        width: '100%',
                        height: '40px',
                        padding: '0 11px',
                        borderRadius: '10px',
                        border: '1px solid #D9CFC0',
                        fontSize: '14px',
                        color: '#162660',
                        fontFamily: 'inherit',
                      }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px 90px', gap: '8px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                        Sticker Size / Sheet
                      </label>
                      <select
                        value={tplMedia}
                        onChange={(e) => setTplMedia(e.target.value as LabelMediaSize)}
                        style={{
                          width: '100%',
                          height: '40px',
                          padding: '0 9px',
                          borderRadius: '10px',
                          border: '1px solid #D9CFC0',
                          background: '#FFFFFF',
                          fontSize: '13px',
                          color: '#162660',
                          fontFamily: 'inherit',
                        }}
                      >
                        {MEDIA_SIZE_OPTIONS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                        DPI
                      </label>
                      <select
                        value={tplDpi}
                        onChange={(e) => setTplDpi(Number(e.target.value) === 300 ? 300 : 203)}
                        style={{
                          width: '100%',
                          height: '40px',
                          padding: '0 9px',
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
                    <div>
                      <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '4px' }}>
                        Margin (mm)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={8}
                        step="0.5"
                        value={tplMargins}
                        onChange={(e) => setTplMargins(e.target.value)}
                        style={{
                          width: '100%',
                          height: '40px',
                          padding: '0 9px',
                          borderRadius: '10px',
                          border: '1px solid #D9CFC0',
                          fontSize: '13px',
                          color: '#162660',
                        }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '13px' }}>
                    {(
                      [
                        ['Shop Name', tplShowShop, setTplShowShop],
                        ['SKU Code', tplShowSku, setTplShowSku],
                        ['Size', tplShowSize, setTplShowSize],
                        ['Color', tplShowColor, setTplShowColor],
                        ['Selling Price', tplShowPrice, setTplShowPrice],
                        ['Sale / Offer Price', tplShowSalePrice, setTplShowSalePrice],
                        ['Barcode Number Text', tplShowBarcodeText, setTplShowBarcodeText],
                        ['Set as Default Template', tplIsDefault, setTplIsDefault],
                      ] as Array<[string, boolean, (v: boolean) => void]>
                    ).map(([label, checked, setter]) => (
                      <label
                        key={label}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '6px 9px',
                          borderRadius: '9px',
                          background: '#FAF6F0',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => setter(e.target.checked)}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'center', padding: '6px 0' }}>
                    <StickerLiveCard
                      item={sampleSticker}
                      template={{
                        mediaSize: tplMedia,
                        dpi: tplDpi,
                        showShopName: tplShowShop,
                        showSku: tplShowSku,
                        showSize: tplShowSize,
                        showColor: tplShowColor,
                        showPrice: tplShowPrice,
                        showSalePrice: tplShowSalePrice,
                        showBarcodeText: tplShowBarcodeText,
                      }}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    style={{
                      height: '42px',
                      borderRadius: '11px',
                      border: 0,
                      background: '#162660',
                      color: '#FFFFFF',
                      fontSize: '14px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {busy ? 'Saving…' : 'Save Label Template'}
                  </button>
                </form>

                {/* Saved Templates + Barcode Assignment */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div
                    style={{
                      background: '#FFFFFF',
                      borderRadius: '16px',
                      border: '1px solid #E9E1D5',
                      padding: '16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>
                      Saved Templates ({printBoot?.labelTemplates.length || 0})
                    </h3>
                    {(printBoot?.labelTemplates || []).map((tpl) => (
                      <div
                        key={tpl.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '12px',
                          background: tpl.id === activeTemplate.id ? '#EEF5FE' : '#FAF6F0',
                          border: tpl.id === activeTemplate.id ? '1.5px solid #162660' : '1px solid #E9E1D5',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '14px', fontWeight: 700 }}>
                            {tpl.name}{' '}
                            {tpl.isDefault ? (
                              <span
                                style={{
                                  fontSize: '11px',
                                  padding: '2px 7px',
                                  borderRadius: '999px',
                                  background: '#D0E6FD',
                                  color: '#162660',
                                }}
                              >
                                Default
                              </span>
                            ) : null}
                          </div>
                          <div style={{ fontSize: '12px', color: '#5B6585' }}>
                            {tpl.mediaSize} · {tpl.dpi} DPI · Code-128
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button
                            type="button"
                            onClick={() => setSelectedTemplateId(tpl.id)}
                            style={{
                              height: '30px',
                              padding: '0 10px',
                              borderRadius: '8px',
                              border: '1px solid #D9CFC0',
                              background: '#FFFFFF',
                              color: '#162660',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            Use
                          </button>
                          {!tpl.id.startsWith('default-') ? (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await printersApi.deleteLabelTemplate(tpl.id);
                                if (res.ok && res.data?.bootstrap) {
                                  setPrintBoot(res.data.bootstrap);
                                  notify('Template removed.');
                                }
                              }}
                              style={{
                                height: '30px',
                                width: '30px',
                                borderRadius: '8px',
                                border: 0,
                                background: '#FDF0EF',
                                color: '#B42318',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Assign / Generate Barcode */}
                  <div
                    style={{
                      background: '#FFFFFF',
                      borderRadius: '16px',
                      border: '1px solid #E9E1D5',
                      padding: '16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>
                      Assign / Auto-Generate Variant Barcode
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                      <select
                        value={bcProdId}
                        onChange={(e) => {
                          setBcProdId(e.target.value);
                          const p = products.find((x) => x.id === e.target.value);
                          setBcVarId(p?.variants?.[0]?.id || '');
                        }}
                        style={{
                          height: '38px',
                          padding: '0 9px',
                          borderRadius: '9px',
                          border: '1px solid #D9CFC0',
                          background: '#FFFFFF',
                          fontSize: '13px',
                          color: '#162660',
                        }}
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.sku})
                          </option>
                        ))}
                      </select>
                      <select
                        value={bcVarId}
                        onChange={(e) => setBcVarId(e.target.value)}
                        style={{
                          height: '38px',
                          padding: '0 9px',
                          borderRadius: '9px',
                          border: '1px solid #D9CFC0',
                          background: '#FFFFFF',
                          fontSize: '13px',
                          color: '#162660',
                        }}
                      >
                        {(bcProduct?.variants || []).map((v: any) => (
                          <option key={v.id} value={v.id}>
                            {v.variantName || v.sku}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        type="text"
                        value={bcCustomCode}
                        onChange={(e) => setBcCustomCode(e.target.value)}
                        placeholder="Leave blank to auto-generate unique Code-128"
                        style={{
                          flex: 1,
                          height: '38px',
                          padding: '0 10px',
                          borderRadius: '9px',
                          border: '1px solid #D9CFC0',
                          fontSize: '13px',
                          color: '#162660',
                        }}
                      />
                      <button
                        type="button"
                        disabled={busy || !bcVarId}
                        onClick={() => void handleAssignBarcode()}
                        style={{
                          height: '38px',
                          padding: '0 14px',
                          borderRadius: '9px',
                          border: 0,
                          background: '#162660',
                          color: '#FFFFFF',
                          fontSize: '13px',
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          cursor: 'pointer',
                        }}
                      >
                        <Barcode size={15} /> Assign
                      </button>
                    </div>
                    <div style={{ fontSize: '12px', color: '#5B6585' }}>
                      Active barcodes stored in database: <b>{barcodes.length}</b>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* TAB 4: PRINT HISTORY */}
          {!loading && tab === 'history' ? (
            historyBatches.length === 0 ? (
              <div
                style={{
                  padding: '32px',
                  borderRadius: '16px',
                  background: '#FFFFFF',
                  border: '1px dashed #C8BCAA',
                  textAlign: 'center',
                  color: '#5B6585',
                }}
              >
                No completed or cancelled label batches yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {historyBatches.map((b) => (
                  <div
                    key={b.id}
                    style={{
                      padding: '14px 16px',
                      borderRadius: '14px',
                      background: '#FFFFFF',
                      border: '1px solid #E9E1D5',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <b>{b.batchNumber}</b>
                        <span
                          style={{
                            fontSize: '11.5px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            background: b.status === 'printed' ? '#E8F6EE' : '#FDF0EF',
                            color: b.status === 'printed' ? '#14532D' : '#B42318',
                          }}
                        >
                          {b.status === 'printed' ? `Printed (${b.printedQty})` : 'Cancelled'}
                        </span>
                      </div>
                      <div style={{ fontSize: '12.5px', color: '#5B6585', marginTop: '3px' }}>
                        {b.mediaSize} mm · {b.dpi} DPI · {new Date(b.printedAt || b.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePrintBatch(b, true)}
                      style={{
                        height: '36px',
                        padding: '0 13px',
                        borderRadius: '9px',
                        border: '1px solid #D9CFC0',
                        background: '#FAF6F0',
                        color: '#162660',
                        fontSize: '13px',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        cursor: 'pointer',
                      }}
                    >
                      <Printer size={14} /> Reprint Batch
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : null}
        </div>
      </div>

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
              padding: '8px 16px',
              borderRadius: '12px',
              background: '#162660',
              color: '#FFFFFF',
              fontSize: '13.5px',
              fontWeight: 600,
              boxShadow: '0 12px 28px rgba(12,20,50,0.28)',
            }}
          >
            {localToast}
          </span>
        </div>
      ) : null}
    </div>
  );
}
