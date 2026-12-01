'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { stockApi } from '@/lib/stockApi';
import { formatRs, type StockProduct } from '../stockTypes';
import { SfDialogShell } from './SfDialogShell';

type M4View = 'orders' | 'suppliers' | 'supplier-new' | 'supplier-detail' | 'edit' | 'detail';

interface PurchasesModalProps {
  open: boolean;
  products: StockProduct[];
  branchId?: string;
  currency?: string;
  onClose: () => void;
  onChanged: (msg?: string) => void;
  onOpenReceiveForPO: (po: any) => void;
  onOpenV21Op: (tab: string) => void;
}

/**
 * Exact reproduction of m4Purchases() (#m4-purchases / M4) from
 * Orba_Retail_M14_Logic_Fixed.html, wired to real Purchase Order,
 * Supplier, and Goods Receipt APIs.
 */
export function PurchasesModal({
  open,
  products,
  branchId,
  currency = 'PKR',
  onClose,
  onChanged,
  onOpenReceiveForPO,
  onOpenV21Op,
}: PurchasesModalProps) {
  const [view, setView] = useState<M4View>('orders');
  const [orders, setOrders] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [receipts, setReceipts] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [selectedSupplier, setSelectedSupplier] = useState<any | null>(null);

  // New PO draft state
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poSearch, setPoSearch] = useState('');
  const [poVariantId, setPoVariantId] = useState('');
  const [poQty, setPoQty] = useState('1');
  const [poCost, setPoCost] = useState('');
  const [poLines, setPoLines] = useState<
    Array<{ variantId: string; label: string; quantityOrdered: number; unitCost: number }>
  >([]);

  // New supplier state
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supCity, setSupCity] = useState('');
  const [supNotes, setSupNotes] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [poRes, supRes, recRes] = await Promise.all([
      stockApi.listPurchaseOrders({ status: 'all' }),
      stockApi.listSuppliers(),
      stockApi.listReceipts({ limit: 50 }),
    ]);
    setLoading(false);
    if (poRes.ok) setOrders(poRes.data?.purchaseOrders || []);
    if (supRes.ok) setSuppliers(supRes.data?.suppliers || []);
    if (recRes.ok) setReceipts(recRes.data?.receipts || []);
  }, []);

  useEffect(() => {
    if (open) {
      setView('orders');
      setSelectedOrder(null);
      setSelectedSupplier(null);
      setMsg(null);
      setIsError(false);
      void loadAll();
    }
  }, [open, loadAll]);

  const allVariants = useMemo(() => {
    const out: Array<{
      id: string;
      label: string;
      costPrice: number;
      search: string;
    }> = [];
    for (const p of products) {
      if (p.archivedAt) continue;
      for (const v of p.variants) {
        const label = `${p.name} · ${p.sku} · ${[v.colourName, v.sizeName].filter(Boolean).join(' / ') || 'One size'}`;
        out.push({
          id: v.id,
          label,
          costPrice: Number(v.costPrice || p.costPrice || 0),
          search: `${label} ${v.barcode || ''} ${v.sku || ''}`.toLowerCase(),
        });
      }
    }
    return out;
  }, [products]);

  const filteredVariants = useMemo(() => {
    const q = poSearch.trim().toLowerCase();
    if (!q) return allVariants.slice(0, 80);
    return allVariants.filter((v) => v.search.includes(q)).slice(0, 80);
  }, [allVariants, poSearch]);

  const openOrdersCount = useMemo(
    () => orders.filter((o) => ['draft', 'ordered', 'partial'].includes(o.status)).length,
    [orders]
  );

  const expectedUnits = useMemo(
    () =>
      orders
        .filter((o) => ['draft', 'ordered', 'partial'].includes(o.status))
        .reduce((sum, o) => {
          const items = o.items || [];
          return (
            sum +
            items.reduce(
              (s: number, it: any) =>
                s + Math.max(0, Number(it.quantityOrdered || 0) - Number(it.quantityReceived || 0)),
              0
            )
          );
        }, 0),
    [orders]
  );

  const totalPayable = useMemo(
    () =>
      receipts.reduce(
        (sum, r) => sum + Math.max(0, Number(r.totalCost || 0) - Number(r.paidAmount || 0)),
        0
      ),
    [receipts]
  );

  const supplierPayable = (sup: any) =>
    receipts
      .filter(
        (r) =>
          (sup.id && r.supplierId === sup.id) ||
          (r.supplierName && r.supplierName.toLowerCase() === String(sup.name || '').toLowerCase())
      )
      .reduce((sum, r) => sum + Math.max(0, Number(r.totalCost || 0) - Number(r.paidAmount || 0)), 0);

  const handleAddPoLine = () => {
    setMsg(null);
    const v = allVariants.find((x) => x.id === poVariantId);
    const q = Number(poQty);
    const c = Number(poCost || v?.costPrice || 0);
    if (!v) {
      setMsg('Choose an exact variant first.');
      setIsError(true);
      return;
    }
    if (!Number.isInteger(q) || q <= 0) {
      setMsg('Enter a whole quantity greater than 0.');
      setIsError(true);
      return;
    }
    if (!Number.isFinite(c) || c < 0) {
      setMsg('Enter a valid unit cost.');
      setIsError(true);
      return;
    }
    setPoLines((prev) => {
      const idx = prev.findIndex((l) => l.variantId === v.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantityOrdered: copy[idx].quantityOrdered + q, unitCost: c };
        return copy;
      }
      return [...prev, { variantId: v.id, label: v.label, quantityOrdered: q, unitCost: c }];
    });
    setPoQty('1');
  };

  const handleCreatePO = async () => {
    if (saving) return;
    if (!poSupplierId) {
      setMsg('Choose a supplier first.');
      setIsError(true);
      return;
    }
    if (poLines.length === 0) {
      setMsg('Add at least one variant line to the purchase order.');
      setIsError(true);
      return;
    }
    setSaving(true);
    setMsg(null);
    const res = await stockApi.createPurchaseOrder(
      {
        branchId: branchId || undefined,
        supplierId: poSupplierId,
        notes: poNotes.trim() || undefined,
        items: poLines.map((l) => ({
          variantId: l.variantId,
          quantityOrdered: l.quantityOrdered,
          unitCost: l.unitCost,
        })),
      },
      branchId
    );
    setSaving(false);
    if (!res.ok) {
      setMsg(res.error?.message || 'Could not create purchase order.');
      setIsError(true);
      return;
    }
    setPoLines([]);
    setPoNotes('');
    setView('orders');
    setIsError(false);
    setMsg(`Purchase order ${res.data?.purchaseOrder?.poNumber || ''} created.`);
    await loadAll();
    onChanged('Purchase order created.');
  };

  const handleSaveSupplier = async () => {
    if (saving) return;
    if (supName.trim().length < 2) {
      setMsg('Enter a supplier name (at least 2 characters).');
      setIsError(true);
      return;
    }
    setSaving(true);
    setMsg(null);
    const res = await stockApi.createSupplier({
      name: supName.trim(),
      phone: supPhone.trim() || undefined,
      city: supCity.trim() || undefined,
      notes: supNotes.trim() || undefined,
    });
    setSaving(false);
    if (!res.ok) {
      setMsg(res.error?.message || 'Could not save supplier.');
      setIsError(true);
      return;
    }
    setSupName('');
    setSupPhone('');
    setSupCity('');
    setSupNotes('');
    setIsError(false);
    setMsg('Supplier saved.');
    await loadAll();
    setView('suppliers');
  };

  const handleCancelOrder = async (poId: string) => {
    setSaving(true);
    const res = await stockApi.updatePurchaseOrderStatus(poId, 'cancelled');
    setSaving(false);
    if (!res.ok) {
      setMsg(res.error?.message || 'Could not close purchase order.');
      setIsError(true);
      return;
    }
    setIsError(false);
    setMsg('Purchase order closed.');
    await loadAll();
    setView('orders');
    setSelectedOrder(null);
  };

  const poTotalCost = poLines.reduce((s, l) => s + l.quantityOrdered * l.unitCost, 0);
  const poTotalUnits = poLines.reduce((s, l) => s + l.quantityOrdered, 0);

  return (
    <SfDialogShell
      open={open}
      id="m4-purchases"
      title="Purchases & suppliers"
      message={msg}
      isError={isError}
      onClose={onClose}
    >
      <div id="m4-main">
        <div className="m4-tabs">
          <button
            type="button"
            className={view === 'orders' || view === 'edit' || view === 'detail' ? 'sf-primary' : ''}
            onClick={() => {
              setView('orders');
              setMsg(null);
            }}
          >
            Purchase orders
          </button>
          <button
            type="button"
            className={
              view === 'suppliers' || view === 'supplier-new' || view === 'supplier-detail'
                ? 'sf-primary'
                : ''
            }
            onClick={() => {
              setView('suppliers');
              setMsg(null);
            }}
          >
            Suppliers
          </button>
        </div>

        <div className="m4-body">
          {loading ? (
            <p className="sf-help">Loading purchases &amp; suppliers...</p>
          ) : view === 'orders' ? (
            <>
              <div className="m4-summary">
                <div>
                  <small>Open orders</small>
                  <b>{openOrdersCount}</b>
                </div>
                <div>
                  <small>Expected units</small>
                  <b>{expectedUnits}</b>
                </div>
                <div>
                  <small>Supplier payable</small>
                  <b>{formatRs(totalPayable, currency)}</b>
                </div>
              </div>
              <button
                type="button"
                className="sf-primary"
                id="m4-new"
                onClick={() => {
                  setPoLines([]);
                  setPoNotes('');
                  setPoSupplierId(suppliers[0]?.id || '');
                  setView('edit');
                  setMsg(null);
                }}
              >
                + New purchase order
              </button>
              <p className="sf-help">
                Purchase orders track expected supplier deliveries before stock is received.
              </p>
              {orders.length === 0 ? (
                <div className="m4-empty">No purchase orders yet.</div>
              ) : (
                orders.map((o) => {
                  const ordered = (o.items || []).reduce(
                    (s: number, it: any) => s + Number(it.quantityOrdered || 0),
                    0
                  );
                  const received = (o.items || []).reduce(
                    (s: number, it: any) => s + Number(it.quantityReceived || 0),
                    0
                  );
                  return (
                    <button
                      key={o.id}
                      type="button"
                      className="m4-record"
                      onClick={() => {
                        setSelectedOrder(o);
                        setView('detail');
                        setMsg(null);
                      }}
                    >
                      <span>
                        <b>
                          {o.poNumber} · {o.supplierName}
                        </b>
                        <small>
                          {received}/{ordered} received · {o.status}
                        </small>
                      </span>
                      <span>
                        <b>{formatRs(o.totalCost || 0, currency)}</b>
                        <small>{o.createdAt ? new Date(o.createdAt).toLocaleDateString() : ''}</small>
                      </span>
                    </button>
                  );
                })
              )}
            </>
          ) : view === 'edit' ? (
            <>
              <button type="button" onClick={() => setView('orders')}>
                Back to orders
              </button>
              <h3>New purchase order</h3>
              <label>
                Supplier
                <select value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)}>
                  <option value="">Choose supplier</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={() => setView('supplier-new')}>
                + Add supplier
              </button>
              <label>
                Order reference / notes
                <input
                  placeholder="Optional reference or delivery note"
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                />
              </label>
              <label>
                Search product, article or barcode
                <input
                  placeholder="Search product or barcode"
                  value={poSearch}
                  onChange={(e) => setPoSearch(e.target.value)}
                />
              </label>
              <label>
                Variant
                <select
                  value={poVariantId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setPoVariantId(id);
                    const found = allVariants.find((x) => x.id === id);
                    if (found && found.costPrice > 0) setPoCost(String(found.costPrice));
                  }}
                >
                  <option value="">Choose exact variant</option>
                  {filteredVariants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="m4-two">
                <label>
                  Ordered quantity
                  <input
                    inputMode="numeric"
                    value={poQty}
                    onChange={(e) => setPoQty(e.target.value)}
                  />
                </label>
                <label>
                  Unit purchase cost · {currency}
                  <input
                    inputMode="decimal"
                    value={poCost}
                    onChange={(e) => setPoCost(e.target.value)}
                  />
                </label>
              </div>
              <button type="button" onClick={handleAddPoLine}>
                + Add line to order
              </button>
              <div id="m4-lines">
                {poLines.map((l, idx) => (
                  <div key={l.variantId} className="m4-entry">
                    <b>{l.label}</b>
                    <small>
                      {l.quantityOrdered} units × {formatRs(l.unitCost, currency)} ={' '}
                      {formatRs(l.quantityOrdered * l.unitCost, currency)}
                    </small>
                    <button
                      type="button"
                      onClick={() => setPoLines((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      Remove line
                    </button>
                  </div>
                ))}
              </div>
              <div className="m4-total">
                {poLines.length} lines · {poTotalUnits} units · {formatRs(poTotalCost, currency)}
              </div>
              <button
                type="button"
                className="sf-primary"
                disabled={saving || poLines.length === 0 || !poSupplierId}
                onClick={handleCreatePO}
              >
                {saving ? 'Creating...' : 'Create purchase order'}
              </button>
            </>
          ) : view === 'detail' && selectedOrder ? (
            <>
              <button type="button" onClick={() => setView('orders')}>
                Back to orders
              </button>
              <div className="sf-id">
                <b>
                  {selectedOrder.poNumber} · {selectedOrder.status}
                </b>
                <span>{selectedOrder.supplierName}</span>
              </div>
              <div className="m4-summary">
                <div>
                  <small>Ordered</small>
                  <b>
                    {(selectedOrder.items || []).reduce(
                      (s: number, l: any) => s + Number(l.quantityOrdered || 0),
                      0
                    )}
                  </b>
                </div>
                <div>
                  <small>Received</small>
                  <b>
                    {(selectedOrder.items || []).reduce(
                      (s: number, l: any) => s + Number(l.quantityReceived || 0),
                      0
                    )}
                  </b>
                </div>
                <div>
                  <small>Outstanding</small>
                  <b>
                    {(selectedOrder.items || []).reduce(
                      (s: number, l: any) =>
                        s +
                        Math.max(0, Number(l.quantityOrdered || 0) - Number(l.quantityReceived || 0)),
                      0
                    )}
                  </b>
                </div>
              </div>
              {(selectedOrder.items || []).map((l: any) => (
                <div key={l.id} className="m4-entry">
                  <b>
                    {l.productName} · {l.variantName}
                  </b>
                  <small>
                    Ordered {l.quantityOrdered} · Received {l.quantityReceived} · Cost{' '}
                    {formatRs(l.unitCost || 0, currency)}
                  </small>
                </div>
              ))}
              {['draft', 'ordered', 'partial'].includes(selectedOrder.status) ? (
                <div className="m4-two">
                  <button
                    type="button"
                    className="sf-primary"
                    onClick={() => {
                      onClose();
                      onOpenReceiveForPO(selectedOrder);
                    }}
                  >
                    Receive delivery
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleCancelOrder(selectedOrder.id)}
                  >
                    Close order
                  </button>
                </div>
              ) : null}
            </>
          ) : view === 'suppliers' ? (
            <>
              <button
                type="button"
                className="sf-primary"
                id="m4-add-supplier"
                onClick={() => {
                  setView('supplier-new');
                  setMsg(null);
                }}
              >
                + Add supplier
              </button>
              <p className="sf-help">
                Existing supplier invoices are grouped by supplier. Payments and returns use the
                same invoice records.
              </p>
              {suppliers.length === 0 ? (
                <div className="m4-empty">No supplier profiles yet.</div>
              ) : (
                suppliers.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className="m4-record"
                    onClick={() => {
                      setSelectedSupplier(a);
                      setView('supplier-detail');
                    }}
                  >
                    <span>
                      <b>{a.name}</b>
                      <small>{a.phone || 'No phone entered'}</small>
                    </span>
                    <span>
                      <b>{formatRs(supplierPayable(a), currency)}</b>
                      <small>Payable</small>
                    </span>
                  </button>
                ))
              )}
              <div className="m4-two">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenV21Op('Supplier payable');
                  }}
                >
                  Record supplier payment
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenV21Op('Supplier returns');
                  }}
                >
                  Return to supplier
                </button>
              </div>
            </>
          ) : view === 'supplier-new' ? (
            <>
              <button type="button" onClick={() => setView('suppliers')}>
                Back to suppliers
              </button>
              <label>
                Supplier name
                <input
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  placeholder="Supplier name"
                />
              </label>
              <label>
                Phone (optional)
                <input
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                  placeholder="Phone number"
                />
              </label>
              <label>
                City (optional)
                <input
                  value={supCity}
                  onChange={(e) => setSupCity(e.target.value)}
                  placeholder="City"
                />
              </label>
              <label>
                Notes (optional)
                <input
                  value={supNotes}
                  onChange={(e) => setSupNotes(e.target.value)}
                  placeholder="Payment terms or address"
                />
              </label>
              <button
                type="button"
                className="sf-primary"
                disabled={saving}
                onClick={handleSaveSupplier}
              >
                {saving ? 'Saving...' : 'Save supplier'}
              </button>
            </>
          ) : view === 'supplier-detail' && selectedSupplier ? (
            <>
              <button type="button" onClick={() => setView('suppliers')}>
                Back to suppliers
              </button>
              <div className="sf-id">
                <b>{selectedSupplier.name}</b>
                <span>
                  Outstanding payable {formatRs(supplierPayable(selectedSupplier), currency)}
                </span>
                {selectedSupplier.phone ? <span>Phone: {selectedSupplier.phone}</span> : null}
              </div>
              <h3>Purchase invoices</h3>
              {receipts
                .filter(
                  (r) =>
                    (selectedSupplier.id && r.supplierId === selectedSupplier.id) ||
                    (r.supplierName &&
                      r.supplierName.toLowerCase() ===
                        String(selectedSupplier.name || '').toLowerCase())
                )
                .map((r) => (
                  <div key={r.id} className="m4-record">
                    <span>
                      <b>{r.supplierInvoiceNumber || r.receiptNumber}</b>
                      <small>
                        {r.receiptNumber} · {formatRs(r.totalCost || 0, currency)}
                      </small>
                    </span>
                    <span>
                      <b>
                        {formatRs(
                          Math.max(0, Number(r.totalCost || 0) - Number(r.paidAmount || 0)),
                          currency
                        )}
                      </b>
                      <small>Payable</small>
                    </span>
                  </div>
                ))}
            </>
          ) : null}
        </div>
      </div>
    </SfDialogShell>
  );
}
