'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Archive, RotateCcw, Plus, Trash2, Tag, ArrowDownToLine, SlidersHorizontal } from 'lucide-react';
import { stockApi } from '@/lib/stockApi';
import {
  StockModalShell,
  dangerBtnStyle,
  modalInputStyle,
  modalLabelStyle,
  primaryBtnStyle,
  secondaryBtnStyle,
} from './StockModalShell';
import type { StockCategoryItem } from './AddProductModal';

interface ProductDetailModalProps {
  open: boolean;
  productId: string | null;
  categories: StockCategoryItem[];
  branchId?: string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: (msg?: string) => void;
  onOpenReceive: (productId: string) => void;
  onOpenAdjust: (variantId: string) => void;
  onOpenLabels: (productId: string) => void;
}

export function ProductDetailModal({
  open,
  productId,
  categories,
  branchId,
  canWrite,
  onClose,
  onChanged,
  onOpenReceive,
  onOpenAdjust,
  onOpenLabels,
}: ProductDetailModalProps) {
  const [tab, setTab] = useState<'overview' | 'variants' | 'edit' | 'history'>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);

  // Edit product fields
  const [editName, setEditName] = useState('');
  const [editSku, setEditSku] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editSubcategoryId, setEditSubcategoryId] = useState('');
  const [editCost, setEditCost] = useState('');
  const [editSell, setEditSell] = useState('');
  const [editSale, setEditSale] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [applyToVars, setApplyToVars] = useState(true);
  const [saving, setSaving] = useState(false);

  // Add new variant row state
  const [newVarColor, setNewVarColor] = useState('');
  const [newVarSize, setNewVarSize] = useState('');

  const loadDetail = useCallback(async () => {
    if (!productId) return;
    setLoading(true);
    setError(null);
    const res = await stockApi.getProduct(productId, branchId);
    setLoading(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not load product details.');
      return;
    }
    setDetail(res.data);
    const p = res.data.product;
    setEditName(p.name || '');
    setEditSku(p.sku || '');
    setEditBrand(p.brand || '');
    setEditCategoryId(p.categoryId || '');
    setEditSubcategoryId(p.subcategoryId || '');
    setEditCost(String(p.costPrice ?? ''));
    setEditSell(String(p.sellingPrice ?? ''));
    setEditSale(p.salePrice ? String(p.salePrice) : '');
    setEditDesc(p.description || '');
  }, [productId, branchId]);

  useEffect(() => {
    if (open && productId) {
      setTab('overview');
      void loadDetail();
    }
  }, [open, productId, loadDetail]);

  const product = detail?.product;

  const handleSaveEdit = async () => {
    if (!product) return;
    setSaving(true);
    setError(null);
    const res = await stockApi.updateProduct(
      product.id,
      {
        name: editName.trim(),
        sku: editSku.trim(),
        brand: editBrand.trim() || null,
        categoryId: editCategoryId || null,
        subcategoryId: editSubcategoryId || null,
        costPrice: Number(editCost || 0),
        sellingPrice: Number(editSell || 0),
        salePrice: editSale && Number(editSale) > 0 ? Number(editSale) : null,
        description: editDesc.trim() || null,
        applyPricesToVariants: applyToVars,
      },
      branchId
    );
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not update product.');
      return;
    }
    setDetail(res.data);
    onChanged('Product updated');
    setTab('overview');
  };

  const handleAddVariant = async () => {
    if (!product || !newVarSize.trim()) {
      setError('Enter a size or packaging label for the new variant.');
      return;
    }
    setSaving(true);
    setError(null);
    const res = await stockApi.updateProductVariants(
      product.id,
      {
        addVariants: [
          {
            colourName: newVarColor.trim() || null,
            sizeName: newVarSize.trim(),
            costPrice: product.costPrice,
            sellingPrice: product.sellingPrice,
          },
        ],
      },
      branchId
    );
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not add variant.');
      return;
    }
    setDetail(res.data);
    setNewVarColor('');
    setNewVarSize('');
    onChanged('Added new variant');
  };

  const handleRemoveVariant = async (variantId: string) => {
    if (!product) return;
    setSaving(true);
    setError(null);
    const res = await stockApi.updateProductVariants(
      product.id,
      { removeVariantIds: [variantId] },
      branchId
    );
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Cannot remove variant.');
      return;
    }
    setDetail(res.data);
    onChanged('Removed variant');
  };

  const handleArchiveToggle = async () => {
    if (!product) return;
    setSaving(true);
    setError(null);
    const res = product.archivedAt
      ? await stockApi.restoreProduct(product.id, branchId)
      : await stockApi.archiveProduct(product.id, branchId);
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not update archive status.');
      return;
    }
    onChanged(product.archivedAt ? `Restored ${product.name}` : `Archived ${product.name}`);
    onClose();
  };

  const rootCats = categories.filter((c) => !c.parentId);
  const subCats = categories.filter((c) => c.parentId === editCategoryId);

  return (
    <StockModalShell
      open={open}
      onClose={onClose}
      title={product ? product.name : 'Article Details'}
      subtitle={
        product
          ? `${product.sku} · ${product.categoryPath} · ${
              product.productType === 'bag'
                ? 'Bag'
                : product.productType === 'shoe_care'
                  ? 'Shoe Care'
                  : 'Footwear'
            }`
          : 'Loading live article data…'
      }
      maxWidth={920}
      footer={
        product ? (
          <>
            {canWrite ? (
              <button
                type="button"
                style={product.archivedAt ? secondaryBtnStyle : dangerBtnStyle}
                onClick={handleArchiveToggle}
                disabled={saving}
              >
                {product.archivedAt ? <RotateCcw size={15} /> : <Archive size={15} />}
                {product.archivedAt ? 'Restore Article' : 'Archive Article'}
              </button>
            ) : null}
            <div style={{ marginLeft: 'auto', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {canWrite && !product.archivedAt ? (
                <>
                  <button
                    type="button"
                    style={secondaryBtnStyle}
                    onClick={() => {
                      onClose();
                      onOpenLabels(product.id);
                    }}
                  >
                    <Tag size={15} /> Queue Labels
                  </button>
                  <button
                    type="button"
                    style={primaryBtnStyle}
                    onClick={() => {
                      onClose();
                      onOpenReceive(product.id);
                    }}
                  >
                    <ArrowDownToLine size={15} /> Receive Stock
                  </button>
                </>
              ) : null}
              <button type="button" style={secondaryBtnStyle} onClick={onClose}>
                Close
              </button>
            </div>
          </>
        ) : null
      }
    >
      {loading ? (
        <div style={{ padding: '28px', textAlign: 'center', color: '#5B6585', fontWeight: 600 }}>
          Loading article details…
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          style={{
            marginBottom: '14px',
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

      {product ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Tabs */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', borderBottom: '1px solid #E9E1D5', paddingBottom: '10px' }}>
            {(
              [
                ['overview', 'Overview & Variants'],
                ['variants', 'Edit Sizes / Colours'],
                ['edit', 'Edit Article'],
                ['history', 'Movements & Receipts'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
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

          {tab === 'overview' ? (
            <>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                  gap: '10px',
                }}
              >
                {[
                  ['Available', `${product.totalAvailable} ${product.productType === 'shoe' ? 'pairs' : 'pcs'}`],
                  ['On Hand', `${product.totalOnHand}`],
                  ['Reserved / Held', `${product.totalReserved}`],
                  ['Quarantined', `${product.totalQuarantined}`],
                  ['Pending Labels', `${product.totalPendingLabels}`],
                  [
                    'Price',
                    product.salePrice
                      ? `PKR ${product.salePrice.toLocaleString()} (was ${product.sellingPrice.toLocaleString()})`
                      : `PKR ${product.sellingPrice.toLocaleString()}`,
                  ],
                ].map(([k, val]) => (
                  <div
                    key={k}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '11px',
                      background: '#FAF6F0',
                      border: '1px solid #E9E1D5',
                    }}
                  >
                    <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#5B6585' }}>{k}</div>
                    <div style={{ fontSize: '15px', fontWeight: 700, color: '#162660', marginTop: '2px' }}>
                      {val}
                    </div>
                  </div>
                ))}
              </div>

              {product.description ? (
                <p style={{ margin: 0, fontSize: '13.5px', color: '#454F70' }}>{product.description}</p>
              ) : null}

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ background: '#F6F0E7', textAlign: 'left' }}>
                      <th style={{ padding: '9px 10px' }}>Variant</th>
                      <th style={{ padding: '9px 10px' }}>SKU / Barcode</th>
                      <th style={{ padding: '9px 10px', textAlign: 'right' }}>Avail</th>
                      <th style={{ padding: '9px 10px', textAlign: 'right' }}>Held / Quar</th>
                      <th style={{ padding: '9px 10px', textAlign: 'right' }}>Cost / Sell</th>
                      <th style={{ padding: '9px 10px', textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(product.variants || []).map((v: any) => (
                      <tr key={v.id} style={{ borderTop: '1px solid #E9E1D5' }}>
                        <td style={{ padding: '9px 10px', fontWeight: 700 }}>{v.variantName}</td>
                        <td style={{ padding: '9px 10px', fontFamily: 'monospace', fontSize: '12px', color: '#454F70' }}>
                          <div>{v.sku}</div>
                          <div style={{ color: '#6E7794' }}>{v.barcode || 'No barcode'}</div>
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 700, color: v.isOut ? '#B42318' : v.isLow ? '#9A5B00' : '#14532D' }}>
                          {v.available}
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', color: '#5B6585' }}>
                          {v.reserved} / {v.quarantined}
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'right' }}>
                          {Number(v.costPrice).toLocaleString()} /{' '}
                          <b>{Number(v.salePrice || v.sellingPrice).toLocaleString()}</b>
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'right' }}>
                          {canWrite ? (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenAdjust(v.id);
                              }}
                              style={{ ...secondaryBtnStyle, height: '30px', padding: '0 10px', fontSize: '12px' }}
                            >
                              <SlidersHorizontal size={13} /> Adjust
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          {tab === 'variants' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {canWrite ? (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr auto',
                    gap: '10px',
                    alignItems: 'end',
                    padding: '12px',
                    borderRadius: '12px',
                    background: '#FAF6F0',
                    border: '1px solid #E9E1D5',
                  }}
                >
                  <div>
                    <label style={modalLabelStyle}>Colour (optional for Shoe Care)</label>
                    <input
                      style={modalInputStyle}
                      value={newVarColor}
                      onChange={(e) => setNewVarColor(e.target.value)}
                      placeholder="e.g. Tan, Black"
                    />
                  </div>
                  <div>
                    <label style={modalLabelStyle}>
                      {product.productType === 'shoe_care' ? 'Packaging / Pack Size *' : 'Size *'}
                    </label>
                    <input
                      style={modalInputStyle}
                      value={newVarSize}
                      onChange={(e) => setNewVarSize(e.target.value)}
                      placeholder={product.productType === 'shoe_care' ? 'e.g. 200 ml' : 'e.g. 45 or Large'}
                    />
                  </div>
                  <button
                    type="button"
                    style={primaryBtnStyle}
                    onClick={handleAddVariant}
                    disabled={saving}
                  >
                    <Plus size={15} /> Add Variant
                  </button>
                </div>
              ) : null}

              <p style={{ margin: 0, fontSize: '12.5px', color: '#5B6585' }}>
                Variants with active stock on hand, reserved, or quarantined units are protected and cannot be deleted until adjusted to 0.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {(product.variants || []).map((v: any) => {
                  const locked = v.onHand > 0 || v.reserved > 0 || v.quarantined > 0;
                  return (
                    <div
                      key={v.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        border: '1px solid #E9E1D5',
                        background: '#FFFFFF',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '14px' }}>{v.variantName}</div>
                        <div style={{ fontSize: '12px', color: '#5B6585' }}>
                          {v.sku} · On hand: {v.onHand} · Barcode: {v.barcode || '—'}
                        </div>
                      </div>
                      {canWrite ? (
                        <button
                          type="button"
                          disabled={locked || saving}
                          onClick={() => handleRemoveVariant(v.id)}
                          title={locked ? 'Stock must be 0 before removing' : 'Remove zero-stock variant'}
                          style={{
                            ...dangerBtnStyle,
                            height: '32px',
                            padding: '0 10px',
                            fontSize: '12px',
                            opacity: locked ? 0.45 : 1,
                            cursor: locked ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <Trash2 size={13} /> {locked ? 'Has Stock' : 'Remove'}
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {tab === 'edit' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: '12px',
                }}
              >
                <div>
                  <label style={modalLabelStyle}>Product Name *</label>
                  <input style={modalInputStyle} value={editName} onChange={(e) => setEditName(e.target.value)} />
                </div>
                <div>
                  <label style={modalLabelStyle}>Article / SKU</label>
                  <input style={modalInputStyle} value={editSku} onChange={(e) => setEditSku(e.target.value)} />
                </div>
                <div>
                  <label style={modalLabelStyle}>Brand</label>
                  <input style={modalInputStyle} value={editBrand} onChange={(e) => setEditBrand(e.target.value)} />
                </div>
                <div>
                  <label style={modalLabelStyle}>Category</label>
                  <select
                    style={modalInputStyle}
                    value={editCategoryId}
                    onChange={(e) => {
                      setEditCategoryId(e.target.value);
                      setEditSubcategoryId('');
                    }}
                  >
                    <option value="">Uncategorized</option>
                    {rootCats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                {subCats.length > 0 ? (
                  <div>
                    <label style={modalLabelStyle}>Subcategory</label>
                    <select
                      style={modalInputStyle}
                      value={editSubcategoryId}
                      onChange={(e) => setEditSubcategoryId(e.target.value)}
                    >
                      <option value="">None</option>
                      {subCats.map((sc) => (
                        <option key={sc.id} value={sc.id}>
                          {sc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                <div>
                  <label style={modalLabelStyle}>Cost Price (PKR)</label>
                  <input type="number" min="0" style={modalInputStyle} value={editCost} onChange={(e) => setEditCost(e.target.value)} />
                </div>
                <div>
                  <label style={modalLabelStyle}>Selling Price (PKR)</label>
                  <input type="number" min="1" style={modalInputStyle} value={editSell} onChange={(e) => setEditSell(e.target.value)} />
                </div>
                <div>
                  <label style={modalLabelStyle}>Sale / Offer Price</label>
                  <input type="number" min="0" style={modalInputStyle} value={editSale} onChange={(e) => setEditSale(e.target.value)} placeholder="Blank = no offer" />
                </div>
              </div>
              <div>
                <label style={modalLabelStyle}>Description</label>
                <input style={modalInputStyle} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={applyToVars}
                  onChange={(e) => setApplyToVars(e.target.checked)}
                  style={{ width: '18px', height: '18px', accentColor: '#162660' }}
                />
                Apply updated cost, selling, and sale prices to all variants of this article
              </label>
              {canWrite ? (
                <div>
                  <button type="button" style={primaryBtnStyle} onClick={handleSaveEdit} disabled={saving}>
                    {saving ? 'Saving…' : 'Save Changes'}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'history' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: '15px', fontWeight: 700 }}>Stock Movements</h3>
                {(detail?.movements || []).length === 0 ? (
                  <div style={{ fontSize: '13px', color: '#5B6585' }}>No movements recorded yet.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {(detail.movements || []).map((m: any) => (
                      <div
                        key={m.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          padding: '8px 12px',
                          borderRadius: '9px',
                          background: '#FAF6F0',
                          border: '1px solid #E9E1D5',
                          fontSize: '13px',
                        }}
                      >
                        <div>
                          <b>{m.variantLabel}</b> · <span style={{ color: '#454F70' }}>{m.movementType}</span>
                          {m.reason ? <div style={{ fontSize: '12px', color: '#5B6585' }}>{m.reason}</div> : null}
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <b style={{ color: m.quantityDelta >= 0 ? '#14532D' : '#B42318' }}>
                            {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                          </b>
                          <div style={{ fontSize: '11.5px', color: '#6E7794' }}>
                            {new Date(m.createdAt).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: '15px', fontWeight: 700 }}>Purchase & Goods Receipts</h3>
                {(detail?.receipts || []).length === 0 ? (
                  <div style={{ fontSize: '13px', color: '#5B6585' }}>No purchase receipts recorded for this article yet.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {(detail.receipts || []).map((r: any) => (
                      <div
                        key={r.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          padding: '8px 12px',
                          borderRadius: '9px',
                          background: '#FFFFFF',
                          border: '1px solid #E9E1D5',
                          fontSize: '13px',
                        }}
                      >
                        <div>
                          <b>{r.receiptNumber || 'GRN'}</b> · {r.supplierName}
                          <div style={{ fontSize: '12px', color: '#5B6585' }}>
                            {r.variantLabel} {r.invoiceNumber ? `· Inv ${r.invoiceNumber}` : ''}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <b>+{r.quantityReceived}</b> @ PKR {Number(r.unitCost).toLocaleString()}
                          <div style={{ fontSize: '11.5px', color: '#6E7794' }}>
                            {new Date(r.receivedAt).toLocaleDateString()}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </StockModalShell>
  );
}
