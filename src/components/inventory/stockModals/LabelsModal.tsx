'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Printer, Check, XCircle, Plus, Barcode, Download } from 'lucide-react';
import { stockApi } from '@/lib/stockApi';
import {
  loadRuntimePrintConfig,
  printersApi,
  type LabelMediaSize,
  type LabelTemplateProfile,
} from '@/lib/printersApi';
import {
  downloadLabelSheet,
  printLabelsDirect,
  renderCode128BarsSvg,
  type LabelStickerData,
} from '@/lib/labelPrint';
import {
  StockModalShell,
  dangerBtnStyle,
  modalInputStyle,
  modalLabelStyle,
  primaryBtnStyle,
  secondaryBtnStyle,
} from './StockModalShell';

interface LabelsModalProps {
  open: boolean;
  initialTab: 'pending' | 'barcodes' | 'new_batch';
  products: any[];
  initialProductId?: string | null;
  branchId?: string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: (msg?: string) => void;
}

export function LabelsModal({
  open,
  initialTab,
  products,
  initialProductId,
  branchId,
  canWrite,
  onClose,
  onChanged,
}: LabelsModalProps) {
  const [tab, setTab] = useState<'pending' | 'barcodes' | 'new_batch'>(initialTab);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batches, setBatches] = useState<any[]>([]);
  const [barcodes, setBarcodes] = useState<any[]>([]);
  const [bcSearch, setBcSearch] = useState('');

  // Assign/generate barcode form
  const [bcProdId, setBcProdId] = useState('');
  const [bcVarId, setBcVarId] = useState('');
  const [customBarcode, setCustomBarcode] = useState('');

  // Create manual batch form
  const [batchProdId, setBatchProdId] = useState('');
  const [batchVarId, setBatchVarId] = useState('');
  const [batchQty, setBatchQty] = useState('4');
  const [batchNotes, setBatchNotes] = useState('');
  const [batchLines, setBatchLines] = useState<Array<{ variantId: string; label: string; qty: number }>>([]);
  const [previewBatch, setPreviewBatch] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [shopName, setShopName] = useState('ZYRO Retail');
  const [labelTemplate, setLabelTemplate] = useState<Partial<LabelTemplateProfile> & { mediaSize: LabelMediaSize }>({
    mediaSize: '38x25',
    showShopName: true,
    showSku: true,
    showSize: true,
    showColor: true,
    showPrice: true,
    showSalePrice: true,
    showBarcodeText: true,
  });
  const [defaultLabelPrinterId, setDefaultLabelPrinterId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [bRes, bcRes, printCfg] = await Promise.all([
      stockApi.listLabelBatches({ status: 'all' }),
      stockApi.listBarcodes({ q: bcSearch }),
      loadRuntimePrintConfig(),
    ]);
    setLoading(false);
    if (bRes.ok) setBatches(bRes.data.batches || []);
    if (bcRes.ok) setBarcodes(bcRes.data.barcodes || []);
    if (printCfg) {
      if (printCfg.shop?.name) setShopName(printCfg.shop.name);
      if (printCfg.defaultLabelTemplate) setLabelTemplate(printCfg.defaultLabelTemplate);
      setDefaultLabelPrinterId(printCfg.defaultLabelPrinter?.id || null);
    }
  }, [bcSearch]);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setPreviewBatch(null);
    void loadData();

    const defaultProd =
      (initialProductId ? products.find((p) => p.id === initialProductId) : null) || products[0];
    if (defaultProd) {
      setBcProdId(defaultProd.id);
      setBatchProdId(defaultProd.id);
      const fv = defaultProd.variants?.[0];
      if (fv) {
        setBcVarId(fv.id);
        setBatchVarId(fv.id);
      }
      if (initialProductId && initialTab === 'new_batch') {
        setBatchLines(
          (defaultProd.variants || [])
            .filter((v: any) => v.available > 0)
            .slice(0, 12)
            .map((v: any) => ({
              variantId: v.id,
              label: `${defaultProd.name} · ${v.variantName}`,
              qty: v.available,
            }))
        );
      }
    }
  }, [open, initialTab, initialProductId, products, loadData]);

  const bcProd = useMemo(() => products.find((p) => p.id === bcProdId), [products, bcProdId]);
  const batchProd = useMemo(() => products.find((p) => p.id === batchProdId), [products, batchProdId]);

  const pendingBatches = useMemo(
    () => batches.filter((b) => b.remainingQty > 0 && b.status !== 'cancelled'),
    [batches]
  );

  const handleAssignBarcode = async () => {
    setError(null);
    if (!bcVarId) {
      setError('Select a variant first.');
      return;
    }
    setSaving(true);
    const res = await stockApi.generateOrAssignBarcode({
      variantId: bcVarId,
      barcode: customBarcode.trim() || undefined,
      makePrimary: true,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not assign barcode.');
      return;
    }
    setCustomBarcode('');
    await loadData();
    onChanged(`Assigned barcode ${res.data.barcode.barcode}`);
  };

  const addBatchLine = () => {
    if (!batchProd || !batchVarId) return;
    const v = (batchProd.variants || []).find((x: any) => x.id === batchVarId);
    if (!v) return;
    const qty = Math.max(1, parseInt(batchQty || '1', 10) || 1);
    setBatchLines((prev) => {
      const idx = prev.findIndex((l) => l.variantId === v.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + qty };
        return next;
      }
      return [...prev, { variantId: v.id, label: `${batchProd.name} · ${v.variantName}`, qty }];
    });
  };

  const handleCreateBatch = async () => {
    setError(null);
    if (batchLines.length === 0) {
      setError('Add at least one variant to the label batch.');
      return;
    }
    setSaving(true);
    const res = await stockApi.createLabelBatch(
      {
        sourceType: 'manual',
        notes: batchNotes.trim() || undefined,
        items: batchLines.map((l) => ({ variantId: l.variantId, requestedQty: l.qty })),
      },
      branchId
    );
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not create label batch.');
      return;
    }
    setBatchLines([]);
    setBatchNotes('');
    setTab('pending');
    await loadData();
    onChanged(`Queued label batch ${res.data.batch.batchNumber}`);
  };

  const handleBatchAction = async (batchId: string, action: 'mark_printed' | 'mark_cancelled') => {
    setSaving(true);
    setError(null);
    const res = await stockApi.updateLabelBatch(batchId, { action });
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not update label batch.');
      return;
    }
    if (previewBatch?.id === batchId) setPreviewBatch(null);
    await loadData();
    onChanged(action === 'mark_printed' ? 'Labels marked as printed' : 'Label batch cancelled');
  };

  const buildStickersForBatch = (batch: any): LabelStickerData[] => {
    return (batch?.items || []).map((it: any) => ({
      shopName,
      productName: it.productName || 'Product',
      sku: it.sku || '',
      barcode: it.barcode || it.sku || '000000',
      variantLabel: it.variantLabel || '',
      price: Number(it.price || 0),
      salePrice: it.salePrice != null ? Number(it.salePrice) : null,
      currency: 'PKR',
      quantity: Math.max(1, Number(it.remainingQty || it.requestedQty || 1)),
    }));
  };

  const resolveBatchTemplate = (batch: any): Partial<LabelTemplateProfile> & { mediaSize: LabelMediaSize } => {
    const rawMedia = String(batch?.mediaSize || labelTemplate.mediaSize || '38x25');
    const mediaSize: LabelMediaSize = (['38x25', '38.1x25.4', '50x30', '50x25', 'A4'] as LabelMediaSize[]).includes(
      rawMedia as LabelMediaSize
    )
      ? (rawMedia as LabelMediaSize)
      : labelTemplate.mediaSize || '38x25';
    return { ...labelTemplate, mediaSize };
  };

  const handleDirectPrint = (batch: any) => {
    setPreviewBatch(batch);
    const stickers = buildStickersForBatch(batch);
    if (stickers.length === 0) {
      setError('This label batch has no items to print.');
      return;
    }
    const tpl = resolveBatchTemplate(batch);
    try {
      const msg = printLabelsDirect(stickers, tpl, batch.batchNumber || 'Label Batch');
      onChanged(msg);
      const totalCopies = stickers.reduce((acc, s) => acc + Math.max(1, Number(s.quantity || 1)), 0);
      void printersApi.logPrintJob({
        printerId: defaultLabelPrinterId,
        documentType: 'label',
        referenceLabel: batch.batchNumber || 'Label Batch',
        mediaSize: tpl.mediaSize,
        copies: totalCopies,
        labelBatchId: batch.id || null,
        status: 'dialog_opened',
      });
    } catch (e: any) {
      setError(e?.message || 'Could not open label print dialog.');
    }
  };

  const handleDownloadBatchSheet = (batch: any) => {
    const stickers = buildStickersForBatch(batch);
    if (stickers.length === 0) return;
    const tpl = resolveBatchTemplate(batch);
    try {
      const msg = downloadLabelSheet(stickers, tpl, batch.batchNumber || 'ZYRO_Labels');
      onChanged(msg);
      const totalCopies = stickers.reduce((acc, s) => acc + Math.max(1, Number(s.quantity || 1)), 0);
      void printersApi.logPrintJob({
        printerId: defaultLabelPrinterId,
        documentType: 'label',
        referenceLabel: batch.batchNumber || 'Label Batch',
        mediaSize: tpl.mediaSize,
        copies: totalCopies,
        labelBatchId: batch.id || null,
        status: 'downloaded',
      });
    } catch (e: any) {
      setError(e?.message || 'Could not download label sheet.');
    }
  };

  return (
    <StockModalShell
      open={open}
      onClose={onClose}
      title={tab === 'pending' ? 'Pending Labels Queue' : 'Barcodes & Label Printing'}
      subtitle="Generate unique barcodes, queue sticker batches, preview labels, and mark pending labels printed in your database."
      maxWidth={920}
      footer={
        <button type="button" style={secondaryBtnStyle} onClick={onClose}>
          Close
        </button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', borderBottom: '1px solid #E9E1D5', paddingBottom: '10px' }}>
          {(
            [
              ['pending', `Pending Labels (${pendingBatches.reduce((s, b) => s + b.remainingQty, 0)})`],
              ['barcodes', `Barcodes (${barcodes.length})`],
              ...(canWrite ? [['new_batch', '+ Queue Label Batch']] : []),
            ] as Array<[any, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setError(null);
              }}
              style={{
                height: '36px',
                padding: '0 14px',
                borderRadius: '9px',
                border: tab === id ? '2px solid #162660' : '1px solid #D9CFC0',
                background: tab === id ? '#162660' : '#FFFFFF',
                color: tab === id ? '#FFFFFF' : '#162660',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {error ? (
          <div
            role="alert"
            style={{
              padding: '10px 14px',
              borderRadius: '10px',
              background: '#FDF0EF',
              border: '1px solid #F4B9B4',
              color: '#B42318',
              fontSize: '13.5px',
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        ) : null}

        {previewBatch ? (
          <div
            style={{
              padding: '14px',
              borderRadius: '12px',
              background: '#FAF6F0',
              border: '1px solid #162660',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <b>Print Preview — {previewBatch.batchNumber} ({resolveBatchTemplate(previewBatch).mediaSize})</b>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  style={{ ...primaryBtnStyle, height: '34px', fontSize: '12.5px' }}
                  onClick={() => handleDirectPrint(previewBatch)}
                >
                  <Printer size={14} /> Print Labels
                </button>
                <button
                  type="button"
                  style={{ ...secondaryBtnStyle, height: '34px', fontSize: '12.5px' }}
                  onClick={() => handleDownloadBatchSheet(previewBatch)}
                >
                  <Download size={14} /> Download Sheet
                </button>
                {canWrite && previewBatch.remainingQty > 0 ? (
                  <button
                    type="button"
                    style={{ ...secondaryBtnStyle, height: '34px', fontSize: '12.5px' }}
                    onClick={() => handleBatchAction(previewBatch.id, 'mark_printed')}
                    disabled={saving}
                  >
                    <Check size={14} /> Mark Printed
                  </button>
                ) : null}
                <button type="button" style={{ ...secondaryBtnStyle, height: '34px', fontSize: '12.5px' }} onClick={() => setPreviewBatch(null)}>
                  Hide Preview
                </button>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))', gap: '8px' }}>
              {(previewBatch.items || []).map((it: any) => {
                const code = String(it.barcode || it.sku || '000000');
                const barsSvg = renderCode128BarsSvg(code, 30, '100%');
                const svgDataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(barsSvg)}`;
                return (
                  <div
                    key={it.id}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      background: '#FFFFFF',
                      border: '1px dashed #8A8276',
                      fontSize: '11.5px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '3px',
                    }}
                  >
                    <div style={{ fontSize: '10px', color: '#5B6585', fontWeight: 700, textTransform: 'uppercase' }}>{shopName}</div>
                    <div style={{ fontWeight: 700, fontFamily: 'Outfit, sans-serif', fontSize: '12.5px' }}>{it.productName}</div>
                    <div style={{ color: '#454F70', fontSize: '11px' }}>
                      {it.variantLabel} · ×{it.remainingQty || it.requestedQty}
                    </div>
                    <img
                      src={svgDataUri}
                      alt={`Barcode ${code}`}
                      style={{ width: '100%', height: '30px', display: 'block', margin: '4px 0 2px' }}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: 'monospace' }}>
                      <span style={{ fontSize: '11px' }}>{code}</span>
                      <span style={{ fontWeight: 700, fontFamily: 'Outfit, sans-serif' }}>
                        Rs {Number(it.salePrice || it.price || 0).toLocaleString()}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {loading ? <div style={{ padding: '24px', textAlign: 'center', color: '#5B6585' }}>Loading labels…</div> : null}

        {!loading && tab === 'pending' ? (
          pendingBatches.length === 0 ? (
            <div style={{ padding: '26px', textAlign: 'center', color: '#5B6585', border: '1px dashed #D9CFC0', borderRadius: '12px' }}>
              All caught up — zero pending labels waiting to print.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {pendingBatches.map((b) => (
                <div
                  key={b.id}
                  style={{
                    padding: '14px',
                    borderRadius: '12px',
                    border: '1px solid #E9E1D5',
                    background: '#FFFFFF',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                    <div>
                      <b style={{ fontSize: '15px' }}>{b.batchNumber}</b> ·{' '}
                      <span style={{ color: '#9A5B00', fontWeight: 700 }}>{b.remainingQty} stickers pending</span>
                      <div style={{ fontSize: '12px', color: '#5B6585' }}>
                        Source: {b.sourceType} · {new Date(b.createdAt).toLocaleString()} {b.notes ? `· ${b.notes}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        style={{ ...secondaryBtnStyle, height: '34px', padding: '0 12px', fontSize: '12.5px' }}
                        onClick={() => handleDirectPrint(b)}
                      >
                        <Printer size={14} /> Preview & Print
                      </button>
                      {canWrite ? (
                        <>
                          <button
                            type="button"
                            style={{ ...primaryBtnStyle, height: '34px', padding: '0 12px', fontSize: '12.5px' }}
                            onClick={() => handleBatchAction(b.id, 'mark_printed')}
                            disabled={saving}
                          >
                            <Check size={14} /> Mark Printed
                          </button>
                          <button
                            type="button"
                            style={{ ...dangerBtnStyle, height: '34px', padding: '0 12px', fontSize: '12.5px' }}
                            onClick={() => handleBatchAction(b.id, 'mark_cancelled')}
                            disabled={saving}
                          >
                            <XCircle size={14} /> Cancel
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {(b.items || []).map((it: any) => (
                      <span
                        key={it.id}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          background: '#FAF6F0',
                          border: '1px solid #E9E1D5',
                          fontSize: '12px',
                        }}
                      >
                        {it.productName} ({it.variantLabel}) · <b>{it.remainingQty}</b> left · {it.barcode}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : null}

        {!loading && tab === 'barcodes' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {canWrite ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1.2fr 1.2fr 1fr auto',
                  gap: '8px',
                  alignItems: 'end',
                  padding: '12px',
                  borderRadius: '12px',
                  background: '#FAF6F0',
                  border: '1px solid #E9E1D5',
                }}
              >
                <div>
                  <label style={modalLabelStyle}>Article</label>
                  <select
                    style={modalInputStyle}
                    value={bcProdId}
                    onChange={(e) => {
                      setBcProdId(e.target.value);
                      const p = products.find((x) => x.id === e.target.value);
                      setBcVarId(p?.variants?.[0]?.id || '');
                    }}
                  >
                    <option value="">Select article…</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={modalLabelStyle}>Variant</label>
                  <select style={modalInputStyle} value={bcVarId} onChange={(e) => setBcVarId(e.target.value)}>
                    {(bcProd?.variants || []).map((v: any) => (
                      <option key={v.id} value={v.id}>
                        {v.variantName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={modalLabelStyle}>Barcode (blank = auto)</label>
                  <input
                    style={modalInputStyle}
                    value={customBarcode}
                    onChange={(e) => setCustomBarcode(e.target.value)}
                    placeholder="Auto-generate unique"
                  />
                </div>
                <button type="button" style={primaryBtnStyle} onClick={handleAssignBarcode} disabled={saving}>
                  <Barcode size={15} /> Assign
                </button>
              </div>
            ) : null}

            <input
              style={modalInputStyle}
              value={bcSearch}
              onChange={(e) => setBcSearch(e.target.value)}
              placeholder="Search barcodes by code, SKU, or product name…"
            />

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ background: '#F6F0E7', textAlign: 'left' }}>
                    <th style={{ padding: '8px 10px' }}>Barcode</th>
                    <th style={{ padding: '8px 10px' }}>Article · Variant</th>
                    <th style={{ padding: '8px 10px' }}>SKU</th>
                    <th style={{ padding: '8px 10px', textAlign: 'right' }}>Price</th>
                  </tr>
                </thead>
                <tbody>
                  {barcodes.map((bc) => (
                    <tr key={bc.id} style={{ borderTop: '1px solid #E9E1D5' }}>
                      <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontWeight: 700 }}>{bc.barcode}</td>
                      <td style={{ padding: '8px 10px' }}>
                        <b>{bc.productName}</b> · {bc.variantLabel}
                      </td>
                      <td style={{ padding: '8px 10px', color: '#5B6585' }}>{bc.sku}</td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>
                        PKR {Number(bc.salePrice || bc.sellingPrice).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {!loading && tab === 'new_batch' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1.3fr 1.2fr 90px auto',
                gap: '8px',
                alignItems: 'end',
                padding: '12px',
                borderRadius: '12px',
                background: '#FAF6F0',
                border: '1px solid #E9E1D5',
              }}
            >
              <div>
                <label style={modalLabelStyle}>Article</label>
                <select
                  style={modalInputStyle}
                  value={batchProdId}
                  onChange={(e) => {
                    setBatchProdId(e.target.value);
                    const p = products.find((x) => x.id === e.target.value);
                    setBatchVarId(p?.variants?.[0]?.id || '');
                  }}
                >
                  <option value="">Select article…</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={modalLabelStyle}>Variant</label>
                <select style={modalInputStyle} value={batchVarId} onChange={(e) => setBatchVarId(e.target.value)}>
                  {(batchProd?.variants || []).map((v: any) => (
                    <option key={v.id} value={v.id}>
                      {v.variantName} (Avail: {v.available})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={modalLabelStyle}>Stickers</label>
                <input type="number" min="1" style={modalInputStyle} value={batchQty} onChange={(e) => setBatchQty(e.target.value)} />
              </div>
              <button type="button" style={primaryBtnStyle} onClick={addBatchLine}>
                <Plus size={15} /> Add
              </button>
            </div>

            {batchLines.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {batchLines.map((l, idx) => (
                  <div
                    key={l.variantId}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '8px 12px',
                      borderRadius: '10px',
                      border: '1px solid #E9E1D5',
                      fontSize: '13px',
                    }}
                  >
                    <span>
                      <b>{l.label}</b> · {l.qty} sticker(s)
                    </span>
                    <button
                      type="button"
                      onClick={() => setBatchLines((prev) => prev.filter((_, i) => i !== idx))}
                      style={{ border: 0, background: 'transparent', color: '#B42318', cursor: 'pointer', fontWeight: 600 }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            <div>
              <label style={modalLabelStyle}>Batch Notes</label>
              <input style={modalInputStyle} value={batchNotes} onChange={(e) => setBatchNotes(e.target.value)} placeholder="Optional shelf/reprint note" />
            </div>

            <div>
              <button type="button" style={primaryBtnStyle} onClick={handleCreateBatch} disabled={saving}>
                {saving ? 'Queuing…' : 'Queue Pending Labels'}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </StockModalShell>
  );
}
