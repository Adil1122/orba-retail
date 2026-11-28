'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, ArrowDownToLine } from 'lucide-react';
import { stockApi } from '@/lib/stockApi';
import {
  StockModalShell,
  dangerBtnStyle,
  modalInputStyle,
  modalLabelStyle,
  primaryBtnStyle,
  secondaryBtnStyle,
} from './StockModalShell';

interface PurchasesModalProps {
  open: boolean;
  products: any[];
  branchId?: string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: (msg?: string) => void;
  onReceivePurchaseOrder: (po: any) => void;
}

export function PurchasesModal({
  open,
  products,
  branchId,
  canWrite,
  onClose,
  onChanged,
  onReceivePurchaseOrder,
}: PurchasesModalProps) {
  const [tab, setTab] = useState<'orders' | 'new_po' | 'suppliers' | 'receipts'>('orders');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [receipts, setReceipts] = useState<any[]>([]);

  // New Supplier Form
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supCity, setSupCity] = useState('');
  const [supTerms, setSupTerms] = useState('14');

  // New PO Form
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poSupplierName, setPoSupplierName] = useState('');
  const [poExpectedDate, setPoExpectedDate] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [pickProdId, setPickProdId] = useState('');
  const [pickVarId, setPickVarId] = useState('');
  const [pickQty, setPickQty] = useState('6');
  const [pickCost, setPickCost] = useState('');
  const [poLines, setPoLines] = useState<Array<{ variantId: string; label: string; quantity: number; unitCost: number }>>([]);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [poRes, supRes, recRes] = await Promise.all([
      stockApi.listPurchaseOrders(),
      stockApi.listSuppliers(),
      stockApi.listReceipts({ limit: 30 }),
    ]);
    setLoading(false);
    if (poRes.ok) setOrders(poRes.data.purchaseOrders || []);
    if (supRes.ok) setSuppliers(supRes.data.suppliers || []);
    if (recRes.ok) setReceipts(recRes.data.receipts || []);
  }, []);

  useEffect(() => {
    if (!open) return;
    setTab('orders');
    void loadData();
    if (products.length > 0 && !pickProdId) {
      setPickProdId(products[0].id);
      const fv = products[0].variants?.[0];
      if (fv) {
        setPickVarId(fv.id);
        setPickCost(String(fv.costPrice || products[0].costPrice || 0));
      }
    }
  }, [open, loadData, products, pickProdId]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === pickProdId),
    [products, pickProdId]
  );

  const handleCreateSupplier = async () => {
    setError(null);
    if (supName.trim().length < 2) {
      setError('Enter a supplier name.');
      return;
    }
    setSaving(true);
    const res = await stockApi.createSupplier({
      name: supName.trim(),
      contactName: supContact.trim() || undefined,
      phone: supPhone.trim() || undefined,
      city: supCity.trim() || undefined,
      paymentTermsDays: Math.max(0, parseInt(supTerms || '14', 10) || 14),
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not create supplier.');
      return;
    }
    setSupName('');
    setSupContact('');
    setSupPhone('');
    setSupCity('');
    await loadData();
    onChanged(`Supplier ${res.data.supplier.name} added`);
  };

  const addPoLine = () => {
    if (!selectedProduct || !pickVarId) return;
    const v = (selectedProduct.variants || []).find((x: any) => x.id === pickVarId);
    if (!v) return;
    const qty = Math.max(1, parseInt(pickQty || '1', 10) || 1);
    const cost = Math.max(0, Number(pickCost || v.costPrice || 0));
    setPoLines((prev) => {
      const idx = prev.findIndex((l) => l.variantId === v.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + qty, unitCost: cost };
        return next;
      }
      return [...prev, { variantId: v.id, label: `${selectedProduct.name} · ${v.variantName}`, quantity: qty, unitCost: cost }];
    });
  };

  const handleCreatePo = async () => {
    setError(null);
    if (!poSupplierId && !poSupplierName.trim()) {
      setError('Select a supplier or enter a new supplier name.');
      return;
    }
    if (poLines.length === 0) {
      setError('Add at least one variant line to the purchase order.');
      return;
    }
    setSaving(true);
    const res = await stockApi.createPurchaseOrder(
      {
        supplierId: poSupplierId || undefined,
        supplierName: !poSupplierId ? poSupplierName.trim() : undefined,
        expectedDeliveryDate: poExpectedDate || undefined,
        notes: poNotes.trim() || undefined,
        items: poLines.map((l) => ({
          variantId: l.variantId,
          quantityOrdered: l.quantity,
          unitCost: l.unitCost,
        })),
      },
      branchId
    );
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not create purchase order.');
      return;
    }
    setPoLines([]);
    setPoSupplierId('');
    setPoSupplierName('');
    setPoExpectedDate('');
    setPoNotes('');
    setTab('orders');
    await loadData();
    onChanged(`Purchase order ${res.data.purchaseOrder.poNumber} created`);
  };

  const handleCancelPo = async (poId: string) => {
    setSaving(true);
    const res = await stockApi.updatePurchaseOrderStatus(poId, 'cancelled');
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not cancel PO.');
      return;
    }
    await loadData();
    onChanged('Purchase order cancelled');
  };

  return (
    <StockModalShell
      open={open}
      onClose={onClose}
      title="Purchases & Suppliers"
      subtitle="Manage suppliers, create purchase orders, inspect goods receipts, and receive POs into live inventory."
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
              ['orders', `Purchase Orders (${orders.length})`],
              ...(canWrite ? [['new_po', '+ Create PO']] : []),
              ['suppliers', `Suppliers (${suppliers.length})`],
              ['receipts', `Goods Receipts (${receipts.length})`],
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

        {loading ? (
          <div style={{ padding: '24px', textAlign: 'center', color: '#5B6585' }}>Loading purchasing records…</div>
        ) : null}

        {!loading && tab === 'orders' ? (
          orders.length === 0 ? (
            <div style={{ padding: '26px', textAlign: 'center', color: '#5B6585', border: '1px dashed #D9CFC0', borderRadius: '12px' }}>
              No purchase orders yet. Create a PO to track supplier orders and receive deliveries cleanly.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {orders.map((po) => {
                const canReceive = (po.status === 'ordered' || po.status === 'partially_received') && po.remainingTotal > 0;
                return (
                  <div
                    key={po.id}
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
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                      <div>
                        <b style={{ fontSize: '15px' }}>{po.poNumber}</b> · <span>{po.supplierName}</span>
                        <div style={{ fontSize: '12.5px', color: '#5B6585' }}>
                          Status: <b>{po.status}</b> · Ordered {po.totalOrdered} · Received {po.totalReceived} · Total PKR{' '}
                          {Number(po.totalAmount).toLocaleString()}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        {canWrite && canReceive ? (
                          <button
                            type="button"
                            style={{ ...primaryBtnStyle, height: '34px', padding: '0 12px', fontSize: '12.5px' }}
                            onClick={() => {
                              onClose();
                              onReceivePurchaseOrder(po);
                            }}
                          >
                            <ArrowDownToLine size={14} /> Receive PO ({po.remainingTotal})
                          </button>
                        ) : null}
                        {canWrite && (po.status === 'draft' || po.status === 'ordered') ? (
                          <button
                            type="button"
                            style={{ ...dangerBtnStyle, height: '34px', padding: '0 12px', fontSize: '12.5px' }}
                            onClick={() => handleCancelPo(po.id)}
                            disabled={saving}
                          >
                            Cancel
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {(po.items || []).map((it: any) => (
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
                          {it.productName} ({it.variantLabel}): {it.quantityReceived}/{it.quantityOrdered} @ PKR{' '}
                          {Number(it.unitCost).toLocaleString()}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : null}

        {!loading && tab === 'new_po' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
              <div>
                <label style={modalLabelStyle}>Supplier</label>
                <select
                  style={modalInputStyle}
                  value={poSupplierId}
                  onChange={(e) => {
                    setPoSupplierId(e.target.value);
                    if (e.target.value) setPoSupplierName('');
                  }}
                >
                  <option value="">Select or type new supplier…</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              {!poSupplierId ? (
                <div>
                  <label style={modalLabelStyle}>Or New Supplier Name *</label>
                  <input
                    style={modalInputStyle}
                    value={poSupplierName}
                    onChange={(e) => setPoSupplierName(e.target.value)}
                    placeholder="Supplier name"
                  />
                </div>
              ) : null}
              <div>
                <label style={modalLabelStyle}>Expected Delivery Date</label>
                <input
                  type="date"
                  style={modalInputStyle}
                  value={poExpectedDate}
                  onChange={(e) => setPoExpectedDate(e.target.value)}
                />
              </div>
              <div>
                <label style={modalLabelStyle}>Notes</label>
                <input
                  style={modalInputStyle}
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  placeholder="Optional PO notes"
                />
              </div>
            </div>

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
                  value={pickProdId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setPickProdId(id);
                    const p = products.find((x) => x.id === id);
                    const fv = p?.variants?.[0];
                    setPickVarId(fv?.id || '');
                    setPickCost(String(fv?.costPrice || p?.costPrice || 0));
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
                <select
                  style={modalInputStyle}
                  value={pickVarId}
                  onChange={(e) => {
                    setPickVarId(e.target.value);
                    const fv = selectedProduct?.variants?.find((x: any) => x.id === e.target.value);
                    if (fv) setPickCost(String(fv.costPrice || 0));
                  }}
                >
                  {(selectedProduct?.variants || []).map((v: any) => (
                    <option key={v.id} value={v.id}>
                      {v.variantName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={modalLabelStyle}>Qty</label>
                <input type="number" min="1" style={modalInputStyle} value={pickQty} onChange={(e) => setPickQty(e.target.value)} />
              </div>
              <div>
                <label style={modalLabelStyle}>Unit Cost</label>
                <input type="number" min="0" style={modalInputStyle} value={pickCost} onChange={(e) => setPickCost(e.target.value)} />
              </div>
              <button type="button" style={primaryBtnStyle} onClick={addPoLine}>
                <Plus size={15} /> Add
              </button>
            </div>

            {poLines.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {poLines.map((l, idx) => (
                  <div
                    key={l.variantId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 12px',
                      borderRadius: '10px',
                      border: '1px solid #E9E1D5',
                      fontSize: '13px',
                    }}
                  >
                    <span>
                      <b>{l.label}</b> · Qty {l.quantity} × PKR {l.unitCost.toLocaleString()} ={' '}
                      <b>PKR {(l.quantity * l.unitCost).toLocaleString()}</b>
                    </span>
                    <button
                      type="button"
                      onClick={() => setPoLines((prev) => prev.filter((_, i) => i !== idx))}
                      style={{ border: 0, background: 'transparent', color: '#B42318', cursor: 'pointer' }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            <div>
              <button type="button" style={primaryBtnStyle} onClick={handleCreatePo} disabled={saving}>
                {saving ? 'Saving PO…' : 'Create Purchase Order'}
              </button>
            </div>
          </div>
        ) : null}

        {!loading && tab === 'suppliers' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {canWrite ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                  gap: '10px',
                  alignItems: 'end',
                  padding: '12px',
                  borderRadius: '12px',
                  background: '#FAF6F0',
                  border: '1px solid #E9E1D5',
                }}
              >
                <div>
                  <label style={modalLabelStyle}>Supplier Name *</label>
                  <input style={modalInputStyle} value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="Wholesale Co." />
                </div>
                <div>
                  <label style={modalLabelStyle}>Contact Person</label>
                  <input style={modalInputStyle} value={supContact} onChange={(e) => setSupContact(e.target.value)} placeholder="Optional" />
                </div>
                <div>
                  <label style={modalLabelStyle}>Phone</label>
                  <input style={modalInputStyle} value={supPhone} onChange={(e) => setSupPhone(e.target.value)} placeholder="03xx-xxxxxxx" />
                </div>
                <div>
                  <label style={modalLabelStyle}>City</label>
                  <input style={modalInputStyle} value={supCity} onChange={(e) => setSupCity(e.target.value)} placeholder="Lahore" />
                </div>
                <div>
                  <label style={modalLabelStyle}>Credit Days</label>
                  <input type="number" min="0" style={modalInputStyle} value={supTerms} onChange={(e) => setSupTerms(e.target.value)} />
                </div>
                <button type="button" style={primaryBtnStyle} onClick={handleCreateSupplier} disabled={saving}>
                  <Plus size={15} /> Add Supplier
                </button>
              </div>
            ) : null}

            {suppliers.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', color: '#5B6585' }}>No suppliers added yet.</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px' }}>
                {suppliers.map((s) => (
                  <div
                    key={s.id}
                    style={{
                      padding: '12px',
                      borderRadius: '12px',
                      border: '1px solid #E9E1D5',
                      background: '#FFFFFF',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '14.5px' }}>{s.name}</div>
                    <div style={{ fontSize: '12.5px', color: '#5B6585', marginTop: '3px' }}>
                      {[s.contactName, s.phone, s.city].filter(Boolean).join(' · ') || 'No contact info'}
                    </div>
                    <div style={{ fontSize: '12px', color: '#6E7794', marginTop: '4px' }}>
                      Terms: {s.paymentTermsDays} days
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {!loading && tab === 'receipts' ? (
          receipts.length === 0 ? (
            <div style={{ padding: '24px', textAlign: 'center', color: '#5B6585' }}>No goods receipts recorded yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {receipts.map((r) => (
                <div
                  key={r.id}
                  style={{
                    padding: '12px',
                    borderRadius: '12px',
                    border: '1px solid #E9E1D5',
                    background: '#FFFFFF',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                    <div>
                      <b>{r.receiptNumber}</b> · {r.supplierName}
                      {r.supplierInvoiceNumber ? ` · Inv ${r.supplierInvoiceNumber}` : ''}
                    </div>
                    <div style={{ fontWeight: 700 }}>PKR {Number(r.totalCost).toLocaleString()}</div>
                  </div>
                  <div style={{ fontSize: '12px', color: '#5B6585', marginTop: '4px' }}>
                    {new Date(r.receivedAt).toLocaleString()} · {r.items.length} line(s) · Paid PKR{' '}
                    {Number(r.paidAmount).toLocaleString()} ({r.paymentMethod})
                  </div>
                </div>
              ))}
            </div>
          )
        ) : null}
      </div>
    </StockModalShell>
  );
}
