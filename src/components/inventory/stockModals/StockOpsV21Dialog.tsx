'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { stockApi } from '@/lib/stockApi';
import {
  formatRs,
  productUnitPlural,
  type BranchItem,
  type StockProduct,
  type StockVariant,
} from '../stockTypes';
import { V21DialogShell } from './SfDialogShell';

export type V21TabKey =
  | 'overview'
  | 'catalogue'
  | 'offers'
  | 'receive'
  | 'payable'
  | 'reservations'
  | 'transfers'
  | 'count'
  | 'quarantine'
  | 'returns';

const V21_TABS: Array<[V21TabKey, string]> = [
  ['overview', 'Overview'],
  ['catalogue', 'Catalogue'],
  ['offers', 'Bundle offers'],
  ['receive', 'Receive invoice'],
  ['payable', 'Supplier payable'],
  ['reservations', 'Reservations'],
  ['transfers', 'Transfers'],
  ['count', 'Stock count'],
  ['quarantine', 'Quarantine'],
  ['returns', 'Supplier returns'],
];

interface ReceiveDraftLine {
  key: string;
  variantId: string;
  label: string;
  quantity: number;
  unitCost: number;
  purchaseOrderItemId?: string | null;
}

export interface StockOpsV21DialogProps {
  open: boolean;
  initialTab: V21TabKey;
  initialProductId?: string | null;
  initialVariantId?: string | null;
  initialEasyMatrix?: boolean;
  initialPO?: any | null;
  products: StockProduct[];
  branches: BranchItem[];
  branchId?: string;
  currency?: string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: (msg?: string) => void;
  onOpenProduct: (productId: string, variantId?: string) => void;
  onOpenOffersHub: () => void;
  onOpenLabels: (opts: { tab?: 'pending' | 'barcodes' | 'new_batch'; productId?: string }) => void;
}

/**
 * Exact reproduction of v21StockPanel() (#orba-v21-dialog) from
 * Orba_Retail_M14_Logic_Fixed.html, wired to real Stock backend endpoints.
 */
