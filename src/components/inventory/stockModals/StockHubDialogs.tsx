'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { stockApi } from '@/lib/stockApi';
import {
  deptLabelFor,
  formatRs,
  getProductSizeGaps,
  m11FieldsFor,
  m11ProfileSummary,
  productCatKey,
  productUnitPlural,
  type BranchItem,
  type StockProduct,
  type StockVariant,
} from '../stockTypes';
import { SfDialogShell } from './SfDialogShell';

/* ============================================================================
 * 1. StocktakeHubDialog (#m6-stocktake / M6)
 * ============================================================================ */
export function StocktakeHubDialog({
  open,
  products,
  branchId,
  canWrite,
  onClose,
  onChanged,
}: {
  open: boolean;
  products: StockProduct[];
  branchId?: string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: (msg?: string) => void;
}) {
  const [countsHistory, setCountsHistory] = useState<any[]>([]);
  const [selectedProdId, setSelectedProdId] = useState('');
  const [draftCounts, setDraftCounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive !== false), [products]);

  const loadHistory = useCallback(async () => {
    const res = await stockApi.listStockCounts(branchId);
    if (res.ok) setCountsHistory(res.data?.counts || []);
  }, [branchId]);

  useEffect(() => {
    if (!open) return;
    setMsg(null);
    setIsError(false);
    void loadHistory();
    if (!selectedProdId && activeProducts[0]) {
      setSelectedProdId(activeProducts[0].id);
    }
  }, [open, activeProducts, selectedProdId, loadHistory]);

  const currentProduct = useMemo(
    () => activeProducts.find((p) => p.id === selectedProdId) || activeProducts[0] || null,
    [activeProducts, selectedProdId]
  );

  const reviewRows = useMemo(() => {
    if (!currentProduct) return [];
    return currentProduct.variants.map((v) => {
      const raw = draftCounts[v.id];
      const counted = raw === undefined || raw === '' ? v.onHand : Math.max(0, Math.floor(Number(raw) || 0));
      return {
        variant: v,
        expected: v.onHand,
        counted,
        diff: counted - v.onHand,
        touched: raw !== undefined && raw !== '',
      };
    });
  }, [currentProduct, draftCounts]);

  const touchedCount = reviewRows.filter((r) => r.touched).length;
  const totalVariance = reviewRows.reduce((s, r) => s + r.diff, 0);

  const handleCommit = async () => {
    if (!canWrite || !currentProduct) return;
    const toSubmit = reviewRows.filter((r) => r.touched || r.diff !== 0);
    const items = (toSubmit.length > 0 ? toSubmit : reviewRows).map((r) => ({
      variantId: r.variant.id,
      countedQty: r.counted,
      notes: notes.trim() || null,
    }));
    if (items.length === 0) return;

    setSaving(true);
    const res = await stockApi.createStockCount(
      {
        branchId: branchId || null,
        scopeMode: 'article',
        notes: notes.trim() || `Stocktake · ${currentProduct.name}`,
        commitNow: true,
        items,
      },
      branchId
    );
    setSaving(false);
    if (!res.ok) {
      setMsg(res.error?.message || 'Could not post stocktake.');
      setIsError(true);
      return;
    }
    setDraftCounts({});
    setNotes('');
    const success = `Stocktake committed for ${currentProduct.name} (${items.length} variants, net ${totalVariance >= 0 ? '+' : ''}${totalVariance}).`;
    setMsg(success);
    setIsError(false);
    await loadHistory();
    onChanged(success);
  };

  return (
    <SfDialogShell open={open} id="m6-stocktake" title="Stocktake" message={msg} isError={isError} onClose={onClose}>
      <div id="m6-main">
        <div className="m6-hero">
          <small>CYCLE COUNT &amp; AUDIT</small>
          <b>Count physical shelves by article</b>
          <p>Enter actual counted pairs/pieces for each size and colour, then post variances straight to stock.</p>
        </div>

        <label>
          Article to count
          <select
            value={currentProduct?.id || ''}
            onChange={(e) => {
              setSelectedProdId(e.target.value);
              setDraftCounts({});
            }}
          >
            {activeProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku}) · {p.totalOnHand} on hand
              </option>
            ))}
          </select>
        </label>

        {currentProduct && (
          <>
            <progress max={Math.max(1, reviewRows.length)} value={touchedCount} />
            <p className="m6-total">
              {touchedCount} of {reviewRows.length} variants entered · Net variance:{' '}
              {totalVariance >= 0 ? `+${totalVariance}` : totalVariance}
            </p>

            <div id="m6-lines">
              {reviewRows.map(({ variant, expected, counted, diff }) => (
                <div key={variant.id} className="m6-card">
                  <div className="m6-between">
                    <div>
                      <b>{[variant.colourName, variant.sizeName].filter(Boolean).join(' · ') || variant.variantName}</b>
                      <small style={{ display: 'block' }}>{variant.barcode || variant.sku || 'No barcode'}</small>
                    </div>
                    <div className="m6-review-values">
                      <span>
                        System <b>{expected}</b>
                      </span>
                      <span>
                        Counted <b>{counted}</b>
                      </span>
                      <span>
                        Diff{' '}
                        <b className={diff < 0 ? 'm6-negative' : diff > 0 ? 'm6-positive' : ''}>
                          {diff > 0 ? `+${diff}` : diff}
                        </b>
                      </span>
                    </div>
                  </div>
                  <label>
                    Physical count
                    <input
                      type="number"
                      min={0}
                      placeholder={String(expected)}
                      value={draftCounts[variant.id] ?? ''}
                      onChange={(e) => setDraftCounts((prev) => ({ ...prev, [variant.id]: e.target.value }))}
                    />
                  </label>
                </div>
              ))}
            </div>

            <label>
              Stocktake note
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Monthly shelf audit"
              />
            </label>

            <button type="button" className="sf-primary" disabled={saving || !canWrite} onClick={() => void handleCommit()}>
              {saving ? 'Posting stocktake…' : `Commit stocktake (${currentProduct.name})`}
            </button>
          </>
        )}

        {countsHistory.length > 0 && (
          <div className="m6-card">
            <h3>Recent stocktakes ({countsHistory.length})</h3>
            {countsHistory.slice(0, 6).map((c: any) => (
              <div key={c.id} className="m6-between" style={{ borderTop: '1px solid #E9E1D5', paddingTop: '6px' }}>
                <div>
                  <b>{c.countNumber || c.count_number || 'Stocktake'}</b>
                  <small style={{ display: 'block' }}>{c.notes || c.scopeMode || 'Count'}</small>
                </div>
                <small>{c.createdAt ? new Date(c.createdAt).toLocaleDateString() : ''}</small>
              </div>
            ))}
          </div>
        )}
      </div>
    </SfDialogShell>
  );
}

