'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Barcode, Plus, Trash2, Check } from 'lucide-react';
import { stockApi } from '@/lib/stockApi';

interface AddStockProps {
  size?: string;
  w?: number;
  h?: number;
  authUser?: any;
  onNavigate?: (page: string, opts?: any) => void;
}

interface ScanLine {
  variantId: string;
  productName: string;
  variantName: string;
  sku: string;
  barcode: string | null;
  currentOnHand: number;
  quantity: number;
  unitCost: number;
}

export default function AddStock({ onNavigate }: AddStockProps) {
  const [scanCode, setScanCode] = useState('');
  const [lines, setLines] = useState<ScanLine[]>([]);
  const [supplierName, setSupplierName] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [createLabelBatch, setCreateLabelBatch] = useState(true);
  const [recentReceipts, setRecentReceipts] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const loadReceipts = useCallback(async () => {
    const res = await stockApi.listReceipts({ limit: 10 });
    if (res.ok && Array.isArray(res.data?.receipts)) {
      setRecentReceipts(res.data.receipts);
    }
  }, []);

  useEffect(() => {
    loadReceipts();
  }, [loadReceipts]);

  const handleScan = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const raw = scanCode.trim();
    if (!raw) return;
    setError(null);
    setSearching(true);
    const res = await stockApi.listProducts({ q: raw, status: 'active', limit: 15 });
    setSearching(false);

    if (!res.ok) {
      setError(res.error?.message || 'Search failed.');
      return;
    }

    const items = res.data?.products || [];
    const lower = raw.toLowerCase();
    let matchedProd: any = null;
    let matchedVar: any = null;

    // Exact barcode or SKU match first
    for (const p of items) {
      for (const v of p.variants || []) {
        if (
          (v.primaryBarcode && v.primaryBarcode.toLowerCase() === lower) ||
          (v.sku && v.sku.toLowerCase() === lower) ||
          (v.barcodes || []).some((b: any) => String(b.barcode || '').toLowerCase() === lower)
        ) {
          matchedProd = p;
          matchedVar = v;
          break;
        }
      }
      if (matchedVar) break;
    }

    // Fallback to first variant of first matched product
    if (!matchedVar && items.length > 0 && (items[0].variants || []).length > 0) {
      matchedProd = items[0];
      matchedVar = items[0].variants[0];
    }

    if (!matchedVar || !matchedProd) {
      setError(`No active variant found matching "${raw}".`);
      return;
    }

    setScanCode('');
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.variantId === matchedVar.id);
      if (idx >= 0) {
        return prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        {
          variantId: matchedVar.id,
          productName: matchedProd.name,
          variantName: matchedVar.variantName,
          sku: matchedVar.sku,
          barcode: matchedVar.primaryBarcode || null,
          currentOnHand: Number(matchedVar.onHand || 0),
          quantity: 1,
          unitCost: Number(matchedVar.costPrice || matchedProd.costPrice || 0),
        },
        ...prev,
      ];
    });
    showToast(`Added ${matchedProd.name} · ${matchedVar.variantName} (+1)`);
  };

  const totalUnits = lines.reduce((acc, l) => acc + l.quantity, 0);

  const handleReceiveSubmit = async () => {
    if (lines.length === 0) return;
    setError(null);
    setSaving(true);
    const res = await stockApi.receiveStock({
      supplierName: supplierName.trim() || 'Direct Stock-In',
      invoiceNumber: invoiceNumber.trim() || `SCAN-${Date.now().toString().slice(-6)}`,
      paymentMethod: 'credit',
      paidAmount: 0,
      createLabelBatch,
      items: lines.map((l) => ({
        variantId: l.variantId,
        quantity: l.quantity,
        unitCost: l.unitCost,
      })),
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.error?.message || 'Could not post stock receipt.');
      return;
    }

    setLines([]);
    setInvoiceNumber('');
    showToast(`Received ${totalUnits} unit(s) into live inventory`);
    await loadReceipts();
  };

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        overflow: 'auto',
        background: '#F1E4D1',
        color: '#162660',
        fontFamily: "Outfit,'Segoe UI',Roboto,system-ui,sans-serif",
        padding: '20px 24px 36px',
      }}
    >
      <div style={{ maxWidth: '980px', marginInline: 'auto', display: 'grid', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('inv')}
              style={{
                minHeight: '42px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid #D9CFC0',
                background: '#FFFFFF',
                color: '#162660',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
              }}
            >
              <ArrowLeft size={16} /> Back to Stock
            </button>
          )}
          <div>
            <h1 style={{ margin: 0, fontSize: '26px', fontWeight: 700 }}>Scan & Receive Stock</h1>
            <span style={{ fontSize: '13px', color: '#5B6585' }}>
              Scan a barcode or enter a SKU to receive stock into your active branch
            </span>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              background: '#FDF0EF',
              border: '1px solid #F3C2BE',
              color: '#B42318',
              borderRadius: '12px',
              padding: '10px 14px',
              fontSize: '13px',
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        )}

        {/* Barcode Scanner Input */}
        <form
          onSubmit={handleScan}
          style={{
            background: '#FFFFFF',
            border: '1px solid #E9E1D5',
            borderRadius: '16px',
            padding: '16px',
            display: 'flex',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ flex: 1, minWidth: '220px', position: 'relative' }}>
            <input
              id="as-code"
              value={scanCode}
              onChange={(e) => setScanCode(e.target.value)}
              placeholder="Scan barcode, type SKU or article name and press Enter"
              style={{
                width: '100%',
                minHeight: '46px',
                padding: '8px 14px',
                borderRadius: '12px',
                border: '1px solid #8A8276',
                fontSize: '15px',
                color: '#162660',
              }}
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            style={{
              minHeight: '46px',
              padding: '0 20px',
              borderRadius: '12px',
              border: 0,
              background: '#162660',
              color: '#FFFFFF',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer',
            }}
          >
            <Barcode size={18} />
            {searching ? 'Looking up…' : 'Add'}
          </button>
        </form>

        {/* Active Receiving Batch */}
        <div
          style={{
            background: '#FFFFFF',
            border: '1px solid #E9E1D5',
            borderRadius: '16px',
            padding: '16px',
            display: 'grid',
            gap: '12px',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
            }}
          >
            <b>Receiving batch ({totalUnits} units)</b>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <input
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Supplier name (optional)"
                style={{
                  minHeight: '38px',
                  padding: '6px 10px',
                  borderRadius: '9px',
                  border: '1px solid #D9CFC0',
                }}
              />
              <input
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="Invoice # (optional)"
                style={{
                  minHeight: '38px',
                  padding: '6px 10px',
                  borderRadius: '9px',
                  border: '1px solid #D9CFC0',
                }}
              />
            </div>
          </div>

          {lines.length === 0 ? (
            <div style={{ color: '#5B6585', fontSize: '14px', padding: '12px 0' }}>
              No items scanned yet. Scan a barcode or search by SKU above to build a receipt.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '8px' }}>
              {lines.map((l) => (
                <div
                  key={l.variantId}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    flexWrap: 'wrap',
                    padding: '10px',
                    borderRadius: '10px',
                    border: '1px solid #E9E1D5',
                    background: '#FAF6F0',
                  }}
                >
                  <div style={{ flex: 1, minWidth: '180px' }}>
                    <b>{l.productName}</b> · {l.variantName}
                    <div style={{ fontSize: '12px', color: '#5B6585' }}>
                      {l.sku} {l.barcode ? `· ${l.barcode}` : ''} · On hand: {l.currentOnHand} →{' '}
                      <b>{l.currentOnHand + l.quantity}</b>
                    </div>
                  </div>

                  <label style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Qty
                    <input
                      type="number"
                      min="1"
                      value={l.quantity}
                      onChange={(e) => {
                        const val = Math.max(1, Number(e.target.value) || 1);
                        setLines((prev) =>
                          prev.map((x) => (x.variantId === l.variantId ? { ...x, quantity: val } : x))
                        );
                      }}
                      style={{
                        width: '64px',
                        minHeight: '36px',
                        textAlign: 'center',
                        borderRadius: '8px',
                        border: '1px solid #D9CFC0',
                        background: '#FFFFFF',
                      }}
                    />
                  </label>

                  <label style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Cost
                    <input
                      type="number"
                      min="0"
                      value={l.unitCost}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setLines((prev) =>
                          prev.map((x) => (x.variantId === l.variantId ? { ...x, unitCost: val } : x))
                        );
                      }}
                      style={{
                        width: '84px',
                        minHeight: '36px',
                        textAlign: 'right',
                        borderRadius: '8px',
                        border: '1px solid #D9CFC0',
                        background: '#FFFFFF',
                        paddingRight: '6px',
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((x) => x.variantId !== l.variantId))}
                    aria-label="Remove line"
                    style={{
                      minHeight: '36px',
                      padding: '0 10px',
                      borderRadius: '8px',
                      border: '1px solid #F3C2BE',
                      background: '#FDF0EF',
                      color: '#B42318',
                      cursor: 'pointer',
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  paddingTop: '6px',
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
                  <input
                    type="checkbox"
                    checked={createLabelBatch}
                    onChange={(e) => setCreateLabelBatch(e.target.checked)}
                  />
                  Queue pending barcode labels for received stock
                </label>

                <button
                  type="button"
                  disabled={saving}
                  onClick={handleReceiveSubmit}
                  style={{
                    minHeight: '44px',
                    padding: '0 22px',
                    borderRadius: '12px',
                    border: 0,
                    background: '#162660',
                    color: '#FFFFFF',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                  }}
                >
                  <Check size={17} />
                  {saving ? 'Posting…' : `Receive ${totalUnits} unit(s)`}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Recent Receipts from Database */}
        <div
          style={{
            background: '#FFFFFF',
            border: '1px solid #E9E1D5',
            borderRadius: '16px',
            padding: '16px',
            display: 'grid',
            gap: '8px',
          }}
        >
          <b>Recent goods receipts</b>
          {recentReceipts.length === 0 ? (
            <div style={{ color: '#5B6585', fontSize: '13px' }}>No goods receipts recorded yet.</div>
          ) : (
            recentReceipts.map((r) => (
              <div
                key={r.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 0',
                  borderTop: '1px solid #F6F0E7',
                  fontSize: '13px',
                }}
              >
                <div>
                  <b>{r.receiptNumber || r.invoiceNumber || 'Receipt'}</b> ·{' '}
                  {r.supplierName || 'Direct stock-in'}
                  <div style={{ fontSize: '12px', color: '#5B6585' }}>
                    {r.receivedAt ? new Date(r.receivedAt).toLocaleString() : ''}
                  </div>
                </div>
                <b>+{r.totalQuantity || 0} units</b>
              </div>
            ))
          )}
        </div>

        {toast && (
          <div
            role="status"
            style={{
              position: 'fixed',
              bottom: '20px',
              left: '50%',
              transform: 'translateX(-50%)',
              background: '#162660',
              color: '#FFFFFF',
              padding: '10px 18px',
              borderRadius: '12px',
              fontWeight: 600,
              zIndex: 1300,
            }}
          >
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
