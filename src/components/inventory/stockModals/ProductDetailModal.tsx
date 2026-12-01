'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { stockApi } from '@/lib/stockApi';
import {
  buildCategoryPaths,
  deptLabelFor,
  formatRs,
  m11FieldsFor,
  m11ProfileSummary,
  productCatKey,
  productUnitPlural,
  type StockCategoryItem,
  type StockProduct,
  type StockVariant,
} from '../stockTypes';
import { SfDialogShell } from './SfDialogShell';

type SubDialogMode =
  | null
  | 'manage'
  | 'remove'
  | 'add_options'
  | 'link_barcode'
  | 'edit_profile'
  | 'batch_labels'
  | 'cancel_labels';

interface ProductDetailModalProps {
  open: boolean;
  productId: string | null;
  initialVariantId?: string | null;
  categories: StockCategoryItem[];
  branchId?: string;
  branchName?: string;
  currency?: string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: (msg?: string) => void;
  onOpenReceive: (opts: { productId: string; variantId?: string; easyMatrix?: boolean }) => void;
  onOpenV21Op: (tab: string, variantId?: string) => void;
  onOpenLabels: (opts: { tab?: 'pending' | 'barcodes' | 'new_batch'; productId?: string; variantId?: string }) => void;
  onOpenHistory: (productId: string, productName: string) => void;
  onOpenLocations: (productId: string) => void;
}

/**
 * Exact reproduction of focusArticle() (#focus-article / M1) and its sub-dialogs
 * (#sf-manage, #sf-remove, #sc-options, #sc-link, #m11-profile, #focus-batch-labels-dialog,
 * #safe-cancel-labels) from Orba_Retail_M14_Logic_Fixed.html, wired to real Stock APIs.
 */
