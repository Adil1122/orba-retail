'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { stockApi } from '@/lib/stockApi';
import {
  buildCategoryPaths,
  formatRs,
  m11FieldsFor,
  type SavedProductNotice,
  type StockCategoryItem,
} from '../stockTypes';
import { SfDialogShell } from './SfDialogShell';

interface QuickBagCareDialogProps {
  open: boolean;
  kind: 'bags' | 'acc';
  categories: StockCategoryItem[];
  branchId?: string;
  currency?: string;
  onClose: () => void;
  onSaved: (notice: SavedProductNotice) => void;
  onOpenLabels: (productId?: string) => void;
}

/**
 * Exact reproduction of scQuickBag() (#sc-bag) from Orba_Retail_M14_Logic_Fixed.html,
 * wired directly to stockApi.createProduct (and stockApi.receiveStock when receiving
 * against a supplier invoice).
 */
export function QuickBagCareDialog({
  open,
  kind,
  categories,
  branchId,
  currency = 'PKR',
  onClose,
  onSaved,
  onOpenLabels,
}: QuickBagCareDialogProps) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [qty, setQty] = useState('');
  const [sku, setSku] = useState('');
  const [colours, setColours] = useState('');
  const [sizes, setSizes] = useState('');
  const [customCategoryId, setCustomCategoryId] = useState('');
  const [profile, setProfile] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<'opening' | 'receive' | 'empty'>('opening');
  const [cost, setCost] = useState('');
  const [supplier, setSupplier] = useState('');
  const [invoice, setInvoice] = useState('');
  const [paid, setPaid] = useState('0');
  const [way, setWay] = useState<'cash' | 'bank'>('cash');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Post-save receipt confirmation dialog (#sc-bag-done) when receiving against supplier invoice
  const [doneReceipt, setDoneReceipt] = useState<{
    productId: string;
    name: string;
    sku: string;
    total: number;
    kind: 'bags' | 'acc';
    invoiceNumber: string;
    totalCost: number;
    hasBatch: boolean;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setPrice('');
      setQty('');
      setSku('');
      setColours('');
      setSizes('');
      setCustomCategoryId('');
      setProfile({});
      setMode('opening');
      setCost('');
      setSupplier('');
      setInvoice('');
      setPaid('0');
      setWay('cash');
      setSaving(false);
      setError(null);
      setDoneReceipt(null);
    }
  }, [open, kind]);

  const catOptions = useMemo(() => buildCategoryPaths(categories), [categories]);
  const m11Fields = useMemo(() => m11FieldsFor(kind), [kind]);

  const parsedColours = useMemo(
    () =>
      colours
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
    [colours]
  );
  const parsedSizes = useMemo(
    () =>
      sizes
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
    [sizes]
  );

  const variantCount = Math.max(1, parsedColours.length) * Math.max(1, parsedSizes.length);
  const parsedQty = /^\d+$/.test(qty.trim()) ? Number(qty.trim()) : 0;
  const totalPieces = mode === 'empty' ? 0 : variantCount * parsedQty;

  const isAcc = kind === 'acc';
  const groupTitle = isAcc ? 'Shoe care' : 'Bags';
  const dialogTitle = isAcc ? 'Add shoe care' : 'Add bag';
  const saveButtonText =
    mode === 'receive'
      ? 'Save and receive purchase'
      : isAcc
        ? 'Save shoe care'
        : 'Save bag';

  const explainText =
    mode === 'empty'
      ? 'No inventory, labels or supplier invoice will be created.'
      : mode === 'receive'
        ? 'A supplier purchase and any unpaid balance will be recorded.'
        : 'Opening inventory only. No supplier invoice, payment or payable is created.';

  const handleSave = async () => {
    if (saving) return;
    setError(null);

    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setError('Enter a product name (at least 2 characters).');
      return;
    }
    const rawPrice = price.trim();
    const numPrice = Number(rawPrice);
    if (!/^\d+$/.test(rawPrice) || !Number.isSafeInteger(numPrice) || numPrice < 1 || numPrice > 9999999) {
      setError('Enter a valid whole-rupee selling price (1–9,999,999).');
      return;
    }
    if (variantCount > 100) {
      setError('Maximum 100 variants per article.');
      return;
    }
    const rawQty = qty.trim();
    const q = mode === 'empty' ? 0 : Number(rawQty);
    if (
      mode !== 'empty' &&
      (!/^\d+$/.test(rawQty) || !Number.isSafeInteger(q) || q < 0 || q > 999999)
    ) {
      setError('Enter a whole number of pieces (0–999,999 per variant).');
      return;
    }
    if (mode === 'receive' && q === 0) {
      setError('Supplier purchase requires at least one piece.');
      return;
    }

    let numCost = 0;
    let numPaid = 0;
    if (mode === 'receive') {
      if (!supplier.trim()) {
        setError('Enter supplier name.');
        return;
      }
      if (!invoice.trim()) {
        setError('Enter supplier invoice reference.');
        return;
      }
      numCost = Number(cost.trim());
      numPaid = Number(paid.trim() || '0');
      if (!Number.isFinite(numCost) || numCost < 0) {
        setError('Enter a valid purchase cost per piece.');
        return;
      }
      if (!Number.isFinite(numPaid) || numPaid < 0 || numPaid > totalPieces * numCost) {
        setError('Review invoice total and payment.');
        return;
      }
    }

    // Build variants array cleanly
    const useColours = parsedColours.length > 0 ? parsedColours : [null];
    const useSizes = parsedSizes.length > 0 ? parsedSizes : [isAcc ? 'Standard' : 'One Size'];
    const variants: Array<Record<string, any>> = [];
    for (const c of useColours) {
      for (const z of useSizes) {
        variants.push({
          colourName: c,
          sizeName: z,
          costPrice: mode === 'receive' ? numCost : 0,
          sellingPrice: numPrice,
          openingQty: mode === 'opening' ? q : 0,
        });
      }
    }

    const cleanProfile: Record<string, string> = {};
    for (const [k, v] of Object.entries(profile)) {
      if (v && v.trim()) cleanProfile[k] = v.trim();
    }

    const selectedCat = categories.find((c) => c.id === customCategoryId);
    const resolvedCategoryId = selectedCat?.parentId ? selectedCat.parentId : customCategoryId || null;
    const resolvedSubcategoryId = selectedCat?.parentId ? selectedCat.id : null;

    setSaving(true);
    const createRes = await stockApi.createProduct(
      {
        productType: isAcc ? 'shoe_care' : 'bag',
        department: isAcc ? 'shoe_care' : 'bags',
        name: cleanName,
        sku: sku.trim() || undefined,
        brand: cleanProfile.brand || undefined,
        categoryId: resolvedCategoryId,
        subcategoryId: resolvedSubcategoryId,
        costPrice: mode === 'receive' ? numCost : 0,
        sellingPrice: numPrice,
        sizes: parsedSizes.length > 0 ? parsedSizes : [],
        colors: parsedColours,
        retailProfile: cleanProfile,
        variants,
        createPendingLabels: mode === 'opening' && q > 0,
        branchId: branchId || undefined,
      },
      branchId
    );

    if (!createRes.ok || !createRes.data?.product) {
      setSaving(false);
      setError(createRes.error?.message || 'Could not save product.');
      return;
    }

    const createdProduct = createRes.data.product;
    let labelBatchCreated = mode === 'opening' && q > 0;
    let receiptNumber: string | null = null;

    if (mode === 'receive') {
      const createdVariants: Array<{ id: string }> = createdProduct.variants || [];
      const recvRes = await stockApi.receiveStock(
        {
          branchId: branchId || undefined,
          supplierName: supplier.trim(),
          supplierInvoiceNumber: invoice.trim(),
          paymentMethod: way,
          paidAmount: numPaid,
          createLabelBatch: true,
          items: createdVariants.map((v) => ({
            variantId: v.id,
            quantity: q,
            unitCost: numCost,
          })),
        },
        branchId
      );
      if (!recvRes.ok) {
        setSaving(false);
        setError(
          recvRes.error?.message ||
            'Product was created, but receiving the supplier invoice failed. Open Receive stock to retry.'
        );
        onSaved({
          productId: createdProduct.id,
          name: createdProduct.name,
          sku: createdProduct.sku,
          total: 0,
          unit: 'pieces',
          kind,
          hasPendingLabels: false,
        });
        return;
      }
      labelBatchCreated = Boolean(recvRes.data?.labelBatchId);
      receiptNumber = recvRes.data?.receiptNumber || invoice.trim();
      setSaving(false);
      setDoneReceipt({
        productId: createdProduct.id,
        name: createdProduct.name,
        sku: createdProduct.sku,
        total: totalPieces,
        kind,
        invoiceNumber: invoice.trim(),
        totalCost: totalPieces * numCost,
        hasBatch: labelBatchCreated,
      });
      onSaved({
        productId: createdProduct.id,
        name: createdProduct.name,
        sku: createdProduct.sku,
        total: totalPieces,
        unit: 'pieces',
        kind,
        hasPendingLabels: labelBatchCreated,
        receiptNumber,
      });
      return;
    }

    setSaving(false);
    onSaved({
      productId: createdProduct.id,
      name: createdProduct.name,
      sku: createdProduct.sku,
      total: totalPieces,
      unit: 'pieces',
      kind,
      hasPendingLabels: labelBatchCreated,
    });
    onClose();
  };

  if (doneReceipt) {
    return (
      <SfDialogShell open={open} id="sc-bag-done" title="Stock received" onClose={onClose}>
        <div className="sf-id">
          <b>{doneReceipt.name}</b>
          <span>
            {doneReceipt.total} pieces received · {doneReceipt.total} pending labels
          </span>
          <span>
            {doneReceipt.sku} · Saved under {doneReceipt.kind === 'acc' ? 'Shoe care' : 'Bags'}
          </span>
        </div>
        <p style={{ margin: 0 }}>
          Invoice {doneReceipt.invoiceNumber} · {formatRs(doneReceipt.totalCost, currency)}
        </p>
        {doneReceipt.hasBatch ? (
          <button
            type="button"
            className="sf-primary"
            id="sc-bag-labels"
            onClick={() => {
              const pid = doneReceipt.productId;
              onClose();
              onOpenLabels(pid);
            }}
          >
            Review pending labels
          </button>
        ) : null}
      </SfDialogShell>
    );
  }

  return (
    <SfDialogShell
      open={open}
      id="sc-bag"
      title={dialogTitle}
      message={error}
      isError={Boolean(error)}
      onClose={onClose}
    >
      <div className="simple-product-type">
        <span className="simple-product-icon" aria-hidden="true">
          {isAcc ? 'SC' : 'B'}
        </span>
        <div>
          <b>{groupTitle}</b>
          <span>Product type assigned automatically · pieces</span>
        </div>
      </div>

      <label>
        <span>
          Product name <span className="simple-required">*</span>
        </span>
        <input
          id="sc-bag-name"
          maxLength={100}
          placeholder={isAcc ? 'e.g. Black shoe polish' : 'e.g. Leather handbag'}
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>

      <div className="simple-input-pair">
        <label>
          <span>
            Selling price (Rs) <span className="simple-required">*</span>
          </span>
          <input
            id="sc-bag-price"
            inputMode="numeric"
            placeholder="0"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
        <label id="sc-bag-qty-label" hidden={mode === 'empty'}>
          <span>
            Opening pieces <span className="simple-required">*</span>
          </span>
          <input
            id="sc-bag-qty"
            inputMode="numeric"
            placeholder="0"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
        </label>
      </div>

      <details className="simple-optional">
        <summary>
          Article number, colours, sizes &amp; grouping <small>Optional</small>
        </summary>
        <div className="simple-optional-body">
          <label>
            Article / SKU
            <input
              id="sc-bag-sku"
              maxLength={40}
              placeholder="Auto-generated if blank"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
            />
          </label>
          <label>
            Colours (comma separated)
            <input
              id="sc-bag-colours"
              placeholder="Black, Brown"
              value={colours}
              onChange={(e) => setColours(e.target.value)}
            />
          </label>
          <label>
            Sizes (comma separated)
            <input
              id="sc-bag-sizes"
              placeholder="Small, Large"
              value={sizes}
              onChange={(e) => setSizes(e.target.value)}
            />
          </label>
          {catOptions.length > 0 ? (
            <label>
              Custom grouping
              <select
                id="sc-bag-custom"
                value={customCategoryId}
                onChange={(e) => setCustomCategoryId(e.target.value)}
              >
                <option value="">No custom category</option>
                {catOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullPath}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <p className="sf-help">
            With options, the entered quantity applies to each colour / size combination. For
            different quantities, create the article with zero stock and receive each variant
            separately.
          </p>
        </div>
      </details>

      <details className="simple-optional">
        <summary>
          Product profile <small>Optional</small>
        </summary>
        <div className="simple-optional-body" id="m11-bag-profile">
          <div className="m11-field-grid">
            {m11Fields.map(([k, label, options]) => (
              <label key={k}>
                {label}
                {options ? (
                  <select
                    value={profile[k] || ''}
                    onChange={(e) => setProfile((prev) => ({ ...prev, [k]: e.target.value }))}
                  >
                    <option value="">Not specified</option>
                    {options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    maxLength={80}
                    placeholder="Optional"
                    value={profile[k] || ''}
                    onChange={(e) => setProfile((prev) => ({ ...prev, [k]: e.target.value }))}
                  />
                )}
              </label>
            ))}
          </div>
        </div>
      </details>

      <details className="simple-optional" id="sc-bag-inventory-options">
        <summary>
          Stock entry options <small>Opening stock by default</small>
        </summary>
        <div className="simple-optional-body">
          <label>
            Stock entry method
            <select
              id="sc-bag-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as 'opening' | 'receive' | 'empty')}
            >
              <option value="opening">Opening stock (no supplier invoice)</option>
              <option value="receive">Receive against supplier invoice</option>
              <option value="empty">Create article only (zero stock)</option>
            </select>
          </label>
          <div id="sc-bag-purchase" hidden={mode !== 'receive'}>
            <label>
              Purchase cost per piece (Rs)
              <input
                id="sc-bag-cost"
                inputMode="decimal"
                placeholder="0.00"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
              />
            </label>
            <label>
              Supplier
              <input
                id="sc-bag-supplier"
                placeholder="Supplier name"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
              />
            </label>
            <label>
              Invoice reference
              <input
                id="sc-bag-invoice"
                placeholder="Invoice number"
                value={invoice}
                onChange={(e) => setInvoice(e.target.value)}
              />
            </label>
            <label>
              Amount paid (Rs)
              <input
                id="sc-bag-paid"
                inputMode="decimal"
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
              />
            </label>
            <label>
              Payment method
              <select
                id="sc-bag-way"
                value={way}
                onChange={(e) => setWay(e.target.value as 'cash' | 'bank')}
              >
                <option value="cash">Cash</option>
                <option value="bank">Bank</option>
              </select>
            </label>
          </div>
        </div>
      </details>

      <div id="sc-bag-total" role="status">
        {variantCount} variant{variantCount === 1 ? '' : 's'} · {totalPieces} pieces ·{' '}
        {totalPieces} pending stickers
      </div>
      <p className="sf-help" id="sc-bag-explain">
        {explainText}
      </p>
      <button
        type="button"
        className="sf-primary simple-save"
        id="sc-bag-save"
        disabled={saving}
        onClick={handleSave}
      >
        {saving ? 'Saving...' : saveButtonText}
      </button>
    </SfDialogShell>
  );
}