/* ============================================================================
 * 2. BranchesTransfersHubDialog (#m7-branches / M7)
 * ============================================================================ */
export function BranchesTransfersHubDialog({
  open,
  products,
  branches,
  branchId,
  initialProductId,
  canWrite,
  onClose,
  onChanged,
  onOpenV21Transfer,
}: {
  open: boolean;
  products: StockProduct[];
  branches: BranchItem[];
  branchId?: string;
  initialProductId?: string | null;
  canWrite: boolean;
  onClose: () => void;
  onChanged: (msg?: string) => void;
  onOpenV21Transfer: () => void;
}) {
  const [subTab, setSubTab] = useState<'overview' | 'inventory' | 'transfers' | 'history'>('overview');
  const [transfers, setTransfers] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!open) return;
    setSubTab(initialProductId ? 'inventory' : 'overview');
    if (initialProductId) {
      const p = products.find((x) => x.id === initialProductId);
      setSearch(p ? p.sku : '');
    } else {
      setSearch('');
    }
    void Promise.all([stockApi.listTransfers(), stockApi.listMovements({ limit: 40 }, branchId)]).then(
      ([tRes, mRes]) => {
        if (tRes.ok) setTransfers(tRes.data?.transfers || []);
        if (mRes.ok) setMovements(mRes.data?.movements || []);
      }
    );
  }, [open, initialProductId, products, branchId]);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive !== false), [products]);
  const totalAvailable = useMemo(() => activeProducts.reduce((s, p) => s + p.totalAvailable, 0), [activeProducts]);
  const totalInTransit = useMemo(() => activeProducts.reduce((s, p) => s + p.totalInTransit, 0), [activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeProducts.slice(0, 30);
    return activeProducts.filter(
      (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
    );
  }, [activeProducts, search]);

  return (
    <SfDialogShell open={open} id="m7-branches" title="Branches & transfers" onClose={onClose}>
      <div id="m7-main">
        <div className="m7-tabs">
          {(
            [
              ['overview', 'Overview'],
              ['inventory', 'Branch stock'],
              ['transfers', 'Transfers'],
              ['history', 'History'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={subTab === k} onClick={() => setSubTab(k)}>
              {label}
            </button>
          ))}
        </div>

        <div className="m7-summary">
          <div>
            <small>Branches</small>
            <b>{branches.length || 1}</b>
          </div>
          <div>
            <small>Available stock</small>
            <b>{totalAvailable}</b>
          </div>
          <div>
            <small>In transit</small>
            <b>{totalInTransit}</b>
          </div>
          <div>
            <small>Transfers</small>
            <b>{transfers.length}</b>
          </div>
        </div>

        {subTab === 'overview' && (
          <>
            {branches.map((b) => (
              <div key={b.id} className="m6-card">
                <div className="m6-between">
                  <b>
                    {b.name} {b.isMain ? '(Main)' : ''}
                  </b>
                  <small>{b.id === branchId ? 'Active branch' : b.code || 'Branch'}</small>
                </div>
              </div>
            ))}
            {canWrite && (
              <button
                type="button"
                className="sf-primary"
                onClick={() => {
                  onClose();
                  onOpenV21Transfer();
                }}
              >
                + New branch transfer
              </button>
            )}
          </>
        )}

        {subTab === 'inventory' && (
          <>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter articles by name or SKU"
            />
            <div id="m7-inventory-list">
              {filteredProducts.map((p) => (
                <div key={p.id} className="m6-card">
                  <div className="m6-between">
                    <div>
                      <b>{p.name}</b>
                      <small style={{ display: 'block' }}>{p.sku}</small>
                    </div>
                    <b>
                      {p.totalAvailable} avail · {p.totalInTransit} in transit
                    </b>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {subTab === 'transfers' && (
          <div id="m7-transfer-list">
            {canWrite && (
              <button
                type="button"
                className="sf-primary"
                onClick={() => {
                  onClose();
                  onOpenV21Transfer();
                }}
              >
                Create transfer
              </button>
            )}
            {transfers.length === 0 ? (
              <p className="sf-help">No branch transfers recorded yet.</p>
            ) : (
              transfers.map((t: any) => (
                <div key={t.id} className="m6-card">
                  <div className="m6-between">
                    <b>{t.transferNumber || t.transfer_number || 'Transfer'}</b>
                    <small>{t.status || 'completed'}</small>
                  </div>
                  <small>
                    {t.fromBranchName || 'Source'} → {t.toBranchName || 'Destination'}
                  </small>
                  {t.notes && <small>{t.notes}</small>}
                </div>
              ))
            )}
          </div>
        )}

        {subTab === 'history' && (
          <div id="m7-history-list">
            {movements.length === 0 ? (
              <p className="sf-help">No recent branch stock movements.</p>
            ) : (
              movements.slice(0, 20).map((m: any) => (
                <div key={m.id} className="sc-history-row" style={{ margin: 0 }}>
                  <b>
                    {m.productName || m.sku || 'Item'} · {m.movementType || m.movement_type}
                  </b>
                  <small>
                    Qty: {Number(m.qtyDelta ?? m.qty_delta ?? 0) > 0 ? '+' : ''}
                    {m.qtyDelta ?? m.qty_delta ?? 0} · {m.reason || m.notes || 'Stock update'}
                  </small>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </SfDialogShell>
  );
}

/* ============================================================================
 * 3. OffersWholesaleHubDialog (#m8-offers / M8)
 * ============================================================================ */
export function OffersWholesaleHubDialog({
  open,
  products,
  branchId,
  currency = 'PKR',
  canWrite,
  onClose,
  onChanged,
}: {
  open: boolean;
  products: StockProduct[];
  branchId?: string;
  currency?: string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: (msg?: string) => void;
}) {
  const [selectedProdId, setSelectedProdId] = useState('');
  const [saleDraft, setSaleDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive !== false), [products]);
  const offerProducts = useMemo(
    () => activeProducts.filter((p) => p.hasOffer || (p.salePrice !== null && p.salePrice > 0 && p.salePrice < p.sellingPrice)),
    [activeProducts]
  );

  useEffect(() => {
    if (!open) return;
    setMsg(null);
    setIsError(false);
    if (!selectedProdId && activeProducts[0]) {
      setSelectedProdId(activeProducts[0].id);
      setSaleDraft(activeProducts[0].salePrice ? String(activeProducts[0].salePrice) : '');
    }
  }, [open, activeProducts, selectedProdId]);

  const applyOffer = async (prod: StockProduct, nextSalePrice: number | null) => {
    if (!canWrite) return;
    if (nextSalePrice !== null && nextSalePrice >= prod.sellingPrice) {
      setMsg('Sale / clearance price must be lower than regular selling price.');
      setIsError(true);
      return;
    }
    setSaving(true);
    const res = await stockApi.updateProduct(
      prod.id,
      { salePrice: nextSalePrice, applyPricesToVariants: true },
      branchId
    );
    setSaving(false);
    if (!res.ok) {
      setMsg(res.error?.message || 'Could not update offer price.');
      setIsError(true);
      return;
    }
    const text =
      nextSalePrice === null
        ? `Removed clearance price on ${prod.name}.`
        : `Set offer price ${formatRs(nextSalePrice, currency)} on ${prod.name}.`;
    setMsg(text);
    setIsError(false);
    onChanged(text);
  };

  const selectedProd = activeProducts.find((p) => p.id === selectedProdId) || null;

  return (
    <SfDialogShell open={open} id="m8-offers" title="Offers & wholesale" message={msg} isError={isError} onClose={onClose}>
      <div id="m8-content">
        <div className="m8-summary">
          <div>
            <small>Active offers</small>
            <b>{offerProducts.length}</b>
          </div>
          <div>
            <small>Total catalogue</small>
            <b>{activeProducts.length}</b>
          </div>
        </div>

        {canWrite && (
          <div className="m8-card">
            <b>Set or clear article offer / clearance price</b>
            <label>
              Article
              <select
                value={selectedProdId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedProdId(id);
                  const found = activeProducts.find((p) => p.id === id);
                  setSaleDraft(found?.salePrice ? String(found.salePrice) : '');
                }}
              >
                {activeProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku}) · Reg {formatRs(p.sellingPrice, currency)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Offer / clearance price ({currency}) — leave blank to remove
              <input
                type="number"
                min={0}
                value={saleDraft}
                onChange={(e) => setSaleDraft(e.target.value)}
                placeholder={selectedProd ? `Below ${selectedProd.sellingPrice}` : ''}
              />
            </label>
            <div className="m8-actions">
              <button
                type="button"
                className="sf-primary"
                disabled={saving || !selectedProd}
                onClick={() =>
                  selectedProd &&
                  void applyOffer(selectedProd, saleDraft.trim() ? Number(saleDraft) : null)
                }
              >
                {saving ? 'Saving…' : 'Apply offer price'}
              </button>
              <button
                type="button"
                disabled={saving || !selectedProd || !selectedProd.salePrice}
                onClick={() => selectedProd && void applyOffer(selectedProd, null)}
              >
                Clear offer
              </button>
            </div>
          </div>
        )}

        <div className="m8-stack">
          <b>Articles currently on offer ({offerProducts.length})</b>
          {offerProducts.length === 0 ? (
            <p className="sf-help">No clearance or sale offers active right now.</p>
          ) : (
            offerProducts.map((p) => (
              <div key={p.id} className="m8-card">
                <div className="m8-top">
                  <b>{p.name}</b>
                  <span className="m8-status">
                    {formatRs(p.salePrice || 0, currency)} (was {formatRs(p.sellingPrice, currency)})
                  </span>
                </div>
                <small>
                  {p.sku} · {p.totalAvailable} {productUnitPlural(p.productType)} available
                </small>
                {canWrite && (
                  <button type="button" disabled={saving} onClick={() => void applyOffer(p, null)}>
                    End offer
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </SfDialogShell>
  );
}

/* ============================================================================
 * 4. SmartReplenishmentHubDialog (#m9-replenishment / M9)
 * ============================================================================ */
export function SmartReplenishmentHubDialog({
  open,
  products,
  branchId,
  currency = 'PKR',
  canWrite,
  onClose,
  onChanged,
  onOpenPurchases,
}: {
  open: boolean;
  products: StockProduct[];
  branchId?: string;
  currency?: string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: (msg?: string) => void;
  onOpenPurchases: () => void;
}) {
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [selectedVariantIds, setSelectedVariantIds] = useState<Set<string>>(new Set());
  const [orderQtys, setOrderQtys] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive !== false), [products]);

  const reorderCandidates = useMemo(() => {
    const list: Array<{
      product: StockProduct;
      variant: StockVariant;
      reorderLevel: number;
      suggestedQty: number;
    }> = [];
    for (const p of activeProducts) {
      for (const v of p.variants) {
        const minLvl = Math.max(1, v.reorderLevel || 2);
        if (v.available <= minLvl) {
          const suggested = Math.max(2, minLvl * 2 - v.available);
          list.push({ product: p, variant: v, reorderLevel: minLvl, suggestedQty: suggested });
        }
      }
    }
    list.sort((a, b) => a.variant.available - b.variant.available);
    return list;
  }, [activeProducts]);

  useEffect(() => {
    if (!open) return;
    setMsg(null);
    setIsError(false);
    void stockApi.listSuppliers().then((res) => {
      if (res.ok) setSuppliers(res.data?.suppliers || []);
    });
    const initialSel = new Set(reorderCandidates.slice(0, 12).map((c) => c.variant.id));
    setSelectedVariantIds(initialSel);
    const initialQtys: Record<string, string> = {};
    for (const c of reorderCandidates) {
      initialQtys[c.variant.id] = String(c.suggestedQty);
    }
    setOrderQtys(initialQtys);
  }, [open, reorderCandidates]);

  const selectedItems = useMemo(
    () =>
      reorderCandidates
        .filter((c) => selectedVariantIds.has(c.variant.id))
        .map((c) => ({
          ...c,
          qty: Math.max(1, Math.floor(Number(orderQtys[c.variant.id] || c.suggestedQty) || 1)),
        })),
    [reorderCandidates, selectedVariantIds, orderQtys]
  );

  const estCost = useMemo(
    () => selectedItems.reduce((s, i) => s + i.qty * (i.variant.costPrice || i.product.costPrice || 0), 0),
    [selectedItems]
  );

  const handleCreatePO = async () => {
    if (!canWrite) return;
    if (selectedItems.length === 0) {
      setMsg('Select at least one variant to reorder.');
      setIsError(true);
      return;
    }
    if (!supplierId && !supplierName.trim()) {
      setMsg('Select a supplier or enter a supplier name for the Purchase Order.');
      setIsError(true);
      return;
    }
    setSaving(true);
    const res = await stockApi.createPurchaseOrder(
      {
        branchId: branchId || null,
        supplierId: supplierId || null,
        supplierName: !supplierId ? supplierName.trim() : null,
        notes: 'Created from Smart replenishment',
        items: selectedItems.map((i) => ({
          variantId: i.variant.id,
          quantityOrdered: i.qty,
          unitCost: i.variant.costPrice || i.product.costPrice || 0,
        })),
      },
      branchId
    );
    setSaving(false);
    if (!res.ok) {
      setMsg(res.error?.message || 'Could not create Purchase Order.');
      setIsError(true);
      return;
    }
    const text = `Created Purchase Order (${selectedItems.length} variants, est. ${formatRs(estCost, currency)}).`;
    setMsg(text);
    setIsError(false);
    onChanged(text);
  };

  return (
    <SfDialogShell open={open} id="m9-replenishment" title="Smart replenishment" message={msg} isError={isError} onClose={onClose}>
      <div id="m9-main">
        <div className="m9-summary">
          <div>
            <small>Variants needing stock</small>
            <b>{reorderCandidates.length}</b>
          </div>
          <div>
            <small>Sold out now</small>
            <b>{reorderCandidates.filter((c) => c.variant.available <= 0).length}</b>
          </div>
        </div>

        {reorderCandidates.length === 0 ? (
          <div className="m9-card">
            <b>All variants are above reorder levels</b>
            <small>No low-stock or sold-out variants need reordering right now.</small>
          </div>
        ) : (
          <>
            {canWrite && (
              <div className="m9-card">
                <b>Create Purchase Order from selected variants</b>
                <div className="m9-two">
                  <label>
                    Supplier
                    <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                      <option value="">New supplier name</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!supplierId && (
                    <label>
                      Supplier name
                      <input
                        type="text"
                        value={supplierName}
                        onChange={(e) => setSupplierName(e.target.value)}
                        placeholder="Supplier name"
                      />
                    </label>
                  )}
                </div>
                <div className="m9-total">
                  {selectedItems.length} selected · Est. PO total: {formatRs(estCost, currency)}
                </div>
                <div className="m9-actions">
                  <button type="button" className="sf-primary" disabled={saving} onClick={() => void handleCreatePO()}>
                    {saving ? 'Creating PO…' : 'Create purchase order'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenPurchases();
                    }}
                  >
                    View purchase orders
                  </button>
                </div>
              </div>
            )}

            <div id="m9-results">
              {reorderCandidates.slice(0, 40).map((c) => {
                const checked = selectedVariantIds.has(c.variant.id);
                return (
                  <div key={c.variant.id} className="m9-card">
                    <label className="m9-check">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setSelectedVariantIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(c.variant.id);
                            else next.delete(c.variant.id);
                            return next;
                          });
                        }}
                      />
                      <div>
                        <b>
                          {c.product.name} · {[c.variant.colourName, c.variant.sizeName].filter(Boolean).join(' · ')}
                        </b>
                        <small>{c.product.sku}</small>
                      </div>
                    </label>
                    <div className="m9-metrics">
                      <div>
                        <small>Available</small>
                        <b className="m9-needed">{c.variant.available}</b>
                      </div>
                      <div>
                        <small>Reorder at</small>
                        <b>{c.reorderLevel}</b>
                      </div>
                      <div>
                        <small>Unit cost</small>
                        <b>{formatRs(c.variant.costPrice || c.product.costPrice, currency)}</b>
                      </div>
                      <div>
                        <small>Order qty</small>
                        <input
                          type="number"
                          min={1}
                          value={orderQtys[c.variant.id] ?? String(c.suggestedQty)}
                          onChange={(e) =>
                            setOrderQtys((prev) => ({ ...prev, [c.variant.id]: e.target.value }))
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </SfDialogShell>
  );
}

/* ============================================================================
 * 5. InventoryAnalyticsHubDialog (#m10-analytics / M10)
 * ============================================================================ */
export function InventoryAnalyticsHubDialog({
  open,
  products,
  branchId,
  currency = 'PKR',
  canWrite,
  onClose,
  onChanged,
}: {
  open: boolean;
  products: StockProduct[];
  branchId?: string;
  currency?: string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: (msg?: string) => void;
}) {
  const [subTab, setSubTab] = useState<'overview' | 'valuation' | 'gaps' | 'export'>('overview');
  const [costDrafts, setCostDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive !== false), [products]);

  const metrics = useMemo(() => {
    let costValue = 0;
    let retailValue = 0;
    let totalUnits = 0;
    let missingCostCount = 0;
    const byDept = new Map<string, { label: string; units: number; retail: number }>();

    for (const p of activeProducts) {
      const dept = deptLabelFor(p);
      const entry = byDept.get(dept) || { label: dept, units: 0, retail: 0 };
      if (p.costPrice <= 0 && p.totalOnHand > 0) missingCostCount++;
      for (const v of p.variants) {
        const u = Math.max(0, v.onHand);
        totalUnits += u;
        costValue += u * (v.costPrice || p.costPrice || 0);
        retailValue += u * (v.salePrice || v.sellingPrice || p.sellingPrice || 0);
        entry.units += u;
        entry.retail += u * (v.salePrice || v.sellingPrice || p.sellingPrice || 0);
      }
      byDept.set(dept, entry);
    }

    const estMargin = retailValue > 0 ? Math.round(((retailValue - costValue) / retailValue) * 100) : 0;
    return {
      costValue,
      retailValue,
      totalUnits,
      missingCostCount,
      estMargin,
      deptBreakdown: Array.from(byDept.values()).sort((a, b) => b.retail - a.retail),
    };
  }, [activeProducts]);

  const missingCostProducts = useMemo(
    () => activeProducts.filter((p) => p.costPrice <= 0),
    [activeProducts]
  );

  const saveCostBasis = async (p: StockProduct) => {
    const val = Number(costDrafts[p.id]);
    if (!Number.isFinite(val) || val < 0) return;
    setSavingId(p.id);
    const res = await stockApi.updateProduct(p.id, { costPrice: val, applyPricesToVariants: true }, branchId);
    setSavingId(null);
    if (res.ok) {
      setMsg(`Updated cost basis for ${p.name} to ${formatRs(val, currency)}.`);
      onChanged(`Updated cost basis for ${p.name}.`);
    }
  };

  const downloadCsv = () => {
    const rows = [
      ['SKU', 'Article', 'Department', 'Category', 'Available', 'OnHand', 'CostPrice', 'SellingPrice', 'RetailValue'],
      ...activeProducts.map((p) => [
        p.sku,
        p.name,
        deptLabelFor(p),
        p.categoryPath || '',
        String(p.totalAvailable),
        String(p.totalOnHand),
        String(p.costPrice),
        String(p.sellingPrice),
        String(p.totalOnHand * p.sellingPrice),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zyro-stock-valuation-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg('Exported stock valuation CSV.');
  };

  return (
    <SfDialogShell open={open} id="m10-analytics" title="Inventory analytics" message={msg} onClose={onClose}>
      <div id="m10-main">
        <div className="m10-hero">
          <small>VALUATION &amp; MARGIN</small>
          <b>{formatRs(metrics.retailValue, currency)} retail value</b>
          <p>
            Cost value: {formatRs(metrics.costValue, currency)} · Est. gross margin: {metrics.estMargin}% across{' '}
            {metrics.totalUnits} units.
          </p>
        </div>

        <div className="m10-tabs">
          {(
            [
              ['overview', 'Overview'],
              ['valuation', 'Valuation'],
              ['gaps', `Cost gaps (${missingCostProducts.length})`],
              ['export', 'Export'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={subTab === k} onClick={() => setSubTab(k)}>
              {label}
            </button>
          ))}
        </div>

        {subTab === 'overview' && (
          <>
            <div className="m10-two">
              <div className="m10-kpi">
                <small>Cost valuation</small>
                <b>{formatRs(metrics.costValue, currency)}</b>
              </div>
              <div className="m10-kpi">
                <small>Retail valuation</small>
                <b>{formatRs(metrics.retailValue, currency)}</b>
              </div>
            </div>
            <div className="m10-card">
              <b>Value by department</b>
              {metrics.deptBreakdown.map((d) => {
                const pct = metrics.retailValue > 0 ? Math.round((d.retail / metrics.retailValue) * 100) : 0;
                return (
                  <div key={d.label} style={{ display: 'grid', gap: '4px' }}>
                    <div className="m10-line">
                      <span>
                        <b>{d.label}</b> ({d.units} units)
                      </span>
                      <span>
                        {formatRs(d.retail, currency)} · {pct}%
                      </span>
                    </div>
                    <div className="m10-bar">
                      <i style={{ width: `${Math.max(4, pct)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {subTab === 'valuation' && (
          <div id="m10-results">
            {activeProducts
              .slice()
              .sort((a, b) => b.totalOnHand * b.sellingPrice - a.totalOnHand * a.sellingPrice)
              .slice(0, 25)
              .map((p) => (
                <div key={p.id} className="m10-card">
                  <div className="m10-line">
                    <b>{p.name}</b>
                    <b>{formatRs(p.totalOnHand * p.sellingPrice, currency)}</b>
                  </div>
                  <small>
                    {p.sku} · {p.totalOnHand} on hand · Cost {formatRs(p.costPrice, currency)} · Retail{' '}
                    {formatRs(p.sellingPrice, currency)}
                  </small>
                </div>
              ))}
          </div>
        )}

        {subTab === 'gaps' && (
          <div id="m10-results">
            {missingCostProducts.length === 0 ? (
              <div className="m10-card">
                <b>All active articles have a cost price set.</b>
              </div>
            ) : (
              missingCostProducts.map((p) => (
                <div key={p.id} className="m10-card">
                  <b>
                    {p.name} ({p.sku})
                  </b>
                  <small>
                    Retail {formatRs(p.sellingPrice, currency)} · {p.totalOnHand} on hand
                  </small>
                  {canWrite && (
                    <div className="m10-two">
                      <input
                        type="number"
                        min={0}
                        placeholder="Enter unit cost"
                        value={costDrafts[p.id] ?? ''}
                        onChange={(e) => setCostDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      />
                      <button
                        type="button"
                        className="sf-primary"
                        disabled={savingId === p.id}
                        onClick={() => void saveCostBasis(p)}
                      >
                        {savingId === p.id ? 'Saving…' : 'Save cost'}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {subTab === 'export' && (
          <div className="m10-card">
            <b>Download live stock valuation CSV</b>
            <small>Exports all {activeProducts.length} active articles with on-hand, cost, and retail value.</small>
            <button type="button" className="sf-primary" onClick={downloadCsv}>
              Download CSV report
            </button>
          </div>
        )}
      </div>
    </SfDialogShell>
  );
}

/* ============================================================================
 * 6. FootwearBagsHubDialog (#m11-footwear / M11)
 * ============================================================================ */
export function FootwearBagsHubDialog({
  open,
  products,
  branchId,
  canWrite,
  onClose,
  onChanged,
  onOpenProduct,
}: {
  open: boolean;
  products: StockProduct[];
  branchId?: string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: (msg?: string) => void;
  onOpenProduct: (productId: string, variantId?: string) => void;
}) {
  const [view, setView] = useState<'health' | 'profiles'>('health');
  const [editingProd, setEditingProd] = useState<StockProduct | null>(null);
  const [draftProfile, setDraftProfile] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const activeProducts = useMemo(() => products.filter((p) => p.isActive !== false), [products]);
  const brokenRuns = useMemo(() => activeProducts.filter((p) => getProductSizeGaps(p).length > 0), [activeProducts]);

  const startProfileEdit = (p: StockProduct) => {
    setEditingProd(p);
    const next: Record<string, string> = {};
    for (const [key] of m11FieldsFor(productCatKey(p))) {
      next[key] = String(p.retailProfile?.[key] ?? (key === 'brand' ? p.brand || '' : ''));
    }
    setDraftProfile(next);
  };

  const saveProfile = async () => {
    if (!editingProd || !canWrite) return;
    setSaving(true);
    const res = await stockApi.updateProduct(
      editingProd.id,
      {
        brand: draftProfile.brand?.trim() || editingProd.brand,
        retailProfile: { ...(editingProd.retailProfile || {}), ...draftProfile },
      },
      branchId
    );
    setSaving(false);
    if (res.ok) {
      setMsg(`Saved retail profile for ${editingProd.name}.`);
      setEditingProd(null);
      onChanged(`Updated profile for ${editingProd.name}.`);
    }
  };

  return (
    <SfDialogShell open={open} id="m11-footwear" title="Footwear & bags" message={msg} onClose={onClose}>
      <div id="m11-main">
        <div className="m11-hero">
          <small>MERCHANDISING &amp; SIZE RUNS</small>
          <b>{brokenRuns.length} articles with broken size runs</b>
          <span>Inspect missing core sizes and maintain style, material, origin, and season metadata.</span>
        </div>

        <div className="m11-two">
          <button type="button" aria-pressed={view === 'health'} onClick={() => setView('health')}>
            Size-run health
          </button>
          <button type="button" aria-pressed={view === 'profiles'} onClick={() => setView('profiles')}>
            Product profiles
          </button>
        </div>

        {editingProd ? (
          <div className="m11-card">
            <b>Edit profile · {editingProd.name}</b>
            <div className="m11-field-grid">
              {m11FieldsFor(productCatKey(editingProd)).map(([key, label, opts]) => (
                <label key={key}>
                  {label}
                  {opts ? (
                    <select
                      value={draftProfile[key] || ''}
                      onChange={(e) => setDraftProfile((prev) => ({ ...prev, [key]: e.target.value }))}
                    >
                      <option value="">Not set</option>
                      {opts.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={draftProfile[key] || ''}
                      onChange={(e) => setDraftProfile((prev) => ({ ...prev, [key]: e.target.value }))}
                    />
                  )}
                </label>
              ))}
            </div>
            <div className="m11-two">
              <button type="button" className="sf-primary" disabled={saving} onClick={() => void saveProfile()}>
                {saving ? 'Saving…' : 'Save profile'}
              </button>
              <button type="button" onClick={() => setEditingProd(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div id="m11-results">
            {(view === 'health' ? (brokenRuns.length > 0 ? brokenRuns : activeProducts) : activeProducts)
              .slice(0, 24)
              .map((p) => {
                const gaps = getProductSizeGaps(p);
                return (
                  <div key={p.id} className="m11-card">
                    <div className="m11-line">
                      <div>
                        <strong>{p.name}</strong>
                        <small>
                          {p.sku} · {deptLabelFor(p)} · {m11ProfileSummary(p.retailProfile)}
                        </small>
                      </div>
                      <div className="m11-stats">
                        <span>{p.totalAvailable} avail</span>
                        {gaps.length > 0 && <span className="m11-zero">{gaps.length} missing sizes</span>}
                      </div>
                    </div>
                    <div className="m11-two">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenProduct(p.id);
                        }}
                      >
                        Open article
                      </button>
                      {canWrite && (
                        <button type="button" onClick={() => startProfileEdit(p)}>
                          Edit profile
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>
    </SfDialogShell>
  );
}

/* ============================================================================
 * 7. InventoryAssistantHubDialog (#m12-assistant / M12)
 * ============================================================================ */
export function InventoryAssistantHubDialog({
  open,
  products,
  onClose,
  onAction,
}: {
  open: boolean;
  products: StockProduct[];
  onClose: () => void;
  onAction: (target: 'replenishment' | 'analytics' | 'quarantine' | 'reservations' | 'labels' | 'footwear') => void;
}) {
  const activeProducts = useMemo(() => products.filter((p) => p.isActive !== false), [products]);

  const insights = useMemo(() => {
    let soldOutVars = 0;
    let lastUnitVars = 0;
    let pendingLabels = 0;
    let quarantined = 0;
    let reserved = 0;
    let missingCost = 0;
    let brokenRuns = 0;

    for (const p of activeProducts) {
      if (p.costPrice <= 0 && p.totalOnHand > 0) missingCost++;
      if (getProductSizeGaps(p).length > 0) brokenRuns++;
      pendingLabels += p.totalPendingLabels;
      quarantined += p.totalQuarantined;
      reserved += p.totalReserved;
      for (const v of p.variants) {
        if (v.available <= 0) soldOutVars++;
        else if (v.available === 1) lastUnitVars++;
      }
    }

    const cards: Array<{
      priority: '1' | '2' | '3';
      tag: string;
      title: string;
      body: string;
      cta: string;
      target: 'replenishment' | 'analytics' | 'quarantine' | 'reservations' | 'labels' | 'footwear';
    }> = [];

    if (soldOutVars > 0 || lastUnitVars > 0) {
      cards.push({
        priority: '1',
        tag: 'PURCHASING',
        title: `${soldOutVars} sold-out & ${lastUnitVars} last-unit variants`,
        body: 'Review reorder quantities and generate a supplier purchase order before fast-moving sizes run dry.',
        cta: 'Open Smart replenishment',
        target: 'replenishment',
      });
    }
    if (pendingLabels > 0) {
      cards.push({
        priority: '2',
        tag: 'LABELS',
        title: `${pendingLabels} barcode stickers waiting to print`,
        body: 'Print pending stickers so newly received stock scans cleanly at checkout.',
        cta: 'Open Pending labels',
        target: 'labels',
      });
    }
    if (brokenRuns > 0) {
      cards.push({
        priority: '2',
        tag: 'SIZE RUNS',
        title: `${brokenRuns} footwear articles have broken size runs`,
        body: 'Inspect missing sizes by colour and fill gaps or move remnants to clearance.',
        cta: 'Open Footwear & bags',
        target: 'footwear',
      });
    }
    if (missingCost > 0) {
      cards.push({
        priority: '2',
        tag: 'VALUATION',
        title: `${missingCost} articles are missing unit cost`,
        body: 'Add cost prices so profit margin and stock valuation stay accurate.',
        cta: 'Fix cost gaps',
        target: 'analytics',
      });
    }
    if (quarantined > 0) {
      cards.push({
        priority: '1',
        tag: 'QUARANTINE',
        title: `${quarantined} damaged units in quarantine`,
        body: 'Release repaired stock back to sellable or write off permanently damaged items.',
        cta: 'Review quarantine',
        target: 'quarantine',
      });
    }
    if (reserved > 0) {
      cards.push({
        priority: '3',
        tag: 'RESERVATIONS',
        title: `${reserved} units currently held on reservation`,
        body: 'Release expired customer holds to make pairs available for walk-in buyers.',
        cta: 'Review reservations',
        target: 'reservations',
      });
    }

    return { soldOutVars, lastUnitVars, pendingLabels, brokenRuns, cards };
  }, [activeProducts]);

  return (
    <SfDialogShell open={open} id="m12-assistant" title="Inventory assistant" onClose={onClose}>
      <div id="m12-main">
        <div className="m12-hero">
          <small>LIVE STOCK DIAGNOSTICS</small>
          <b>
            {insights.cards.length} priority action{insights.cards.length === 1 ? '' : 's'}
          </b>
          <span>Calculated from your live inventory, pending labels, size runs, and valuation data.</span>
        </div>

        <div className="m12-grid">
          <button
            type="button"
            className="m12-kpi"
            onClick={() => {
              onClose();
              onAction('replenishment');
            }}
          >
            <small>Sold out / last unit</small>
            <b>{insights.soldOutVars + insights.lastUnitVars}</b>
          </button>
          <button
            type="button"
            className="m12-kpi"
            onClick={() => {
              onClose();
              onAction('labels');
            }}
          >
            <small>Pending stickers</small>
            <b>{insights.pendingLabels}</b>
          </button>
        </div>

        <div id="m12-results">
          {insights.cards.length === 0 ? (
            <div className="m12-card">
              <b>Inventory looks healthy</b>
              <p>No urgent stockouts, pending sticker backlogs, or missing cost fields detected.</p>
            </div>
          ) : (
            insights.cards.map((c, idx) => (
              <div key={idx} className="m12-card">
                <div className="m12-top">
                  <b>{c.title}</b>
                  <span className="m12-tag" data-priority={c.priority}>
                    {c.tag}
                  </span>
                </div>
                <p>{c.body}</p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAction(c.target);
                  }}
                >
                  {c.cta}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </SfDialogShell>
  );
}

/* ============================================================================
 * 8. StockHistoryDialog (#sc-history)
 * ============================================================================ */
export function StockHistoryDialog({
  open,
  productId,
  productName,
  branchId,
  onClose,
  onBackToProduct,
}: {
  open: boolean;
  productId?: string | null;
  productName?: string | null;
  branchId?: string;
  onClose: () => void;
  onBackToProduct?: (productId: string) => void;
}) {
  const [movements, setMovements] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    void stockApi
      .listMovements({ productId: productId || undefined, limit: 80 }, branchId)
      .then((res) => {
        setLoading(false);
        if (res.ok) setMovements(res.data?.movements || []);
      });
  }, [open, productId, branchId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return movements;
    return movements.filter((m) =>
      `${m.productName || ''} ${m.sku || ''} ${m.variantName || ''} ${m.movementType || ''} ${m.reason || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [movements, search]);

  return (
    <SfDialogShell
      open={open}
      id="sc-history"
      title={productName ? `Stock history · ${productName}` : 'Stock history'}
      onClose={onClose}
    >
      {productId && onBackToProduct && (
        <button
          id="m1-history-back"
          type="button"
          onClick={() => {
            onClose();
            onBackToProduct(productId);
          }}
        >
          ← Back to article
        </button>
      )}
      <label>
        Filter movements
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search article, movement type or reason"
        />
      </label>

      {loading ? (
        <p className="sf-help">Loading stock movement history…</p>
      ) : filtered.length === 0 ? (
        <p className="sf-help">No stock movements recorded yet.</p>
      ) : (
        <div>
          {filtered.map((m: any) => {
            const delta = Number(m.qtyDelta ?? m.qty_delta ?? 0);
            return (
              <div key={m.id} className="sc-history-row">
                <b>
                  {m.productName || m.sku || 'Variant'} · {m.variantName || [m.colourName, m.sizeName].filter(Boolean).join(' · ')}
                </b>
                <div>
                  <span>{String(m.movementType || m.movement_type || 'movement').replace(/_/g, ' ')}</span>
                  <span>{delta >= 0 ? `+${delta}` : delta}</span>
                  {m.afterQty !== undefined && <span>On hand: {m.afterQty}</span>}
                </div>
                <small>
                  {m.reason || m.notes || 'Recorded'} ·{' '}
                  {m.createdAt ? new Date(m.createdAt).toLocaleString() : ''}
                </small>
              </div>
            );
          })}
        </div>
      )}
    </SfDialogShell>
  );
}