export function ProductDetailModal({
  open,
  productId,
  initialVariantId = null,
  categories,
  branchId,
  branchName = 'Main branch',
  currency = 'PKR',
  canWrite,
  onClose,
  onChanged,
  onOpenReceive,
  onOpenV21Op,
  onOpenLabels,
  onOpenHistory,
  onOpenLocations,
}: ProductDetailModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [product, setProduct] = useState<StockProduct | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [variantSearch, setVariantSearch] = useState('');
  const [subDialog, setSubDialog] = useState<SubDialogMode>(null);

  // Manage article (#sf-manage) state
  const [manageName, setManageName] = useState('');
  const [managePrice, setManagePrice] = useState('');
  const [manageSalePrice, setManageSalePrice] = useState('');
  const [manageCategoryId, setManageCategoryId] = useState('');
  const [inlineNewCatOpen, setInlineNewCatOpen] = useState(false);
  const [inlineNewCatName, setInlineNewCatName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Add sizes/colours (#sc-options) state
  const [extraColours, setExtraColours] = useState('');
  const [extraSizes, setExtraSizes] = useState('');

  // Link supplier barcode (#sc-link) state
  const [supplierBarcode, setSupplierBarcode] = useState('');

  // Edit M11 product profile (#m11-profile) state
  const [profileDraft, setProfileDraft] = useState<Record<string, string>>({});

  // Batch replacement labels (#focus-batch-labels-dialog) state
  const [batchCopies, setBatchCopies] = useState<Record<string, string>>({});
  const [batchReason, setBatchReason] = useState('');

  // Cancel pending labels (#safe-cancel-labels) state
  const [pendingBatches, setPendingBatches] = useState<any[]>([]);
  const [cancelBatchId, setCancelBatchId] = useState('');
  const [cancelReason, setCancelReason] = useState('');

  const catOptions = useMemo(() => buildCategoryPaths(categories), [categories]);

  const loadDetail = useCallback(async () => {
    if (!productId) return;
    setLoading(true);
    setError(null);
    const res = await stockApi.getProduct(productId, branchId);
    setLoading(false);
    if (!res.ok || !res.data?.product) {
      setError(res.error?.message || 'Could not load product details.');
      return;
    }
    const p: StockProduct = res.data.product;
    setProduct(p);
    setSelectedVariantId((prev) => {
      if (initialVariantId && p.variants.some((v) => v.id === initialVariantId)) {
        return initialVariantId;
      }
      if (prev && p.variants.some((v) => v.id === prev)) return prev;
      return p.variants.length === 1 ? p.variants[0].id : null;
    });
  }, [productId, branchId, initialVariantId]);

  useEffect(() => {
    if (open && productId) {
      setSubDialog(null);
      setVariantSearch('');
      setStatusMsg(null);
      setError(null);
      void loadDetail();
    }
  }, [open, productId, loadDetail]);

  const isArchived = Boolean(product?.archivedAt);
  const allowOps = canWrite && !isArchived;
  const variants = product?.variants || [];
  const unit = product ? productUnitPlural(product.productType) : 'pairs';

  const colors = useMemo(() => {
    const set = new Set<string>();
    for (const v of variants) set.add(v.colourName || 'One colour');
    return Array.from(set);
  }, [variants]);

  const sizes = useMemo(() => {
    const set = new Set<string>();
    for (const v of variants) set.add(v.sizeName || 'One size');
    return Array.from(set);
  }, [variants]);

  const selectedVariant: StockVariant | null = useMemo(
    () => variants.find((v) => v.id === selectedVariantId) || null,
    [variants, selectedVariantId]
  );

  const priceText = useMemo(() => {
    if (!variants.length) return formatRs(product?.sellingPrice || 0, currency);
    const prices = variants.map((v) => Number(v.sellingPrice || product?.sellingPrice || 0));
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    return low === high
      ? formatRs(low, currency)
      : `${formatRs(low, currency)} – ${high.toLocaleString('en-PK')}`;
  }, [variants, product, currency]);

  const variantSearchMatches = useMemo(() => {
    const q = variantSearch.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/);
    return variants.filter((v) => {
      const hay = [v.colourName, v.sizeName, v.barcode, v.sku].filter(Boolean).join(' ').toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }, [variantSearch, variants]);

  const openManageDialog = () => {
    if (!product) return;
    setManageName(product.name || '');
    setManagePrice(String(product.sellingPrice || ''));
    setManageSalePrice(product.salePrice ? String(product.salePrice) : '');
    setManageCategoryId(product.subcategoryId || product.categoryId || '');
    setInlineNewCatOpen(false);
    setInlineNewCatName('');
    setError(null);
    setStatusMsg(null);
    setSubDialog('manage');
  };

  const openProfileDialog = () => {
    if (!product) return;
    const raw = product.retailProfile || {};
    const draft: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === 'string') draft[k] = v;
    }
    if (!draft.brand && product.brand) draft.brand = product.brand;
    setProfileDraft(draft);
    setError(null);
    setStatusMsg(null);
    setSubDialog('edit_profile');
  };

  const openAddOptionsDialog = () => {
    setExtraColours('');
    setExtraSizes('');
    setError(null);
    setStatusMsg(null);
    setSubDialog('add_options');
  };

  const openLinkBarcodeDialog = () => {
    setSupplierBarcode('');
    setError(null);
    setStatusMsg(null);
    setSubDialog('link_barcode');
  };

  const openBatchLabelsDialog = () => {
    const init: Record<string, string> = {};
    for (const v of variants) init[v.id] = '0';
    setBatchCopies(init);
    setBatchReason('');
    setError(null);
    setStatusMsg(null);
    setSubDialog('batch_labels');
  };

  const openCancelLabelsDialog = async () => {
    if (!product) return;
    setError(null);
    setStatusMsg(null);
    setCancelReason('');
    setSubDialog('cancel_labels');
    const res = await stockApi.listLabelBatches({ status: 'pending' });
    if (res.ok && Array.isArray(res.data?.batches)) {
      const varIds = new Set(variants.map((v) => v.id));
      const matching = res.data.batches.filter(
        (b: any) =>
          (b.items || []).some(
            (it: any) =>
              varIds.has(it.variantId) &&
              Number(it.requestedQty || 0) - Number(it.printedQty || 0) - Number(it.cancelledQty || 0) > 0
          )
      );
      setPendingBatches(matching);
      setCancelBatchId(matching[0]?.id || '');
    } else {
      setPendingBatches([]);
      setCancelBatchId('');
    }
  };

  const handleSaveManage = async () => {
    if (!product || submitting) return;
    setError(null);
    const cleanName = manageName.trim();
    const numPrice = Number(managePrice.trim());
    const saleRaw = manageSalePrice.trim();
    const numSale = saleRaw ? Number(saleRaw) : null;
    if (cleanName.length < 2) {
      setError('Enter a valid article name.');
      return;
    }
    if (!Number.isFinite(numPrice) || numPrice < 1) {
      setError('Enter a valid selling price.');
      return;
    }
    if (numSale !== null && (!Number.isFinite(numSale) || numSale < 1 || numSale > numPrice)) {
      setError('Sale price must be between 1 and regular selling price.');
      return;
    }
    const selCat = categories.find((c) => c.id === manageCategoryId);
    const categoryId = selCat?.parentId ? selCat.parentId : manageCategoryId || null;
    const subcategoryId = selCat?.parentId ? selCat.id : null;

    setSubmitting(true);
    const res = await stockApi.updateProduct(
      product.id,
      {
        name: cleanName,
        sellingPrice: numPrice,
        salePrice: numSale,
        categoryId,
        subcategoryId,
        applyPricesToVariants: true,
      },
      branchId
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not update article.');
      return;
    }
    setSubDialog(null);
    await loadDetail();
    onChanged('Article updated.');
  };

  const handleInlineCreateCat = async () => {
    const clean = inlineNewCatName.trim();
    if (clean.length < 2 || submitting) return;
    setSubmitting(true);
    setError(null);
    const res = await stockApi.createCategory({
      name: clean,
      categoryType: product?.productType === 'bag' ? 'bags' : product?.productType === 'shoe_care' ? 'shoe_care' : 'footwear',
      department: product?.department || 'men',
    });
    setSubmitting(false);
    if (!res.ok || !res.data?.category) {
      setError(res.error?.message || 'Could not create category.');
      return;
    }
    setManageCategoryId(res.data.category.id);
    setInlineNewCatName('');
    setInlineNewCatOpen(false);
    onChanged('Category created.');
  };

  const handleArchiveOrRestore = async () => {
    if (!product || submitting) return;
    setSubmitting(true);
    setError(null);
    const res = isArchived
      ? await stockApi.restoreProduct(product.id, branchId)
      : await stockApi.archiveProduct(product.id, branchId);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not update article status.');
      return;
    }
    setSubDialog(null);
    onChanged(isArchived ? 'Article restored to active catalogue.' : 'Article archived.');
    onClose();
  };

  const handleSaveProfile = async () => {
    if (!product || submitting) return;
    const cleaned: Record<string, string> = {};
    for (const [k, v] of Object.entries(profileDraft)) {
      if (v && v.trim()) cleaned[k] = v.trim();
    }
    setSubmitting(true);
    setError(null);
    const res = await stockApi.updateProduct(
      product.id,
      {
        brand: cleaned.brand || product.brand || null,
        retailProfile: { ...(product.retailProfile || {}), ...cleaned },
      },
      branchId
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not save product profile.');
      return;
    }
    setSubDialog(null);
    await loadDetail();
    onChanged('Product profile saved.');
  };

  const addOptionsPreview = useMemo(() => {
    const newC = extraColours
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !colors.some((c) => c.toLowerCase() === s.toLowerCase()));
    const newZ = extraSizes
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !sizes.some((z) => z.toLowerCase() === s.toLowerCase()));
    const toAdd: Array<{ colourName: string; sizeName: string }> = [];
    const existingSet = new Set(
      variants.map((v) => `${(v.colourName || 'One colour').toLowerCase()}|${(v.sizeName || '').toLowerCase()}`)
    );
    const allC = [...colors, ...newC];
    const allZ = [...sizes, ...newZ];
    for (const c of allC) {
      for (const z of allZ) {
        if (!existingSet.has(`${c.toLowerCase()}|${z.toLowerCase()}`)) {
          toAdd.push({ colourName: c, sizeName: z });
        }
      }
    }
    return { newC, newZ, toAdd };
  }, [extraColours, extraSizes, colors, sizes, variants]);

  const handleSaveAddOptions = async () => {
    if (!product || submitting || addOptionsPreview.toAdd.length === 0) return;
    if (addOptionsPreview.toAdd.length > 200) {
      setError('Maximum 200 new variants per action.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await stockApi.updateProductVariants(
      product.id,
      {
        addVariants: addOptionsPreview.toAdd.map((v) => ({
          colourName: v.colourName,
          sizeName: v.sizeName,
          costPrice: product.costPrice,
          sellingPrice: product.sellingPrice,
          reorderLevel: 2,
        })),
        updateVariants: [],
        removeVariantIds: [],
      },
      branchId
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not add variants.');
      return;
    }
    setSubDialog(null);
    await loadDetail();
    onChanged(`${addOptionsPreview.toAdd.length} new variants created.`);
  };

  const handleLinkSupplierBarcode = async () => {
    if (!selectedVariant || submitting) return;
    const code = supplierBarcode.trim().toUpperCase();
    if (!/^[A-Z0-9._-]{4,48}$/.test(code)) {
      setError('Use 4–48 letters, digits, dots, hyphens or underscores.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await stockApi.generateOrAssignBarcode({
      variantId: selectedVariant.id,
      barcode: code,
      barcodeType: 'custom',
      makePrimary: false,
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not link supplier barcode.');
      return;
    }
    setSupplierBarcode('');
    setStatusMsg('Linked. Permanent barcode unchanged.');
    await loadDetail();
    onChanged('Supplier barcode linked.');
  };

  const batchSummary = useMemo(() => {
    const lines: Array<{ variantId: string; quantity: number }> = [];
    let total = 0;
    for (const v of variants) {
      const q = Number(batchCopies[v.id] || 0);
      if (Number.isInteger(q) && q > 0) {
        lines.push({ variantId: v.id, quantity: q });
        total += q;
      }
    }
    return { lines, total };
  }, [variants, batchCopies]);

  const handlePrepareBatchLabels = async () => {
    if (!product || submitting || batchSummary.total <= 0 || !batchReason) return;
    if (batchSummary.total > 250) {
      setError('Maximum 250 copies per job.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await stockApi.createLabelBatch(
      {
        branchId: branchId || undefined,
        sourceType: 'reprint',
        mediaSize: '50x25',
        dpi: 203,
        notes: `Replacement: ${batchReason}`,
        items: batchSummary.lines,
      },
      branchId
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not create replacement label batch.');
      return;
    }
    setSubDialog(null);
    onChanged(`${batchSummary.total} replacement labels queued.`);
    onClose();
    onOpenLabels({ tab: 'pending', productId: product.id });
  };

  const handleCancelPendingLabels = async () => {
    if (!cancelBatchId || submitting) return;
    if (cancelReason.trim().length < 5) {
      setError('Enter a reason (5 characters minimum).');
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await stockApi.updateLabelBatch(cancelBatchId, { action: 'mark_cancelled' });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not cancel pending stickers.');
      return;
    }
    setSubDialog(null);
    await loadDetail();
    onChanged('Pending stickers cancelled.');
  };

  if (!open) return null;

  // Sub-dialog: Manage article (#sf-manage)
  if (subDialog === 'manage' && product) {
    return (
      <SfDialogShell
        open={open}
        id="sf-manage"
        title="Manage article"
        message={error || statusMsg}
        isError={Boolean(error)}
        onClose={() => setSubDialog(null)}
      >
        <div className="sf-id">
          <b>{product.sku}</b>
          <span>
            {variants.length} permanent variants · {product.totalAvailable} {unit} available
          </span>
        </div>
        <label>
          Article name
          <input
            id="sf-name"
            maxLength={100}
            value={manageName}
            onChange={(e) => setManageName(e.target.value)}
          />
        </label>
        <label>
          Regular selling price · {currency}
          <input
            id="sf-price"
            inputMode="numeric"
            value={managePrice}
            onChange={(e) => setManagePrice(e.target.value)}
          />
        </label>
        <label>
          Individual sale price · optional
          <input
            id="sf-sale"
            inputMode="numeric"
            value={manageSalePrice}
            onChange={(e) => setManageSalePrice(e.target.value)}
            placeholder="Leave blank for regular price"
          />
        </label>
        <label>
          Custom category
          <select
            id="sf-collection"
            value={manageCategoryId}
            onChange={(e) => setManageCategoryId(e.target.value)}
          >
            <option value="">No custom category</option>
            {catOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullPath}
              </option>
            ))}
          </select>
        </label>
        {!inlineNewCatOpen ? (
          <button type="button" id="sf-inline-category" onClick={() => setInlineNewCatOpen(true)}>
            Add category
          </button>
        ) : (
          <div className="m2-panel">
            <label>
              New category name
              <input
                maxLength={40}
                placeholder="e.g. Imported"
                value={inlineNewCatName}
                onChange={(e) => setInlineNewCatName(e.target.value)}
              />
            </label>
            <div className="m2-bulk-controls">
              <button type="button" onClick={() => setInlineNewCatOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="sf-primary"
                disabled={submitting || inlineNewCatName.trim().length < 2}
                onClick={handleInlineCreateCat}
              >
                Create category
              </button>
            </div>
          </div>
        )}
        <p className="sf-help">
          Article code, colours, sizes and barcodes are locked to protect stock history. Changes
          apply to future sales; existing receipts are retained.
        </p>
        <button
          type="button"
          className="sf-primary"
          id="sf-save"
          disabled={submitting}
          onClick={handleSaveManage}
        >
          {submitting ? 'Saving...' : 'Save changes'}
        </button>
        <section className="sf-danger">
          <b>{isArchived ? 'Restore archived article' : 'Remove article'}</b>
          <p className="sf-help">
            {isArchived
              ? 'Return this article to Sell and receiving.'
              : 'Remove empty articles from active Stock and Sell. History and barcodes are retained.'}
          </p>
          <button type="button" id="sf-archive" onClick={() => setSubDialog('remove')}>
            {isArchived ? 'Restore article' : 'Remove article'}
          </button>
        </section>
      </SfDialogShell>
    );
  }

  // Sub-dialog: Remove / Restore article (#sf-remove)
  if (subDialog === 'remove' && product) {
    const blockedParts: string[] = [];
    if (product.totalAvailable > 0) blockedParts.push(`${product.totalAvailable} available`);
    if (product.totalReserved > 0) blockedParts.push(`${product.totalReserved} reserved`);
    if (product.totalQuarantined > 0) blockedParts.push(`${product.totalQuarantined} quarantined`);
    if (product.totalInTransit > 0) blockedParts.push(`${product.totalInTransit} in transit`);
    if (product.totalPendingLabels > 0) blockedParts.push(`${product.totalPendingLabels} pending stickers`);

    return (
      <SfDialogShell
        open={open}
        id="sf-remove"
        title={isArchived ? 'Restore article' : 'Remove article'}
        message={error}
        isError={Boolean(error)}
        onClose={() => setSubDialog(null)}
      >
        <div className="sf-id">
          <b>{product.name}</b>
          <span>{product.sku}</span>
        </div>
        <p className="sf-help">
          {isArchived
            ? 'Restore to the active catalogue and Sell. Existing barcodes are reused.'
            : 'Removal archives the article from active Stock and Sell. Past receipts, barcodes and stock history are retained. No stock is deleted.'}
        </p>
        {!isArchived && blockedParts.length > 0 ? (
          <p className="sf-help" style={{ color: '#976300' }}>
            Current balances: {blockedParts.join(' · ')}. You can still archive from active selling,
            or resolve stock through Stock operations first.
          </p>
        ) : null}
        <button
          type="button"
          id="sf-remove-confirm"
          className="sf-primary"
          disabled={submitting}
          onClick={handleArchiveOrRestore}
        >
          {submitting
            ? 'Updating...'
            : isArchived
              ? 'Restore article'
              : 'Remove from active catalogue'}
        </button>
        <button type="button" onClick={() => setSubDialog(null)}>
          Back to product
        </button>
      </SfDialogShell>
    );
  }

  // Sub-dialog: Add sizes or colours (#sc-options)
  if (subDialog === 'add_options' && product) {
    return (
      <SfDialogShell
        open={open}
        id="sc-options"
        title="Add sizes or colours"
        message={error}
        isError={Boolean(error)}
        onClose={() => setSubDialog(null)}
      >
        <div className="sf-id">
          <b>{product.name}</b>
          <span>
            {product.sku} · {variants.length} existing variants
          </span>
        </div>
        <p className="sf-help">
          Existing combinations, quantities and barcodes stay unchanged. New combinations start at
          zero stock. Receive them through the normal purchase workflow.
        </p>
        <label>
          Additional colours (comma separated)
          <input
            id="sc-colours"
            maxLength={150}
            placeholder="e.g. Tan, Navy"
            value={extraColours}
            onChange={(e) => setExtraColours(e.target.value)}
          />
        </label>
        <label>
          Additional sizes (comma separated)
          <input
            id="sc-sizes"
            maxLength={100}
            placeholder="e.g. 46, 47"
            value={extraSizes}
            onChange={(e) => setExtraSizes(e.target.value)}
          />
        </label>
        <div id="sc-options-preview" role="status">
          {addOptionsPreview.toAdd.length} new variants · 0 opening {unit}
        </div>
        <button
          type="button"
          className="sf-primary"
          id="sc-options-save"
          disabled={submitting || addOptionsPreview.toAdd.length === 0}
          onClick={handleSaveAddOptions}
        >
          {submitting ? 'Creating...' : 'Create new variants'}
        </button>
        <button type="button" onClick={() => setSubDialog(null)}>
          Back to product
        </button>
      </SfDialogShell>
    );
  }

  // Sub-dialog: Link supplier barcode (#sc-link)
  if (subDialog === 'link_barcode' && product && selectedVariant) {
    const aliasCodes = (selectedVariant.barcodes || []).filter((b) => !b.isPrimary);
    return (
      <SfDialogShell
        open={open}
        id="sc-link"
        title="Link supplier barcode"
        message={error || statusMsg}
        isError={Boolean(error)}
        onClose={() => setSubDialog(null)}
      >
        <div className="sf-id">
          <b>{product.name}</b>
          <span>
            {[selectedVariant.colourName, selectedVariant.sizeName].filter(Boolean).join(' · ') ||
              'One size'}
          </span>
          <span>Permanent barcode: {selectedVariant.barcode || selectedVariant.sku || 'Pending'}</span>
        </div>
        <p className="sf-help">
          An optional supplier barcode is an additional lookup code. Labels, stock and previous
          receipts keep the original barcode.
        </p>
        <label>
          Supplier barcode
          <input
            id="sc-alias"
            autoComplete="off"
            maxLength={48}
            placeholder="Scan or type supplier code"
            value={supplierBarcode}
            onChange={(e) => setSupplierBarcode(e.target.value)}
          />
        </label>
        <p id="sc-linked" className="sf-help">
          {aliasCodes.length > 0
            ? `Linked codes: ${aliasCodes.map((b) => b.barcode).join(', ')}`
            : 'No supplier barcode linked'}
        </p>
        <button
          type="button"
          className="sf-primary"
          id="sc-link-save"
          disabled={submitting || !supplierBarcode.trim()}
          onClick={handleLinkSupplierBarcode}
        >
          {submitting ? 'Linking...' : 'Link barcode'}
        </button>
        <button type="button" onClick={() => setSubDialog(null)}>
          Back to product
        </button>
      </SfDialogShell>
    );
  }

  // Sub-dialog: Edit product profile (#m11-profile)
  if (subDialog === 'edit_profile' && product) {
    const fields = m11FieldsFor(productCatKey(product));
    return (
      <SfDialogShell
        open={open}
        id="m11-profile"
        title="Product profile"
        message={error}
        isError={Boolean(error)}
        onClose={() => setSubDialog(null)}
      >
        <div className="sf-id">
          <b>{product.name}</b>
          <span>
            {product.sku} · {deptLabelFor(product)}
          </span>
        </div>
        <div className="m11-field-grid">
          {fields.map(([k, label, options]) => (
            <label key={k}>
              {label}
              {options ? (
                <select
                  value={profileDraft[k] || ''}
                  onChange={(e) => setProfileDraft((prev) => ({ ...prev, [k]: e.target.value }))}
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
                  value={profileDraft[k] || ''}
                  onChange={(e) => setProfileDraft((prev) => ({ ...prev, [k]: e.target.value }))}
                />
              )}
            </label>
          ))}
        </div>
        <button
          type="button"
          className="sf-primary"
          disabled={submitting}
          onClick={handleSaveProfile}
        >
          {submitting ? 'Saving...' : 'Save profile'}
        </button>
        <button type="button" onClick={() => setSubDialog(null)}>
          Back to product
        </button>
      </SfDialogShell>
    );
  }

  // Sub-dialog: Batch replacement labels (#focus-batch-labels-dialog)
  if (subDialog === 'batch_labels' && product) {
    return (
      <SfDialogShell
        open={open}
        id="focus-batch-labels-dialog"
        title="Batch replacement labels"
        message={error}
        isError={Boolean(error)}
        onClose={() => setSubDialog(null)}
      >
        <div className="sf-id">
          <b>{product.name}</b>
          <span>{product.sku} · 50 × 25 mm · 203 DPI</span>
        </div>
        <p className="sf-help">
          Enter copies only for variants that need replacement stickers. This does not change stock.
        </p>
        <div className="focus-batch-list">
          {variants.map((v) => (
            <label key={v.id} className="focus-batch-row">
              <span>
                <b>{[v.colourName, v.sizeName].filter(Boolean).join(' · ') || 'One size'}</b>
                <small>{v.barcode || v.sku || 'Auto barcode'}</small>
              </span>
              <input
                inputMode="numeric"
                value={batchCopies[v.id] ?? '0'}
                onChange={(e) =>
                  setBatchCopies((prev) => ({
                    ...prev,
                    [v.id]: e.target.value.replace(/[^0-9]/g, '').slice(0, 3),
                  }))
                }
              />
            </label>
          ))}
        </div>
        <label>
          Replacement reason
          <select
            id="focus-batch-reason"
            value={batchReason}
            onChange={(e) => setBatchReason(e.target.value)}
          >
            <option value="">Choose reason</option>
            <option value="Damaged sticker">Damaged sticker</option>
            <option value="Missing sticker">Missing sticker</option>
            <option value="Price update">Price update</option>
            <option value="Other replacement">Other replacement</option>
          </select>
        </label>
        <div id="focus-batch-total" role="status">
          {batchSummary.total} stickers · {batchSummary.lines.length} variants · inventory change 0
        </div>
        <button
          type="button"
          className="sf-primary"
          id="focus-batch-prepare"
          disabled={submitting || batchSummary.total === 0 || !batchReason}
          onClick={handlePrepareBatchLabels}
        >
          {submitting ? 'Preparing...' : 'Prepare replacement labels'}
        </button>
        <button type="button" onClick={() => setSubDialog(null)}>
          Back to product
        </button>
      </SfDialogShell>
    );
  }

  // Sub-dialog: Cancel pending stickers (#safe-cancel-labels)
  if (subDialog === 'cancel_labels' && product) {
    return (
      <SfDialogShell
        open={open}
        id="safe-cancel-labels"
        title="Cancel pending stickers"
        message={error}
        isError={Boolean(error)}
        onClose={() => setSubDialog(null)}
      >
        <div className="sf-id">
          <b>{product.name}</b>
          <span>Only unprinted pending label batches can be cancelled.</span>
        </div>
        <label>
          Pending label batch
          <select
            id="safe-label-line"
            value={cancelBatchId}
            onChange={(e) => setCancelBatchId(e.target.value)}
          >
            {pendingBatches.length === 0 ? (
              <option value="">No pending batches for this article</option>
            ) : (
              pendingBatches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batchNumber || b.id.slice(0, 8)} · {b.pendingQty ?? b.totalRequested ?? 0} pending
                </option>
              ))
            )}
          </select>
        </label>
        <label>
          Reason
          <input
            id="safe-label-reason"
            maxLength={120}
            placeholder="e.g. returned to supplier"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
        </label>
        <p className="sf-help">No stock change. Already printed stickers remain unchanged.</p>
        <button
          type="button"
          className="sf-primary"
          id="safe-label-confirm"
          disabled={submitting || !cancelBatchId}
          onClick={handleCancelPendingLabels}
        >
          {submitting ? 'Cancelling...' : 'Cancel pending stickers'}
        </button>
        <button type="button" onClick={() => setSubDialog(null)}>
          Back to product
        </button>
      </SfDialogShell>
    );
  }

  // Main Product Detail Dialog (#focus-article)
  return (
    <SfDialogShell
      open={open}
      id="focus-article"
      title={product ? product.name : 'Product details'}
      message={error || statusMsg}
      isError={Boolean(error)}
      onClose={onClose}
    >
      {loading || !product ? (
        <p className="sf-help">{loading ? 'Loading product details...' : 'Product not found.'}</p>
      ) : (
        <>
          <div className="m1-product-summary">
            <div className="m1-product-meta">
              <div>
                <small>ARTICLE / SKU</small>
                <b>{product.sku || '—'}</b>
                <span>
                  {deptLabelFor(product)}
                  {product.categoryPath && product.categoryPath !== 'Uncategorized'
                    ? ` / ${product.categoryPath}`
                    : ''}{' '}
                  · {variants.length} variants
                </span>
              </div>
              <div>
                <small>SELLING PRICE</small>
                <b>{priceText}</b>
                <span>{product.productType === 'shoe' ? 'Per pair' : 'Per piece'}</span>
              </div>
            </div>
            <div className="m1-stock-status" data-archived={String(isArchived)}>
              {isArchived ? 'Archived · restore before stock operations' : 'Active product'} ·{' '}
              {product.totalPendingLabels} pending stickers
            </div>
          </div>

          <div className="m11-profile-strip">
            <div>
              <b>Product profile</b>
              <small>{m11ProfileSummary(product.retailProfile)}</small>
            </div>
            {allowOps ? (
              <button type="button" id="m11-profile-open" onClick={openProfileDialog}>
                Edit profile
              </button>
            ) : null}
          </div>

          <div className="m1-section-title">
            <b>Stock availability</b>
            <span>{branchName}</span>
          </div>
          <div className="focus-state-grid">
            <div>
              <span>Available</span>
              <b>{product.totalAvailable}</b>
            </div>
            <div>
              <span>Reserved</span>
              <b>{product.totalReserved}</b>
            </div>
            <div>
              <span>Quarantine</span>
              <b>{product.totalQuarantined}</b>
            </div>
            <div>
              <span>In transit</span>
              <b>{product.totalInTransit}</b>
            </div>
          </div>

          <div className="m1-section-title">
            <b>{product.productType === 'shoe' ? 'Sizes & colours' : 'Product variants'}</b>
            <span>{variants.length} variants</span>
          </div>
          <p className="sf-help">
            Tap a quantity to open its barcode and actions. Available excludes reserved, quarantine
            and transit.
          </p>

          {product.productType === 'shoe' ? (
            <>
              <div className="focus-matrix-wrap">
                <table className="focus-matrix">
                  <thead>
                    <tr>
                      <th>Colour / size</th>
                      {sizes.map((z) => (
                        <th key={z} scope="col">
                          {z}
                        </th>
                      ))}
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {colors.map((c) => {
                      const rowTotal = variants
                        .filter((v) => (v.colourName || 'One colour') === c)
                        .reduce((s, v) => s + v.available, 0);
                      return (
                        <tr key={c}>
                          <th scope="row">{c}</th>
                          {sizes.map((z) => {
                            const v = variants.find(
                              (r) =>
                                (r.colourName || 'One colour') === c &&
                                (r.sizeName || 'One size') === z
                            );
                            if (!v) return <td key={z}>—</td>;
                            const qtyState =
                              v.available === 0 ? 'zero' : v.available === 1 ? 'last' : 'ok';
                            return (
                              <td key={z}>
                                <button
                                  type="button"
                                  className="focus-cell"
                                  data-variant={v.id}
                                  data-qty={qtyState}
                                  aria-pressed={selectedVariantId === v.id}
                                  aria-label={`${c} · ${z} · ${v.available} available`}
                                  onClick={() => setSelectedVariantId(v.id)}
                                >
                                  {v.available}
                                </button>
                              </td>
                            );
                          })}
                          <td className="m2-matrix-total">{rowTotal}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>Total</th>
                      {sizes.map((z) => (
                        <td key={z} className="m2-matrix-total">
                          {variants
                            .filter((v) => (v.sizeName || 'One size') === z)
                            .reduce((s, v) => s + v.available, 0)}
                        </td>
                      ))}
                      <td className="m2-matrix-grand">{product.totalAvailable}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className="m2-legend">
                Red: out of stock · Amber: last pair · Total: available pairs
              </p>

              <label>
                Find a size or colour
                <input
                  id="m2-variant-search"
                  placeholder="e.g. Black 42"
                  value={variantSearch}
                  onChange={(e) => setVariantSearch(e.target.value)}
                />
              </label>
              {variantSearch.trim() ? (
                <div id="m2-variant-results" role="status">
                  {variantSearchMatches.length > 0 ? (
                    variantSearchMatches.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        className="m2-variant-result"
                        onClick={() => setSelectedVariantId(v.id)}
                      >
                        {[v.colourName, v.sizeName].filter(Boolean).join(' · ')} · {v.available}{' '}
                        available
                      </button>
                    ))
                  ) : (
                    <p className="sf-help">No matching sizes or colours.</p>
                  )}
                </div>
              ) : null}
            </>
          ) : (
            <div className="focus-piece-list">
              {variants.map((v) => {
                const qtyState = v.available === 0 ? 'zero' : v.available === 1 ? 'last' : 'ok';
                return (
                  <div key={v.id}>
                    <span>
                      {[v.colourName, v.sizeName].filter(Boolean).join(' · ') || 'One size'}
                    </span>
                    <button
                      type="button"
                      className="focus-cell"
                      data-variant={v.id}
                      data-qty={qtyState}
                      aria-pressed={selectedVariantId === v.id}
                      onClick={() => setSelectedVariantId(v.id)}
                    >
                      {v.available}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {selectedVariant ? (
            <div id="focus-variant-detail">
              <div className="focus-variant-detail">
                <b>
                  {[selectedVariant.colourName, selectedVariant.sizeName]
                    .filter(Boolean)
                    .join(' · ') || 'One size'}
                </b>
                <span>Barcode: {selectedVariant.barcode || selectedVariant.sku || 'Pending'}</span>
                <div className="focus-state-grid">
                  <div>
                    <span>Available</span>
                    <b>{selectedVariant.available}</b>
                  </div>
                  <div>
                    <span>Reserved</span>
                    <b>{selectedVariant.reserved}</b>
                  </div>
                  <div>
                    <span>Quarantine</span>
                    <b>{selectedVariant.quarantined}</b>
                  </div>
                  <div>
                    <span>In transit</span>
                    <b>{selectedVariant.inTransit}</b>
                  </div>
                </div>
                <span>Pending stickers: {selectedVariant.pendingLabels}</span>
                {allowOps ? (
                  <div className="focus-detail-actions">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenReceive({ productId: product.id, variantId: selectedVariant.id });
                      }}
                    >
                      Receive variant
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenLabels({
                          tab: 'new_batch',
                          productId: product.id,
                          variantId: selectedVariant.id,
                        });
                      }}
                    >
                      Create variant labels
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenV21Op('Stock count', selectedVariant.id);
                      }}
                    >
                      Count variant
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenV21Op('Reservations', selectedVariant.id);
                      }}
                    >
                      Reserve variant
                    </button>
                    <button type="button" id="sc-link-open" onClick={openLinkBarcodeDialog}>
                      Link supplier barcode
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="m1-section-title">
            <b>Product actions</b>
          </div>
          <div className="focus-detail-actions">
            {allowOps ? (
              <>
                <button
                  type="button"
                  id="focus-receive-all"
                  onClick={() => {
                    onClose();
                    onOpenReceive({
                      productId: product.id,
                      easyMatrix: product.productType === 'shoe',
                    });
                  }}
                >
                  Receive {unit}
                </button>
                <button
                  type="button"
                  id="focus-label-all"
                  onClick={() => {
                    onClose();
                    onOpenLabels({ tab: 'new_batch', productId: product.id });
                  }}
                >
                  Create labels
                </button>
                <button
                  type="button"
                  id="focus-batch-labels"
                  onClick={openBatchLabelsDialog}
                >
                  Batch replacement labels
                </button>
              </>
            ) : null}
            {allowOps && product.totalPendingLabels > 0 ? (
              <button
                type="button"
                id="safe-label-cancel"
                onClick={openCancelLabelsDialog}
              >
                Cancel pending stickers
              </button>
            ) : null}
            {allowOps && product.productType === 'shoe' ? (
              <button
                type="button"
                id="sc-add-options"
                onClick={openAddOptionsDialog}
              >
                Add sizes or colours
              </button>
            ) : null}
            {canWrite ? (
              <>
                <button type="button" id="focus-manage" onClick={openManageDialog}>
                  Manage article
                </button>
                <button
                  type="button"
                  id="m1-product-history"
                  onClick={() => {
                    onClose();
                    onOpenHistory(product.id, product.name);
                  }}
                >
                  Stock history
                </button>
                <button
                  type="button"
                  id="m7-product-locations"
                  onClick={() => {
                    onClose();
                    onOpenLocations(product.id);
                  }}
                >
                  Location inventory
                </button>
                <button
                  type="button"
                  id="focus-remove"
                  onClick={() => {
                    setError(null);
                    setSubDialog('remove');
                  }}
                >
                  {isArchived ? 'Restore article' : 'Remove article'}
                </button>
              </>
            ) : null}
          </div>
        </>
      )}
    </SfDialogShell>
  );
}