export function StockOpsV21Dialog({
  open,
  initialTab,
  initialProductId = null,
  initialVariantId = null,
  initialEasyMatrix = false,
  initialPO = null,
  products,
  branches,
  branchId,
  currency = 'PKR',
  canWrite,
  onClose,
  onChanged,
  onOpenProduct,
  onOpenOffersHub,
  onOpenLabels,
}: StockOpsV21DialogProps) {
  const [tab, setTab] = useState<V21TabKey>(initialTab);
  const [msg, setMsg] = useState<string>('');
  const [isError, setIsError] = useState(false);
  const [saving, setSaving] = useState(false);

  // Remote data loaded on demand
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [receipts, setReceipts] = useState<any[]>([]);
  const [transfers, setTransfers] = useState<any[]>([]);
  const [resQuar, setResQuar] = useState<{ reservations: any[]; quarantine: any[] }>({
    reservations: [],
    quarantine: [],
  });

  // Catalogue tab search
  const [catQuery, setCatQuery] = useState('');

  // Receive invoice state
  const [receiveMode, setReceiveMode] = useState<'single' | 'matrix'>('single');
  const [recSupplierId, setRecSupplierId] = useState('');
  const [recSupplierName, setRecSupplierName] = useState('');
  const [recInvoiceNo, setRecInvoiceNo] = useState('');
  const [recPaid, setRecPaid] = useState('0');
  const [recPaymentMethod, setRecPaymentMethod] = useState('credit');
  const [recNotes, setRecNotes] = useState('');
  const [recAlreadyTagged, setRecAlreadyTagged] = useState(false);
  const [recPOId, setRecPOId] = useState<string | null>(null);
  const [recPONumber, setRecPONumber] = useState<string | null>(null);

  // Single receive line builder
  const [recProdId, setRecProdId] = useState('');
  const [recVarId, setRecVarId] = useState('');
  const [recQty, setRecQty] = useState('6');
  const [recUnitCost, setRecUnitCost] = useState('');
  const [recLines, setRecLines] = useState<ReceiveDraftLine[]>([]);

  // Bulk size matrix receive state
  const [matrixProdId, setMatrixProdId] = useState('');
  const [matrixUnitCost, setMatrixUnitCost] = useState('');
  const [matrixQtys, setMatrixQtys] = useState<Record<string, string>>({});

  // Stock count state
  const [countVarId, setCountVarId] = useState('');
  const [countActual, setCountActual] = useState('');
  const [countNotes, setCountNotes] = useState('');

  // Reservations state
  const [resVarId, setResVarId] = useState('');
  const [resOp, setResOp] = useState<'reserve' | 'release_reserve'>('reserve');
  const [resQty, setResQty] = useState('1');
  const [resReason, setResReason] = useState('Customer hold');

  // Quarantine state
  const [quarVarId, setQuarVarId] = useState('');
  const [quarOp, setQuarOp] = useState<'quarantine' | 'release_quarantine' | 'writeoff_quarantine'>('quarantine');
  const [quarQty, setQuarQty] = useState('1');
  const [quarReason, setQuarReason] = useState('Defective / damaged pair');

  // Transfers state
  const [trFromId, setTrFromId] = useState(branchId || '');
  const [trToId, setTrToId] = useState('');
  const [trVarId, setTrVarId] = useState('');
  const [trQty, setTrQty] = useState('1');
  const [trNotes, setTrNotes] = useState('');

  // Supplier returns state
  const [retVarId, setRetVarId] = useState('');
  const [retQty, setRetQty] = useState('1');
  const [retReason, setRetReason] = useState('Returned to supplier');

  const activeProducts = useMemo(() => products.filter((p) => p.isActive !== false), [products]);

  const flatVariants = useMemo(() => {
    const list: Array<{ product: StockProduct; variant: StockVariant; label: string }> = [];
    for (const p of activeProducts) {
      for (const v of p.variants) {
        const vDesc = [v.colourName, v.sizeName].filter(Boolean).join(' · ') || v.variantName;
        list.push({
          product: p,
          variant: v,
          label: `${p.name} (${p.sku}) — ${vDesc} · ${v.available} avail`,
        });
      }
    }
    return list;
  }, [activeProducts]);

  const variantLookup = useMemo(() => {
    const map = new Map<string, { product: StockProduct; variant: StockVariant }>();
    for (const item of flatVariants) {
      map.set(item.variant.id, { product: item.product, variant: item.variant });
    }
    return map;
  }, [flatVariants]);

  const loadAux = useCallback(async () => {
    const [supRes, recRes, trRes, rqRes] = await Promise.all([
      stockApi.listSuppliers(),
      stockApi.listReceipts({ limit: 50 }),
      stockApi.listTransfers(),
      stockApi.listReservationsAndQuarantine(branchId),
    ]);
    if (supRes.ok) setSuppliers(supRes.data?.suppliers || []);
    if (recRes.ok) setReceipts(recRes.data?.receipts || []);
    if (trRes.ok) setTransfers(trRes.data?.transfers || []);
    if (rqRes.ok) {
      setResQuar({
        reservations: rqRes.data?.reservations || [],
        quarantine: rqRes.data?.quarantine || [],
      });
    }
  }, [branchId]);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setMsg('');
    setIsError(false);
    setReceiveMode(initialEasyMatrix ? 'matrix' : 'single');
    void loadAux();

    const targetProd =
      (initialProductId ? activeProducts.find((p) => p.id === initialProductId) : null) ||
      (initialVariantId ? variantLookup.get(initialVariantId)?.product : null) ||
      activeProducts[0] ||
      null;

    const targetVar =
      (initialVariantId ? variantLookup.get(initialVariantId)?.variant : null) ||
      targetProd?.variants[0] ||
      flatVariants[0]?.variant ||
      null;

    if (targetProd) {
      setRecProdId(targetProd.id);
      setMatrixProdId(targetProd.id);
      setMatrixUnitCost(String(targetProd.costPrice || 0));
      setMatrixQtys({});
    }
    if (targetVar) {
      setRecVarId(targetVar.id);
      setRecUnitCost(String(targetVar.costPrice || targetProd?.costPrice || 0));
      setCountVarId(targetVar.id);
      setCountActual(String(targetVar.onHand));
      setResVarId(targetVar.id);
      setQuarVarId(targetVar.id);
      setTrVarId(targetVar.id);
      setRetVarId(targetVar.id);
    }

    // Populate branches for transfer
    const fromId = branchId || branches[0]?.id || '';
    setTrFromId(fromId);
    const otherBranch = branches.find((b) => b.id !== fromId);
    setTrToId(otherBranch?.id || '');

    // Pre-fill from Purchase Order if provided
    if (initialPO) {
      setRecPOId(initialPO.id);
      setRecPONumber(initialPO.poNumber || initialPO.po_number || 'PO');
      setRecSupplierId(initialPO.supplierId || initialPO.supplier_id || '');
      setRecSupplierName(initialPO.supplierName || initialPO.supplier_name || '');
      setRecInvoiceNo('');
      setRecNotes(`Delivery for ${initialPO.poNumber || initialPO.po_number || 'PO'}`);
      const poItems: any[] = initialPO.items || [];
      const drafted: ReceiveDraftLine[] = poItems
        .map((it: any) => {
          const ordered = Number(it.quantityOrdered ?? it.quantity_ordered ?? 0);
          const received = Number(it.quantityReceived ?? it.quantity_received ?? 0);
          const rem = Math.max(0, ordered - received);
          const vid = it.variantId || it.variant_id;
          const found = variantLookup.get(vid);
          return {
            key: `${vid}-${it.id || Math.random()}`,
            variantId: vid,
            label:
              it.productName || found
                ? `${it.productName || found?.product.name} · ${it.variantName || found?.variant.variantName || ''}`
                : vid,
            quantity: rem > 0 ? rem : ordered,
            unitCost: Number(it.unitCost ?? it.unit_cost ?? found?.variant.costPrice ?? 0),
            purchaseOrderItemId: it.id || null,
          };
        })
        .filter((l) => l.quantity > 0);
      setRecLines(drafted);
      setReceiveMode('single');
    } else {
      setRecPOId(null);
      setRecPONumber(null);
      setRecLines([]);
      setRecInvoiceNo('');
      setRecNotes('');
      setRecPaid('0');
      setRecAlreadyTagged(false);
    }
  }, [
    open,
    initialTab,
    initialProductId,
    initialVariantId,
    initialEasyMatrix,
    initialPO,
    activeProducts,
    branches,
    branchId,
    flatVariants,
    variantLookup,
    loadAux,
  ]);

  // Sync variant selector when product changes in single-receive mode
  const selectedRecProduct = useMemo(
    () => activeProducts.find((p) => p.id === recProdId) || null,
    [activeProducts, recProdId]
  );

  const selectedMatrixProduct = useMemo(
    () => activeProducts.find((p) => p.id === matrixProdId) || null,
    [activeProducts, matrixProdId]
  );

  const matrixStructure = useMemo(() => {
    if (!selectedMatrixProduct) return { colours: [] as string[], sizes: [] as string[], lookup: new Map<string, StockVariant>() };
    const colours: string[] = [];
    const sizes: string[] = [];
    const lookup = new Map<string, StockVariant>();
    for (const v of selectedMatrixProduct.variants) {
      const c = v.colourName || 'Standard';
      const s = v.sizeName || 'One Size';
      if (!colours.includes(c)) colours.push(c);
      if (!sizes.includes(s)) sizes.push(s);
      lookup.set(`${c}||${s}`, v);
    }
    return { colours, sizes, lookup };
  }, [selectedMatrixProduct]);

  const matrixTotalUnits = useMemo(
    () =>
      Object.values(matrixQtys).reduce((sum, val) => {
        const n = Math.max(0, Math.floor(Number(val) || 0));
        return sum + n;
      }, 0),
    [matrixQtys]
  );

  const recLinesTotalUnits = useMemo(() => recLines.reduce((s, l) => s + l.quantity, 0), [recLines]);
  const recLinesTotalCost = useMemo(
    () => recLines.reduce((s, l) => s + l.quantity * l.unitCost, 0),
    [recLines]
  );

  const selectedCountInfo = variantLookup.get(countVarId) || null;
  const countExpected = selectedCountInfo ? selectedCountInfo.variant.onHand : 0;
  const countActualNum = countActual.trim() === '' ? countExpected : Math.max(0, Math.floor(Number(countActual) || 0));
  const countDiff = countActualNum - countExpected;

  const setStatus = (text: string, err = false) => {
    setMsg(text);
    setIsError(err);
  };

  const addSingleLineToDraft = () => {
    const info = variantLookup.get(recVarId);
    if (!info) {
      setStatus('Select a variant to add.', true);
      return;
    }
    const q = Math.floor(Number(recQty) || 0);
    if (q <= 0) {
      setStatus('Quantity must be at least 1.', true);
      return;
    }
    const uc = Math.max(0, Number(recUnitCost || info.variant.costPrice || 0));
    setRecLines((prev) => {
      const idx = prev.findIndex((l) => l.variantId === info.variant.id && !l.purchaseOrderItemId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + q, unitCost: uc };
        return copy;
      }
      return [
        ...prev,
        {
          key: `${info.variant.id}-${Date.now()}`,
          variantId: info.variant.id,
          label: `${info.product.name} · ${[info.variant.colourName, info.variant.sizeName].filter(Boolean).join(' · ') || info.variant.variantName}`,
          quantity: q,
          unitCost: uc,
        },
      ];
    });
    setStatus('');
  };

  const handlePostReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;

    let items: Array<{ variantId: string; quantity: number; unitCost: number; purchaseOrderItemId: string | null }> = [];

    if (receiveMode === 'matrix') {
      if (!selectedMatrixProduct) {
        setStatus('Select an article for bulk size receiving.', true);
        return;
      }
      const uc = Math.max(0, Number(matrixUnitCost || selectedMatrixProduct.costPrice || 0));
      for (const [vid, val] of Object.entries(matrixQtys)) {
        const q = Math.floor(Number(val) || 0);
        if (q > 0) {
          items.push({ variantId: vid, quantity: q, unitCost: uc, purchaseOrderItemId: null });
        }
      }
    } else {
      if (recLines.length > 0) {
        items = recLines.map((l) => ({
          variantId: l.variantId,
          quantity: l.quantity,
          unitCost: l.unitCost,
          purchaseOrderItemId: l.purchaseOrderItemId || null,
        }));
      } else if (recVarId && Number(recQty) > 0) {
        const info = variantLookup.get(recVarId);
        items = [
          {
            variantId: recVarId,
            quantity: Math.floor(Number(recQty)),
            unitCost: Math.max(0, Number(recUnitCost || info?.variant.costPrice || 0)),
            purchaseOrderItemId: null,
          },
        ];
      }
    }

    if (items.length === 0) {
      setStatus('Add at least one variant with a quantity greater than 0.', true);
      return;
    }

    setSaving(true);
    const res = await stockApi.receiveStock(
      {
        branchId: branchId || null,
        supplierId: recSupplierId || null,
        supplierName: !recSupplierId && recSupplierName.trim() ? recSupplierName.trim() : null,
        purchaseOrderId: recPOId || null,
        supplierInvoiceNumber: recInvoiceNo.trim() || null,
        paymentMethod: recPaymentMethod,
        paidAmount: Math.max(0, Number(recPaid) || 0),
        notes: recNotes.trim() || null,
        createLabelBatch: !recAlreadyTagged,
        items,
      },
      branchId
    );
    setSaving(false);

    if (!res.ok) {
      setStatus(res.error?.message || 'Could not post stock receipt.', true);
      return;
    }

    const totalQty = items.reduce((s, i) => s + i.quantity, 0);
    const receiptNo = res.data?.receiptNumber || res.data?.receipt_number || '';
    const msgText = `Received ${totalQty} units${receiptNo ? ` · ${receiptNo}` : ''}.${
      !recAlreadyTagged ? ' Pending labels queued.' : ''
    }`;
    setStatus(msgText, false);
    setRecLines([]);
    setMatrixQtys({});
    setRecInvoiceNo('');
    setRecPaid('0');
    await loadAux();
    onChanged(msgText);
  };

  const handlePostCount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite || !countVarId) return;
    setSaving(true);
    const res = await stockApi.createStockCount(
      {
        branchId: branchId || null,
        scopeMode: 'spot',
        notes: countNotes.trim() || 'Spot stock count',
        commitNow: true,
        items: [
          {
            variantId: countVarId,
            countedQty: countActualNum,
            notes: countNotes.trim() || null,
          },
        ],
      },
      branchId
    );
    setSaving(false);
    if (!res.ok) {
      setStatus(res.error?.message || 'Could not record stock count.', true);
      return;
    }
    const text = `Stock count saved: actual ${countActualNum} (${countDiff >= 0 ? '+' : ''}${countDiff} variance).`;
    setStatus(text, false);
    setCountNotes('');
    onChanged(text);
  };

  const handleAdjust = async (
    variantId: string,
    operation: string,
    qtyStr: string,
    reason: string,
    referenceType: string | null = null
  ) => {
    if (!canWrite || !variantId) return;
    const qty = Math.floor(Number(qtyStr) || 0);
    if (qty <= 0) {
      setStatus('Quantity must be greater than 0.', true);
      return;
    }
    if (!reason.trim()) {
      setStatus('Enter a reason for this stock operation.', true);
      return;
    }
    setSaving(true);
    const res = await stockApi.adjustStock(
      {
        branchId: branchId || null,
        variantId,
        operation,
        quantity: qty,
        reason: reason.trim(),
        referenceType,
      },
      branchId
    );
    setSaving(false);
    if (!res.ok) {
      setStatus(res.error?.message || 'Stock operation failed.', true);
      return;
    }
    const text = `Updated stock (${operation.replace(/_/g, ' ')}, qty ${qty}).`;
    setStatus(text, false);
    await loadAux();
    onChanged(text);
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    if (!trToId || trToId === trFromId) {
      setStatus('Choose a destination branch different from the source branch.', true);
      return;
    }
    const qty = Math.floor(Number(trQty) || 0);
    if (!trVarId || qty <= 0) {
      setStatus('Select a variant and positive quantity to transfer.', true);
      return;
    }
    setSaving(true);
    const res = await stockApi.createTransfer({
      fromBranchId: trFromId || null,
      toBranchId: trToId,
      notes: trNotes.trim() || null,
      items: [{ variantId: trVarId, quantity: qty }],
    });
    setSaving(false);
    if (!res.ok) {
      setStatus(res.error?.message || 'Could not create transfer.', true);
      return;
    }
    const text = `Transfer created for ${qty} unit${qty === 1 ? '' : 's'}.`;
    setStatus(text, false);
    setTrNotes('');
    await loadAux();
    onChanged(text);
  };

  // Overview stats
  const overviewStats = useMemo(() => {
    let totalOnHand = 0;
    let totalAvailable = 0;
    let totalReserved = 0;
    let totalQuarantined = 0;
    let totalPendingLabels = 0;
    let totalPayable = 0;
    for (const p of activeProducts) {
      totalOnHand += p.totalOnHand;
      totalAvailable += p.totalAvailable;
      totalReserved += p.totalReserved;
      totalQuarantined += p.totalQuarantined;
      totalPendingLabels += p.totalPendingLabels;
    }
    for (const r of receipts) {
      const bal = Number(r.balanceDue ?? r.balance_due ?? Math.max(0, Number(r.totalCost || 0) - Number(r.paidAmount || 0)));
      if (bal > 0) totalPayable += bal;
    }
    return {
      articles: activeProducts.length,
      variants: flatVariants.length,
      totalOnHand,
      totalAvailable,
      totalReserved,
      totalQuarantined,
      totalPendingLabels,
      totalPayable,
    };
  }, [activeProducts, flatVariants.length, receipts]);

  const filteredCatalogue = useMemo(() => {
    const q = catQuery.trim().toLowerCase();
    if (!q) return activeProducts.slice(0, 40);
    return activeProducts
      .filter((p) => {
        if (p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) return true;
        return p.variants.some(
          (v) =>
            (v.barcode || '').toLowerCase().includes(q) ||
            (v.colourName || '').toLowerCase().includes(q) ||
            v.sizeName.toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [activeProducts, catQuery]);

  const panelStyle: React.CSSProperties = {
    background: '#FFFFFF',
    border: '1px solid #D9CFC0',
    borderRadius: '14px',
    padding: '14px',
    display: 'grid',
    gap: '12px',
  };

  const inputStyle: React.CSSProperties = {
    minHeight: '44px',
    padding: '8px 12px',
    borderRadius: '10px',
    border: '1px solid #D9CFC0',
    background: '#FFFFFF',
    color: '#162660',
    width: '100%',
    font: 'inherit',
  };

  const btnStyle: React.CSSProperties = {
    minHeight: '44px',
    padding: '8px 14px',
    borderRadius: '10px',
    border: '1px solid #D9CFC0',
    background: '#FFFFFF',
    color: '#162660',
    fontWeight: 500,
    cursor: 'pointer',
    font: 'inherit',
  };

  const primaryBtn: React.CSSProperties = {
    ...btnStyle,
    background: '#162660',
    color: '#FFFFFF',
    borderColor: '#162660',
    fontWeight: 600,
  };

  return (
    <V21DialogShell open={open} title="Stock operations" onClose={onClose}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontSize: '11px', fontWeight: 600, color: '#5B6585', letterSpacing: '0.06em' }}>
            ZYRO · STOCK OPERATIONS
          </div>
          <h2 style={{ margin: '2px 0 0', fontSize: '21px', fontWeight: 600, color: '#162660' }}>
            {V21_TABS.find(([k]) => k === tab)?.[1] || 'Stock operations'}
          </h2>
        </div>
        <button type="button" onClick={onClose} style={btnStyle}>
          Close
        </button>
      </div>

      {/* Exact .orba-operation-tabs tablist */}
      <div
        className="orba-operation-tabs"
        role="tablist"
        aria-label="Stock operations"
        style={{ display: 'flex', gap: '6px' }}
      >
        {V21_TABS.map(([key, label]) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(key);
                setMsg('');
              }}
              style={{
                ...btnStyle,
                minHeight: '40px',
                padding: '6px 12px',
                background: active ? '#D0E6FD' : '#FFFFFF',
                borderColor: active ? '#162660' : '#D9CFC0',
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {msg && (
        <div
          id="v21-msg"
          role="status"
          aria-live="polite"
          style={{
            padding: '10px 12px',
            borderRadius: '10px',
            background: isError ? '#FDF0EF' : '#FFFFFF',
            border: `1px solid ${isError ? '#F1B4AE' : '#D9CFC0'}`,
            color: isError ? '#B42318' : '#1E5135',
            fontWeight: 600,
            fontSize: '13px',
          }}
        >
          {msg}
        </div>
      )}

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && (
        <div className="panel" style={panelStyle}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
            <div style={{ background: '#F8F2E9', borderRadius: '10px', padding: '10px' }}>
              <small style={{ color: '#5B6585', display: 'block' }}>Active articles / variants</small>
              <b style={{ fontSize: '20px' }}>
                {overviewStats.articles} · {overviewStats.variants}
              </b>
            </div>
            <div style={{ background: '#F8F2E9', borderRadius: '10px', padding: '10px' }}>
              <small style={{ color: '#5B6585', display: 'block' }}>Available / On hand</small>
              <b style={{ fontSize: '20px' }}>
                {overviewStats.totalAvailable} / {overviewStats.totalOnHand}
              </b>
            </div>
            <div style={{ background: '#F8F2E9', borderRadius: '10px', padding: '10px' }}>
              <small style={{ color: '#5B6585', display: 'block' }}>Reserved / Quarantine</small>
              <b style={{ fontSize: '20px' }}>
                {overviewStats.totalReserved} / {overviewStats.totalQuarantined}
              </b>
            </div>
            <div style={{ background: '#F8F2E9', borderRadius: '10px', padding: '10px' }}>
              <small style={{ color: '#5B6585', display: 'block' }}>Pending stickers / Payable</small>
              <b style={{ fontSize: '18px' }}>
                {overviewStats.totalPendingLabels} · {formatRs(overviewStats.totalPayable, currency)}
              </b>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
            <button type="button" style={primaryBtn} onClick={() => setTab('receive')}>
              Receive supplier invoice
            </button>
            <button type="button" style={btnStyle} onClick={() => setTab('count')}>
              Spot stock count
            </button>
            <button type="button" style={btnStyle} onClick={() => setTab('reservations')}>
              Manage reservations
            </button>
            <button type="button" style={btnStyle} onClick={() => onOpenLabels({ tab: 'pending' })}>
              Pending labels ({overviewStats.totalPendingLabels})
            </button>
          </div>
        </div>
      )}

      {/* TAB: CATALOGUE */}
      {tab === 'catalogue' && (
        <div className="panel" style={panelStyle}>
          <label style={{ display: 'grid', gap: '5px', fontSize: '13px', fontWeight: 600 }}>
            Find article or barcode
            <input
              type="search"
              value={catQuery}
              onChange={(e) => setCatQuery(e.target.value)}
              placeholder="Search name, SKU, colour, size or barcode"
              style={inputStyle}
            />
          </label>
          <div style={{ display: 'grid', gap: '6px', maxHeight: '320px', overflow: 'auto' }}>
            {filteredCatalogue.map((p) => (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  padding: '10px',
                  border: '1px solid #E9E1D5',
                  borderRadius: '10px',
                  background: '#F8F2E9',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <b style={{ display: 'block', fontSize: '14px' }}>{p.name}</b>
                  <small style={{ color: '#5B6585' }}>
                    {p.sku} · {p.totalAvailable} {productUnitPlural(p.productType)} · {formatRs(p.sellingPrice, currency)}
                  </small>
                </div>
                <button
                  type="button"
                  style={btnStyle}
                  onClick={() => {
                    onClose();
                    onOpenProduct(p.id);
                  }}
                >
                  Open
                </button>
              </div>
            ))}
            {filteredCatalogue.length === 0 && (
              <p style={{ margin: 0, color: '#5B6585', fontSize: '13px' }}>No matching articles.</p>
            )}
          </div>
        </div>
      )}

      {/* TAB: BUNDLE OFFERS */}
      {tab === 'offers' && (
        <div className="panel" style={panelStyle}>
          <p style={{ margin: 0, fontSize: '13px', color: '#5B6585' }}>
            Manage markdowns, clearance prices, and multi-article offers in Offers &amp; wholesale.
          </p>
          <button
            type="button"
            style={primaryBtn}
            onClick={() => {
              onClose();
              onOpenOffersHub();
            }}
          >
            Open Offers &amp; wholesale
          </button>
        </div>
      )}

      {/* TAB: RECEIVE INVOICE (Single + Bulk Size Matrix + PO Receiving) */}
      {tab === 'receive' && (
        <form className="panel" style={panelStyle} onSubmit={handlePostReceive}>
          {recPOId && (
            <div
              style={{
                background: '#D0E6FD',
                borderRadius: '10px',
                padding: '10px 12px',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              Receiving against Purchase Order {recPONumber}
            </div>
          )}

          {/* Mode toggle: Single line vs Bulk size matrix */}
          {!recPOId && (
            <div className="m3-mode">
              <button
                type="button"
                onClick={() => setReceiveMode('single')}
                style={{
                  ...btnStyle,
                  background: receiveMode === 'single' ? '#162660' : '#FFFFFF',
                  color: receiveMode === 'single' ? '#FFFFFF' : '#162660',
                }}
              >
                Invoice lines
              </button>
              <button
                type="button"
                onClick={() => setReceiveMode('matrix')}
                style={{
                  ...btnStyle,
                  background: receiveMode === 'matrix' ? '#162660' : '#FFFFFF',
                  color: receiveMode === 'matrix' ? '#FFFFFF' : '#162660',
                }}
              >
                Bulk size matrix
              </button>
            </div>
          )}

          {/* Supplier + Invoice header */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              Supplier
              <select
                value={recSupplierId}
                onChange={(e) => setRecSupplierId(e.target.value)}
                style={inputStyle}
              >
                <option value="">New / Walk-in supplier</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            {!recSupplierId ? (
              <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                Supplier name
                <input
                  type="text"
                  value={recSupplierName}
                  onChange={(e) => setRecSupplierName(e.target.value)}
                  placeholder="Optional supplier name"
                  style={inputStyle}
                />
              </label>
            ) : (
              <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                Supplier invoice #
                <input
                  type="text"
                  value={recInvoiceNo}
                  onChange={(e) => setRecInvoiceNo(e.target.value)}
                  placeholder="e.g. INV-2041"
                  style={inputStyle}
                />
              </label>
            )}
          </div>

          {!recSupplierId && (
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              Supplier invoice #
              <input
                type="text"
                value={recInvoiceNo}
                onChange={(e) => setRecInvoiceNo(e.target.value)}
                placeholder="Optional bill / invoice number"
                style={inputStyle}
              />
            </label>
          )}

          {receiveMode === 'matrix' ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.5fr) minmax(0, 1fr)', gap: '8px' }}>
                <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                  Article
                  <select
                    value={matrixProdId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setMatrixProdId(nextId);
                      const found = activeProducts.find((p) => p.id === nextId);
                      if (found) setMatrixUnitCost(String(found.costPrice || 0));
                      setMatrixQtys({});
                    }}
                    style={inputStyle}
                  >
                    {activeProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku})
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                  Unit cost ({currency})
                  <input
                    type="number"
                    min={0}
                    value={matrixUnitCost}
                    onChange={(e) => setMatrixUnitCost(e.target.value)}
                    style={inputStyle}
                  />
                </label>
              </div>

              {selectedMatrixProduct && (
                <div className="sf-matrix-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Colour</th>
                        {matrixStructure.sizes.map((sz) => (
                          <th key={sz}>{sz}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {matrixStructure.colours.map((col) => (
                        <tr key={col}>
                          <th style={{ textAlign: 'left', background: '#F8F2E9' }}>{col}</th>
                          {matrixStructure.sizes.map((sz) => {
                            const v = matrixStructure.lookup.get(`${col}||${sz}`);
                            if (!v) {
                              return (
                                <td key={sz}>
                                  <input type="number" disabled value="" placeholder="—" />
                                </td>
                              );
                            }
                            return (
                              <td key={sz}>
                                <input
                                  type="number"
                                  min={0}
                                  inputMode="numeric"
                                  aria-label={`${col} size ${sz}`}
                                  value={matrixQtys[v.id] || ''}
                                  placeholder="0"
                                  onChange={(e) =>
                                    setMatrixQtys((prev) => ({ ...prev, [v.id]: e.target.value }))
                                  }
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="orba-receive-total">
                <span>
                  Bulk size matrix total: {matrixTotalUnits}{' '}
                  {selectedMatrixProduct ? productUnitPlural(selectedMatrixProduct.productType) : 'units'}
                </span>
                <strong>
                  {formatRs(matrixTotalUnits * Math.max(0, Number(matrixUnitCost) || 0), currency)}
                </strong>
              </div>
            </>
          ) : (
            <>
              <div style={{ display: 'grid', gap: '8px', background: '#F8F2E9', padding: '10px', borderRadius: '10px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
                  <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                    Article
                    <select
                      value={recProdId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setRecProdId(nextId);
                        const p = activeProducts.find((x) => x.id === nextId);
                        if (p?.variants[0]) {
                          setRecVarId(p.variants[0].id);
                          setRecUnitCost(String(p.variants[0].costPrice || p.costPrice || 0));
                        }
                      }}
                      style={inputStyle}
                    >
                      {activeProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.sku})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                    Variant
                    <select
                      value={recVarId}
                      onChange={(e) => {
                        const vid = e.target.value;
                        setRecVarId(vid);
                        const found = variantLookup.get(vid);
                        if (found) setRecUnitCost(String(found.variant.costPrice || found.product.costPrice || 0));
                      }}
                      style={inputStyle}
                    >
                      {(selectedRecProduct?.variants || []).map((v) => (
                        <option key={v.id} value={v.id}>
                          {[v.colourName, v.sizeName].filter(Boolean).join(' · ') || v.variantName} ({v.available} avail)
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '8px', alignItems: 'end' }}>
                  <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                    Quantity
                    <input
                      type="number"
                      min={1}
                      value={recQty}
                      onChange={(e) => setRecQty(e.target.value)}
                      style={inputStyle}
                    />
                  </label>
                  <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                    Unit cost
                    <input
                      type="number"
                      min={0}
                      value={recUnitCost}
                      onChange={(e) => setRecUnitCost(e.target.value)}
                      style={inputStyle}
                    />
                  </label>
                  <button type="button" onClick={addSingleLineToDraft} style={btnStyle}>
                    + Add line
                  </button>
                </div>
              </div>

              {recLines.length > 0 && (
                <div className="orba-receive-lines">
                  {recLines.map((line) => (
                    <div key={line.key} className="orba-receive-line">
                      <div>
                        <b style={{ display: 'block', fontSize: '13px' }}>{line.label}</b>
                        <small style={{ color: '#5B6585' }}>
                          {line.quantity} × {formatRs(line.unitCost, currency)} ={' '}
                          {formatRs(line.quantity * line.unitCost, currency)}
                        </small>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRecLines((prev) => prev.filter((x) => x.key !== line.key))}
                        style={btnStyle}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="orba-receive-total">
                <span>
                  {recLines.length > 0
                    ? `${recLines.length} lines · ${recLinesTotalUnits} units`
                    : `Direct line · ${Number(recQty) || 0} units`}
                </span>
                <strong>
                  {formatRs(
                    recLines.length > 0
                      ? recLinesTotalCost
                      : (Number(recQty) || 0) * Math.max(0, Number(recUnitCost) || 0),
                    currency
                  )}
                </strong>
              </div>
            </>
          )}

          {/* Payment + Label checkbox */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              Paid now ({currency})
              <input
                type="number"
                min={0}
                value={recPaid}
                onChange={(e) => setRecPaid(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              Payment method
              <select
                value={recPaymentMethod}
                onChange={(e) => setRecPaymentMethod(e.target.value)}
                style={inputStyle}
              >
                <option value="credit">Credit / On account</option>
                <option value="cash">Cash</option>
                <option value="bank">Bank transfer</option>
                <option value="easypaisa">EasyPaisa</option>
                <option value="jazzcash">JazzCash</option>
              </select>
            </label>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={recAlreadyTagged}
              onChange={(e) => setRecAlreadyTagged(e.target.checked)}
              style={{ width: '20px', height: '20px' }}
            />
            <span>All pairs already have valid labels (skip pending label batch)</span>
          </label>

          <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
            Notes
            <input
              type="text"
              value={recNotes}
              onChange={(e) => setRecNotes(e.target.value)}
              placeholder="Optional delivery or carton note"
              style={inputStyle}
            />
          </label>

          <button type="submit" className="primary" disabled={saving || !canWrite} style={primaryBtn}>
            {saving ? 'Posting receipt…' : 'Post stock receipt'}
          </button>
        </form>
      )}

      {/* TAB: SUPPLIER PAYABLE */}
      {tab === 'payable' && (
        <div className="panel" style={panelStyle}>
          <p style={{ margin: 0, fontSize: '13px', color: '#5B6585' }}>
            Recent stock receipts and outstanding supplier balances.
          </p>
          {receipts.length === 0 ? (
            <p style={{ margin: 0, color: '#5B6585', fontSize: '13px' }}>No goods receipts recorded yet.</p>
          ) : (
            <div style={{ display: 'grid', gap: '8px', maxHeight: '360px', overflow: 'auto' }}>
              {receipts.map((r) => {
                const total = Number(r.totalCost ?? r.total_cost ?? 0);
                const paid = Number(r.paidAmount ?? r.paid_amount ?? 0);
                const bal = Math.max(0, total - paid);
                return (
                  <div
                    key={r.id}
                    style={{
                      background: '#F8F2E9',
                      border: '1px solid #E9E1D5',
                      borderRadius: '10px',
                      padding: '10px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: '8px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <b style={{ display: 'block', fontSize: '14px' }}>
                        {r.supplierName || r.supplier_name || 'Walk-in supplier'} ·{' '}
                        {r.receiptNumber || r.receipt_number || 'Receipt'}
                      </b>
                      <small style={{ color: '#5B6585' }}>
                        Invoice: {r.supplierInvoiceNumber || r.supplier_invoice_number || '—'} · Paid{' '}
                        {formatRs(paid, currency)} of {formatRs(total, currency)}
                      </small>
                    </div>
                    <strong style={{ color: bal > 0 ? '#9B2C22' : '#1E5135' }}>
                      {bal > 0 ? `Due ${formatRs(bal, currency)}` : 'Settled'}
                    </strong>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: RESERVATIONS */}
      {tab === 'reservations' && (
        <div className="panel" style={panelStyle}>
          <div style={{ display: 'grid', gap: '8px' }}>
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              Variant
              <select value={resVarId} onChange={(e) => setResVarId(e.target.value)} style={inputStyle}>
                {flatVariants.map((f) => (
                  <option key={f.variant.id} value={f.variant.id}>
                    {f.label} ({f.variant.reserved} reserved)
                  </option>
                ))}
              </select>
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                Action
                <select
                  value={resOp}
                  onChange={(e) => setResOp(e.target.value as 'reserve' | 'release_reserve')}
                  style={inputStyle}
                >
                  <option value="reserve">Reserve units</option>
                  <option value="release_reserve">Release reservation</option>
                </select>
              </label>
              <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                Quantity
                <input type="number" min={1} value={resQty} onChange={(e) => setResQty(e.target.value)} style={inputStyle} />
              </label>
            </div>
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              Reason / customer note
              <input type="text" value={resReason} onChange={(e) => setResReason(e.target.value)} style={inputStyle} />
            </label>
            <button
              type="button"
              disabled={saving || !canWrite}
              style={primaryBtn}
              onClick={() => void handleAdjust(resVarId, resOp, resQty, resReason, 'reservation')}
            >
              {resOp === 'reserve' ? 'Reserve stock' : 'Release reserved stock'}
            </button>
          </div>

          <div style={{ borderTop: '1px solid #E9E1D5', paddingTop: '10px', display: 'grid', gap: '6px' }}>
            <b style={{ fontSize: '14px' }}>Currently reserved ({resQuar.reservations.length})</b>
            {resQuar.reservations.length === 0 ? (
              <small style={{ color: '#5B6585' }}>No variants currently reserved.</small>
            ) : (
              resQuar.reservations.map((r: any) => (
                <div
                  key={r.variantId || r.id}
                  style={{
                    background: '#F8F2E9',
                    borderRadius: '9px',
                    padding: '8px 10px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <div>
                    <b style={{ fontSize: '13px' }}>{r.productName || r.sku}</b>
                    <small style={{ display: 'block', color: '#5B6585' }}>
                      {r.variantName || [r.colourName, r.sizeName].filter(Boolean).join(' · ')}
                    </small>
                  </div>
                  <b>{r.reserved} reserved</b>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB: TRANSFERS */}
      {tab === 'transfers' && (
        <form className="panel" style={panelStyle} onSubmit={handleTransfer}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              From branch
              <select value={trFromId} onChange={(e) => setTrFromId(e.target.value)} style={inputStyle}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              To branch
              <select value={trToId} onChange={(e) => setTrToId(e.target.value)} style={inputStyle}>
                <option value="">Select destination</option>
                {branches
                  .filter((b) => b.id !== trFromId)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>

          <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
            Variant
            <select value={trVarId} onChange={(e) => setTrVarId(e.target.value)} style={inputStyle}>
              {flatVariants.map((f) => (
                <option key={f.variant.id} value={f.variant.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '8px' }}>
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              Quantity
              <input type="number" min={1} value={trQty} onChange={(e) => setTrQty(e.target.value)} style={inputStyle} />
            </label>
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              Notes
              <input type="text" value={trNotes} onChange={(e) => setTrNotes(e.target.value)} placeholder="Transfer note" style={inputStyle} />
            </label>
          </div>

          <button type="submit" disabled={saving || !canWrite || branches.length < 2} style={primaryBtn}>
            {branches.length < 2 ? 'Add another branch to transfer' : saving ? 'Transferring…' : 'Create transfer'}
          </button>

          {transfers.length > 0 && (
            <div style={{ borderTop: '1px solid #E9E1D5', paddingTop: '10px', display: 'grid', gap: '6px' }}>
              <b style={{ fontSize: '14px' }}>Recent transfers ({transfers.length})</b>
              {transfers.slice(0, 8).map((t: any) => (
                <div
                  key={t.id}
                  style={{
                    background: '#F8F2E9',
                    borderRadius: '9px',
                    padding: '8px 10px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '8px',
                    fontSize: '13px',
                  }}
                >
                  <span>
                    <b>{t.transferNumber || t.transfer_number || 'TRF'}</b> · {t.fromBranchName || 'Source'} →{' '}
                    {t.toBranchName || 'Destination'}
                  </span>
                  <span>{t.status || 'completed'}</span>
                </div>
              ))}
            </div>
          )}
        </form>
      )}

      {/* TAB: STOCK COUNT */}
      {tab === 'count' && (
        <form className="panel" style={panelStyle} onSubmit={handlePostCount}>
          <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
            Variant to count
            <select
              value={countVarId}
              onChange={(e) => {
                const vid = e.target.value;
                setCountVarId(vid);
                const info = variantLookup.get(vid);
                if (info) setCountActual(String(info.variant.onHand));
              }}
              style={inputStyle}
            >
              {flatVariants.map((f) => (
                <option key={f.variant.id} value={f.variant.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          <div id="expected">
            Expected on-hand in system: <b>{countExpected}</b>
            {selectedCountInfo
              ? ` (${selectedCountInfo.variant.available} available · ${selectedCountInfo.variant.reserved} reserved)`
              : ''}
          </div>

          <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
            Actual counted quantity
            <input
              id="actual"
              type="number"
              min={0}
              value={countActual}
              onChange={(e) => setCountActual(e.target.value)}
              style={inputStyle}
            />
          </label>

          <div className="safe-count-review">
            {countDiff === 0
              ? `Matches system count (${countExpected}). No adjustment needed.`
              : countDiff > 0
                ? `Surplus of +${countDiff} units will be added to on-hand stock.`
                : `Shortage of ${countDiff} units will be deducted from on-hand stock.`}
          </div>

          <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
            Count notes
            <input
              type="text"
              value={countNotes}
              onChange={(e) => setCountNotes(e.target.value)}
              placeholder="Shelf / bin check note"
              style={inputStyle}
            />
          </label>

          <button type="submit" disabled={saving || !canWrite} style={primaryBtn}>
            {saving ? 'Recording count…' : 'Confirm stock count'}
          </button>
        </form>
      )}

      {/* TAB: QUARANTINE / DAMAGED */}
      {tab === 'quarantine' && (
        <div className="panel" style={panelStyle}>
          <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
            Variant
            <select value={quarVarId} onChange={(e) => setQuarVarId(e.target.value)} style={inputStyle}>
              {flatVariants.map((f) => (
                <option key={f.variant.id} value={f.variant.id}>
                  {f.label} ({f.variant.quarantined} quarantined)
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              Action
              <select
                value={quarOp}
                onChange={(e) =>
                  setQuarOp(
                    e.target.value as 'quarantine' | 'release_quarantine' | 'writeoff_quarantine'
                  )
                }
                style={inputStyle}
              >
                <option value="quarantine">Move to quarantine (damaged)</option>
                <option value="release_quarantine">Release back to sellable</option>
                <option value="writeoff_quarantine">Write off damaged stock</option>
              </select>
            </label>
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              Quantity
              <input type="number" min={1} value={quarQty} onChange={(e) => setQuarQty(e.target.value)} style={inputStyle} />
            </label>
          </div>
          <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
            Reason
            <input type="text" value={quarReason} onChange={(e) => setQuarReason(e.target.value)} style={inputStyle} />
          </label>
          <button
            type="button"
            disabled={saving || !canWrite}
            style={primaryBtn}
            onClick={() => void handleAdjust(quarVarId, quarOp, quarQty, quarReason, 'quarantine')}
          >
            Apply quarantine action
          </button>

          <div style={{ borderTop: '1px solid #E9E1D5', paddingTop: '10px', display: 'grid', gap: '6px' }}>
            <b style={{ fontSize: '14px' }}>Quarantined items ({resQuar.quarantine.length})</b>
            {resQuar.quarantine.length === 0 ? (
              <small style={{ color: '#5B6585' }}>No stock in quarantine.</small>
            ) : (
              resQuar.quarantine.map((q: any) => (
                <div
                  key={q.variantId || q.id}
                  style={{
                    background: '#FDF0EF',
                    borderRadius: '9px',
                    padding: '8px 10px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <div>
                    <b style={{ fontSize: '13px' }}>{q.productName || q.sku}</b>
                    <small style={{ display: 'block', color: '#5B6585' }}>
                      {q.variantName || [q.colourName, q.sizeName].filter(Boolean).join(' · ')}
                    </small>
                  </div>
                  <b style={{ color: '#B42318' }}>{q.quarantined} damaged</b>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB: SUPPLIER RETURNS */}
      {tab === 'returns' && (
        <div className="panel" style={panelStyle}>
          <p style={{ margin: 0, fontSize: '13px', color: '#5B6585' }}>
            Deduct stock returned back to a supplier and log the return movement.
          </p>
          <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
            Variant
            <select value={retVarId} onChange={(e) => setRetVarId(e.target.value)} style={inputStyle}>
              {flatVariants.map((f) => (
                <option key={f.variant.id} value={f.variant.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '8px' }}>
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              Quantity
              <input type="number" min={1} value={retQty} onChange={(e) => setRetQty(e.target.value)} style={inputStyle} />
            </label>
            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              Return reason / supplier note
              <input type="text" value={retReason} onChange={(e) => setRetReason(e.target.value)} style={inputStyle} />
            </label>
          </div>
          <button
            type="button"
            disabled={saving || !canWrite}
            style={primaryBtn}
            onClick={() => void handleAdjust(retVarId, 'deduct', retQty, retReason, 'supplier_return')}
          >
            Record supplier return
          </button>
        </div>
      )}
    </V21DialogShell>
  );
}
