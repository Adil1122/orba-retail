'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { stockApi } from '@/lib/stockApi';
import {
  StockModalShell,
  modalInputStyle,
  modalLabelStyle,
  primaryBtnStyle,
  secondaryBtnStyle,
} from './StockModalShell';

interface ReceiveStockModalProps {
  open: boolean;
  products: any[];
  branchId?: string;
  initialProductId?: string | null;
  initialPurchaseOrder?: any | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
}

interface ReceiveLine {
  variantId: string;
  purchaseOrderItemId?: string;
  label: string;
  quantity: number;
  unitCost: number;
  maxRemaining?: number;
}

export function ReceiveStockModal({
  open,
  products,
  branchId,
  initialProductId,
  initialPurchaseOrder,
  onClose,
  onSaved,
}: ReceiveStockModalProps) {
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [openPOs, setOpenPOs] = useState<any[]>([]);
  const [selectedPoId, setSelectedPoId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('credit');
  const [paidAmount, setPaidAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [createLabelBatch, setCreateLabelBatch] = useState(true);
  const [lines, setLines] = useState<ReceiveLine[]>([]);

  // Quick picker for direct receiving
  const [pickProductId, setPickProductId] = useState('');
  const [pickVariantId, setPickVariantId] = useState('');
  const [pickQty, setPickQty] = useState('4');
  const [pickCost, setPickCost] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setInvoiceNumber('');
    setNotes('');
    setPaidAmount('0');
    setPaymentMethod('credit');
    setCreateLabelBatch(true);

    Promise.all([stockApi.listSuppliers(), stockApi.listPurchaseOrders()]).then(([sRes, poRes]) => {
      if (sRes.ok) setSuppliers(sRes.data.suppliers || []);
      if (poRes.ok) {
        const active = (poRes.data.purchaseOrders || []).filter(
          (p: any) => p.status === 'ordered' || p.status === 'partially_received'
        );
        setOpenPOs(active);
      }
    });

    if (initialPurchaseOrder) {
      setSelectedPoId(initialPurchaseOrder.id);
      setSupplierId(initialPurchaseOrder.supplierId || '');
      setSupplierName(initialPurchaseOrder.supplierName || '');
      setLines(
        (initialPurchaseOrder.items || [])
          .filter((i: any) => i.remainingQty > 0)
          .map((i: any) => ({
            variantId: i.variantId,
            purchaseOrderItemId: i.id,
            label: `${i.productName} · ${i.variantLabel}`,
            quantity: i.remainingQty,
            unitCost: i.unitCost,
            maxRemaining: i.remainingQty,
          }))
      );
    } else if (initialProductId) {
      setSelectedPoId('');
      setSupplierId('');
      setSupplierName('');
      const prod = products.find((p) => p.id === initialProductId);
      if (prod && prod.variants?.length > 0) {
        setPickProductId(prod.id);
        setPickVariantId(prod.variants[0].id);
        setPickCost(String(prod.variants[0].costPrice || prod.costPrice || 0));
        setLines(
          prod.variants.slice(0, 6).map((v: any) => ({
            variantId: v.id,
            label: `${prod.name} · ${v.variantName}`,
            quantity: 2,
            unitCost: Number(v.costPrice || prod.costPrice || 0),
          }))
        );
      } else {
        setLines([]);
      }
    } else {
      setSelectedPoId('');
      setSupplierId('');
      setSupplierName('');
      setLines([]);
      if (products.length > 0) {
        setPickProductId(products[0].id);
        const firstVar = products[0].variants?.[0];
        if (firstVar) {
          setPickVariantId(firstVar.id);
          setPickCost(String(firstVar.costPrice || products[0].costPrice || 0));
        }
      }
    }
  }, [open, initialProductId, initialPurchaseOrder, products]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === pickProductId),
    [products, pickProductId]
  );

  const handleSelectPo = (poId: string) => {
    setSelectedPoId(poId);
    if (!poId) {
      setLines([]);
      return;
    }
    const po = openPOs.find((p) => p.id === poId);
    if (!po) return;
    setSupplierId(po.supplierId || '');
    setSupplierName(po.supplierName || '');
    setLines(
      (po.items || [])
        .filter((i: any) => i.remainingQty > 0)
        .map((i: any) => ({
          variantId: i.variantId,
          purchaseOrderItemId: i.id,
          label: `${i.productName} · ${i.variantLabel}`,
          quantity: i.remainingQty,
          unitCost: i.unitCost,
          maxRemaining: i.remainingQty,
        }))
    );
  };

  const addDirectLine = () => {
    if (!selectedProduct || !pickVariantId) return;
    const v = (selectedProduct.variants || []).find((x: any) => x.id === pickVariantId);
    if (!v) return;
    const qty = Math.max(1, parseInt(pickQty || '1', 10) || 1);
    const cost = Math.max(0, Number(pickCost || v.costPrice || 0));
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.variantId === v.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + qty, unitCost: cost };
        return copy;
      }
      return [
        ...prev,
        {
          variantId: v.id,
          label: `${selectedProduct.name} · ${v.variantName}`,
          quantity: qty,
          unitCost: cost,
        },
      ];
    });
  };

  const totalUnits = lines.reduce((s, l) => s + Math.max(0, l.quantity), 0);
  const totalCost = lines.reduce((s, l) => s + Math.max(0, l.quantity) * Math.max(0, l.unitCost), 0);

  const handleSubmit = async () => {
    setError(null);
    const validLines = lines.filter((l) => l.quantity > 0);
    if (validLines.length === 0) {
      setError('Add at least one variant line with a quantity greater than 0.');
      return;
    }

    setSaving(true);
    const res = await stockApi.receiveStock(
      {
        purchaseOrderId: selectedPoId || undefined,
        supplierId: supplierId || undefined,
        supplierName: !supplierId && supplierName.trim() ? supplierName.trim() : undefined,
        supplierInvoiceNumber: invoiceNumber.trim() || undefined,
        paymentMethod,
        paidAmount: Math.max(0, Number(paidAmount || 0)),
        notes: notes.trim() || undefined,
        createLabelBatch,
        items: validLines.map((l) => ({
          variantId: l.variantId,
          purchaseOrderItemId: l.purchaseOrderItemId,
          quantity: l.quantity,
          unitCost: l.unitCost,
        })),
      },
      branchId
    );
    setSaving(false);

    if (!res.ok) {
      setError(res.error?.message || 'Could not receive stock.');
      return;
    }

    onSaved(
      `Received ${res.data.totalUnits} units (${res.data.receiptNumber})${
        res.data.labelBatchId ? ' · Pending labels queued' : ''
      }`
    );
    onClose();
  };

  return (
    <StockModalShell
      open={open}
      onClose={onClose}
      title="Receive Stock"
      subtitle="Post a direct delivery or receive against an open purchase order. Updates weighted average cost, movement history, and pending labels atomically."
      maxWidth={880}
      footer={
        <>
          <span style={{ marginRight: 'auto', fontSize: '13.5px', fontWeight: 700, color: '#162660' }}>
            Total: {totalUnits} units · PKR {totalCost.toLocaleString()}
          </span>
          <button type="button" style={secondaryBtnStyle} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" style={primaryBtnStyle} onClick={handleSubmit} disabled={saving}>
            {saving ? 'Posting Receipt…' : 'Confirm & Receive Stock'}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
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

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '12px',
          }}
        >
          <div>
            <label style={modalLabelStyle}>Link to Open Purchase Order (optional)</label>
            <select
              style={modalInputStyle}
              value={selectedPoId}
              onChange={(e) => handleSelectPo(e.target.value)}
            >
              <option value="">Direct delivery (no PO)</option>
              {openPOs.map((po) => (
                <option key={po.id} value={po.id}>
                  {po.poNumber} · {po.supplierName} ({po.remainingTotal} left)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={modalLabelStyle}>Supplier</label>
            <select
              style={modalInputStyle}
              value={supplierId}
              onChange={(e) => {
                setSupplierId(e.target.value);
                if (e.target.value) setSupplierName('');
              }}
              disabled={Boolean(selectedPoId)}
            >
              <option value="">Select or type new supplier…</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {!supplierId && !selectedPoId ? (
            <div>
              <label style={modalLabelStyle}>Or New Supplier Name</label>
              <input
                style={modalInputStyle}
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="e.g. Shah Alam Wholesale"
              />
            </div>
          ) : null}

          <div>
            <label style={modalLabelStyle}>Supplier Invoice #</label>
            <input
              style={modalInputStyle}
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="Optional duplicate-checked ref"
            />
          </div>

          <div>
            <label style={modalLabelStyle}>Payment Method</label>
            <select
              style={modalInputStyle}
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
            >
              <option value="credit">On Credit / Payable</option>
              <option value="cash">Cash</option>
              <option value="bank">Bank Transfer</option>
              <option value="easypaisa">EasyPaisa / JazzCash</option>
            </select>
          </div>

          <div>
            <label style={modalLabelStyle}>Paid Now (PKR)</label>
            <input
              type="number"
              min="0"
              style={modalInputStyle}
              value={paidAmount}
              onChange={(e) => setPaidAmount(e.target.value)}
            />
          </div>
        </div>

        {/* Direct Variant Adder when not receiving against a PO */}
        {!selectedPoId ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.3fr 1.2fr 80px 110px auto',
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
                value={pickProductId}
                onChange={(e) => {
                  const id = e.target.value;
                  setPickProductId(id);
                  const prod = products.find((p) => p.id === id);
                  const fv = prod?.variants?.[0];
                  setPickVariantId(fv?.id || '');
                  setPickCost(String(fv?.costPrice || prod?.costPrice || 0));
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
              <label style={modalLabelStyle}>Variant (Colour / Size)</label>
              <select
                style={modalInputStyle}
                value={pickVariantId}
                onChange={(e) => {
                  setPickVariantId(e.target.value);
                  const fv = selectedProduct?.variants?.find((x: any) => x.id === e.target.value);
                  if (fv) setPickCost(String(fv.costPrice || 0));
                }}
              >
                {(selectedProduct?.variants || []).map((v: any) => (
                  <option key={v.id} value={v.id}>
                    {v.variantName} (Avail: {v.available})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={modalLabelStyle}>Qty</label>
              <input
                type="number"
                min="1"
                style={modalInputStyle}
                value={pickQty}
                onChange={(e) => setPickQty(e.target.value)}
              />
            </div>
            <div>
              <label style={modalLabelStyle}>Unit Cost</label>
              <input
                type="number"
                min="0"
                style={modalInputStyle}
                value={pickCost}
                onChange={(e) => setPickCost(e.target.value)}
              />
            </div>
            <button type="button" style={primaryBtnStyle} onClick={addDirectLine}>
              <Plus size={15} /> Add
            </button>
          </div>
        ) : null}

        {/* Receiving Lines Table */}
        {lines.length === 0 ? (
          <div
            style={{
              padding: '20px',
              textAlign: 'center',
              borderRadius: '12px',
              border: '1px dashed #D9CFC0',
              color: '#5B6585',
              fontSize: '13.5px',
            }}
          >
            Select an article and variant above to add lines to this stock receipt.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ background: '#F6F0E7', textAlign: 'left' }}>
                  <th style={{ padding: '8px 10px' }}>Article · Variant</th>
                  <th style={{ padding: '8px 10px', width: '100px' }}>Receive Qty</th>
                  <th style={{ padding: '8px 10px', width: '120px' }}>Unit Cost</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right' }}>Line Total</th>
                  <th style={{ padding: '8px 10px', width: '48px' }}></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, idx) => (
                  <tr key={line.variantId} style={{ borderTop: '1px solid #E9E1D5' }}>
                    <td style={{ padding: '8px 10px', fontWeight: 600 }}>
                      {line.label}
                      {line.maxRemaining !== undefined ? (
                        <div style={{ fontSize: '11.5px', color: '#5B6585' }}>
                          Remaining on PO: {line.maxRemaining}
                        </div>
                      ) : null}
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <input
                        type="number"
                        min="0"
                        max={line.maxRemaining}
                        value={line.quantity}
                        onChange={(e) => {
                          const val = Math.max(0, parseInt(e.target.value || '0', 10) || 0);
                          setLines((prev) =>
                            prev.map((l, i) =>
                              i === idx
                                ? {
                                    ...l,
                                    quantity:
                                      l.maxRemaining !== undefined ? Math.min(l.maxRemaining, val) : val,
                                  }
                                : l
                            )
                          );
                        }}
                        style={{ ...modalInputStyle, height: '34px' }}
                      />
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <input
                        type="number"
                        min="0"
                        value={line.unitCost}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value || 0));
                          setLines((prev) =>
                            prev.map((l, i) => (i === idx ? { ...l, unitCost: val } : l))
                          );
                        }}
                        style={{ ...modalInputStyle, height: '34px' }}
                      />
                    </td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>
                      PKR {(line.quantity * line.unitCost).toLocaleString()}
                    </td>
                    <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        style={{
                          border: 0,
                          background: 'transparent',
                          color: '#B42318',
                          cursor: 'pointer',
                        }}
                        aria-label="Remove line"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div>
          <label style={modalLabelStyle}>Receipt Notes</label>
          <input
            style={modalInputStyle}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional delivery or carton notes"
          />
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={createLabelBatch}
            onChange={(e) => setCreateLabelBatch(e.target.checked)}
            style={{ width: '18px', height: '18px', accentColor: '#162660' }}
          />
          Queue barcode labels in Pending Labels for these received units
        </label>
      </div>
    </StockModalShell>
  );
}
