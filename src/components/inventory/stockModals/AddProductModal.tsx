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

export interface StockCategoryItem {
  id: string;
  parentId: string | null;
  name: string;
  categoryType: string;
  department: string;
  productCount?: number;
}

export interface SizeSetItem {
  id: string;
  name: string;
  productType: string;
  department: string;
  sizeSystem: string;
  sizes: string[];
  coreSizes: string[];
}

interface AddProductModalProps {
  open: boolean;
  initialType: 'shoe' | 'bag' | 'shoe_care';
  allowedBusinessCategories: string[];
  categories: StockCategoryItem[];
  sizeSets: SizeSetItem[];
  branchId?: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const COLOR_PRESETS = ['Black', 'Brown', 'Tan', 'Beige', 'White', 'Navy', 'Olive', 'Burgundy', 'Grey'];

export function AddProductModal({
  open,
  initialType,
  allowedBusinessCategories,
  categories,
  sizeSets,
  branchId,
  onClose,
  onSaved,
}: AddProductModalProps) {
  const hasFootwear = allowedBusinessCategories.includes('footwear');
  const hasBags = allowedBusinessCategories.includes('bags');

  const [productType, setProductType] = useState<'shoe' | 'bag' | 'shoe_care'>(initialType);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [brand, setBrand] = useState('');
  const [department, setDepartment] = useState('men');
  const [categoryId, setCategoryId] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [reorderLevel, setReorderLevel] = useState('2');
  const [createPendingLabels, setCreatePendingLabels] = useState(true);

  // Footwear & Bag variant state
  const [selectedSizeSetId, setSelectedSizeSetId] = useState('');
  const [sizes, setSizes] = useState<string[]>(['40', '41', '42', '43', '44']);
  const [customSizeInput, setCustomSizeInput] = useState('');
  const [colors, setColors] = useState<string[]>(['Black']);
  const [customColorInput, setCustomColorInput] = useState('');
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});

  // Bag specific fields
  const [material, setMaterial] = useState('');
  const [dimensions, setDimensions] = useState('');

  // Shoe Care specific fields
  const [careType, setCareType] = useState('Polish / Cream');
  const [packagingLabel, setPackagingLabel] = useState('100 ml');
  const [careOpeningQty, setCareOpeningQty] = useState('12');
  const [careBarcode, setCareBarcode] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setProductType(initialType);
    setError(null);
    setName('');
    setSku('');
    setBrand('');
    setCostPrice('');
    setSellingPrice('');
    setSalePrice('');
    setDescription('');
    setImageUrl('');
    setQtyMap({});
    setCareBarcode('');
    setCareOpeningQty('12');

    if (initialType === 'bag') {
      setDepartment('bags');
      setSizes(['One Size']);
      setColors(['Black']);
    } else if (initialType === 'shoe_care') {
      setDepartment('shoe_care');
      setSizes([]);
      setColors([]);
    } else {
      setDepartment('men');
      setSizes(['40', '41', '42', '43', '44']);
      setColors(['Black']);
    }
  }, [open, initialType]);

  const matchingSizeSets = useMemo(
    () => sizeSets.filter((s) => s.productType === productType),
    [sizeSets, productType]
  );

  useEffect(() => {
    if (!open || productType === 'shoe_care') return;
    const first =
      matchingSizeSets.find((s) => s.department === department) || matchingSizeSets[0];
    if (first) {
      setSelectedSizeSetId(first.id);
      setSizes(first.sizes);
    }
  }, [open, productType, department, matchingSizeSets]);

  const rootCategories = useMemo(
    () => categories.filter((c) => !c.parentId),
    [categories]
  );
  const subcategories = useMemo(
    () => categories.filter((c) => c.parentId && c.parentId === categoryId),
    [categories, categoryId]
  );

  const toggleColor = (col: string) => {
    setColors((prev) =>
      prev.includes(col)
        ? prev.length > 1
          ? prev.filter((c) => c !== col)
          : prev
        : [...prev, col]
    );
  };

  const addCustomColor = () => {
    const clean = customColorInput.trim();
    if (!clean) return;
    if (!colors.includes(clean)) setColors((prev) => [...prev, clean]);
    setCustomColorInput('');
  };

  const addCustomSize = () => {
    const clean = customSizeInput.trim();
    if (!clean) return;
    if (!sizes.includes(clean)) setSizes((prev) => [...prev, clean]);
    setCustomSizeInput('');
  };

  const fillCartonCurve = (qtyPerCell: number) => {
    const next: Record<string, number> = { ...qtyMap };
    for (const c of colors) {
      for (const s of sizes) {
        next[`${c}::${s}`] = qtyPerCell;
      }
    }
    setQtyMap(next);
  };

  const totalOpeningUnits = useMemo(() => {
    if (productType === 'shoe_care') return Math.max(0, Number(careOpeningQty) || 0);
    let total = 0;
    for (const c of colors) {
      for (const s of sizes) {
        total += Math.max(0, Number(qtyMap[`${c}::${s}`] || 0));
      }
    }
    return total;
  }, [productType, careOpeningQty, colors, sizes, qtyMap]);

  const handleSubmit = async () => {
    setError(null);
    if (name.trim().length < 2) {
      setError('Enter a product name (at least 2 characters).');
      return;
    }
    const sellNum = Number(sellingPrice);
    if (!Number.isFinite(sellNum) || sellNum <= 0) {
      setError('Enter a valid selling price greater than 0.');
      return;
    }
    const costNum = Number(costPrice || 0);
    if (!Number.isFinite(costNum) || costNum < 0) {
      setError('Cost price must be 0 or greater.');
      return;
    }

    const activeSizeSet = sizeSets.find((s) => s.id === selectedSizeSetId);
    const payload: Record<string, unknown> = {
      productType,
      name: name.trim(),
      sku: sku.trim() || undefined,
      brand: brand.trim() || undefined,
      department,
      categoryId: categoryId || undefined,
      subcategoryId: subcategoryId || undefined,
      costPrice: costNum,
      sellingPrice: sellNum,
      salePrice: salePrice && Number(salePrice) > 0 ? Number(salePrice) : null,
      description: description.trim() || undefined,
      imageUrl: imageUrl.trim() || undefined,
      reorderLevel: Math.max(0, Number(reorderLevel) || 2),
      createPendingLabels,
    };

    if (productType === 'shoe') {
      payload.sizeSystem = activeSizeSet?.sizeSystem || 'EU';
      payload.sizes = sizes;
      payload.coreSizes = activeSizeSet?.coreSizes || [];
      payload.colors = colors;
      payload.openingQtyMap = qtyMap;
    } else if (productType === 'bag') {
      payload.sizeSystem = 'BAG';
      payload.sizes = sizes.length > 0 ? sizes : ['One Size'];
      payload.colors = colors.length > 0 ? colors : ['Black'];
      payload.openingQtyMap = qtyMap;
      payload.material = material.trim() || undefined;
      payload.dimensions = dimensions.trim() || undefined;
    } else {
      payload.careType = careType;
      payload.packagingLabel = packagingLabel.trim() || 'Standard Pack';
      payload.openingQty = Math.max(0, Number(careOpeningQty) || 0);
      payload.barcode = careBarcode.trim() || undefined;
    }

    setSaving(true);
    const res = await stockApi.createProduct(payload, branchId);
    setSaving(false);

    if (!res.ok) {
      setError(res.error?.message || 'Could not create product.');
      return;
    }

    onSaved(
      `Saved ${name.trim()} (${totalOpeningUnits} ${productType === 'shoe' ? 'pairs' : 'pcs'})`
    );
    onClose();
  };

  const typeTabs: Array<{ id: 'shoe' | 'bag' | 'shoe_care'; label: string }> = [];
  if (hasFootwear || (!hasFootwear && !hasBags)) {
    typeTabs.push({ id: 'shoe', label: 'Add Shoes' });
  }
  if (hasBags) {
    typeTabs.push({ id: 'bag', label: 'Add Bag' });
  }
  if (hasFootwear || (!hasFootwear && !hasBags)) {
    typeTabs.push({ id: 'shoe_care', label: 'Add Shoe Care' });
  }
  if (!typeTabs.some((t) => t.id === productType)) {
    typeTabs.push({
      id: productType,
      label: productType === 'bag' ? 'Add Bag' : productType === 'shoe_care' ? 'Add Shoe Care' : 'Add Shoes',
    });
  }

  return (
    <StockModalShell
      open={open}
      onClose={onClose}
      title={
        productType === 'bag'
          ? 'Add Bag Article'
          : productType === 'shoe_care'
            ? 'Add Shoe Care Item'
            : 'Add Footwear Article'
      }
      subtitle="Saved directly to your live database with variants, barcodes, opening stock, and optional pending labels."
      maxWidth={880}
      footer={
        <>
          <span style={{ marginRight: 'auto', fontSize: '13px', color: '#5B6585', fontWeight: 600 }}>
            Opening total: {totalOpeningUnits} {productType === 'shoe' ? 'pairs' : 'pieces'}
          </span>
          <button type="button" style={secondaryBtnStyle} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" style={primaryBtnStyle} onClick={handleSubmit} disabled={saving}>
            {saving ? 'Saving…' : 'Save Article'}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Product Type Switcher */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {typeTabs.map((t) => {
            const active = productType === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setProductType(t.id);
                  if (t.id === 'bag') {
                    setDepartment('bags');
                    setSizes(['One Size']);
                    setColors(['Black']);
                  } else if (t.id === 'shoe_care') {
                    setDepartment('shoe_care');
                  } else {
                    setDepartment('men');
                    setSizes(['40', '41', '42', '43', '44']);
                    setColors(['Black']);
                  }
                }}
                style={{
                  height: '38px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: active ? '2px solid #162660' : '1px solid #D9CFC0',
                  background: active ? '#162660' : '#FFFFFF',
                  color: active ? '#FFFFFF' : '#162660',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {t.label}
              </button>
            );
          })}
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

        {/* Core Product Fields */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '12px',
          }}
        >
          <div>
            <label style={modalLabelStyle}>Product Name *</label>
            <input
              style={modalInputStyle}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                productType === 'bag'
                  ? 'e.g. Classic Leather Tote'
                  : productType === 'shoe_care'
                    ? 'e.g. Neutral Wax Shoe Polish'
                    : 'e.g. Oxford Leather Loafer'
              }
            />
          </div>
          <div>
            <label style={modalLabelStyle}>Article / SKU (auto if blank)</label>
            <input
              style={modalInputStyle}
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder={productType === 'bag' ? 'BAG-104' : productType === 'shoe_care' ? 'CARE-201' : 'OXF-420'}
            />
          </div>
          <div>
            <label style={modalLabelStyle}>Brand</label>
            <input
              style={modalInputStyle}
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g. Stride, Borjan, Servis"
            />
          </div>
          {productType === 'shoe' ? (
            <div>
              <label style={modalLabelStyle}>Department</label>
              <select
                style={modalInputStyle}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              >
                <option value="men">Men</option>
                <option value="women">Ladies</option>
                <option value="kids">Kids</option>
                <option value="unisex">Unisex</option>
              </select>
            </div>
          ) : null}
          <div>
            <label style={modalLabelStyle}>Category</label>
            <select
              style={modalInputStyle}
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setSubcategoryId('');
              }}
            >
              <option value="">Select category…</option>
              {rootCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {subcategories.length > 0 ? (
            <div>
              <label style={modalLabelStyle}>Subcategory</label>
              <select
                style={modalInputStyle}
                value={subcategoryId}
                onChange={(e) => setSubcategoryId(e.target.value)}
              >
                <option value="">None</option>
                {subcategories.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        {/* Pricing Row */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: '12px',
          }}
        >
          <div>
            <label style={modalLabelStyle}>Cost Price (PKR)</label>
            <input
              type="number"
              min="0"
              style={modalInputStyle}
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              placeholder="0"
            />
          </div>
          <div>
            <label style={modalLabelStyle}>Selling Price (PKR) *</label>
            <input
              type="number"
              min="1"
              style={modalInputStyle}
              value={sellingPrice}
              onChange={(e) => setSellingPrice(e.target.value)}
              placeholder="e.g. 4500"
            />
          </div>
          <div>
            <label style={modalLabelStyle}>Sale / Offer Price (optional)</label>
            <input
              type="number"
              min="0"
              style={modalInputStyle}
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
              placeholder="Leave blank if none"
            />
          </div>
          <div>
            <label style={modalLabelStyle}>Low Stock Alert Level</label>
            <input
              type="number"
              min="0"
              style={modalInputStyle}
              value={reorderLevel}
              onChange={(e) => setReorderLevel(e.target.value)}
            />
          </div>
        </div>

        {/* Bag-Specific Attributes */}
        {productType === 'bag' ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '12px',
              padding: '12px 14px',
              borderRadius: '12px',
              background: '#FAF6F0',
              border: '1px solid #E9E1D5',
            }}
          >
            <div>
              <label style={modalLabelStyle}>Material</label>
              <input
                style={modalInputStyle}
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                placeholder="e.g. Full-grain leather, Canvas, PU"
              />
            </div>
            <div>
              <label style={modalLabelStyle}>Dimensions / Capacity</label>
              <input
                style={modalInputStyle}
                value={dimensions}
                onChange={(e) => setDimensions(e.target.value)}
                placeholder="e.g. 34 × 26 × 12 cm"
              />
            </div>
          </div>
        ) : null}

        {/* Shoe Care Specific Simple Stock Entry (NO Footwear Size Matrix!) */}
        {productType === 'shoe_care' ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '12px',
              padding: '14px',
              borderRadius: '12px',
              background: '#FAF6F0',
              border: '1px solid #E9E1D5',
            }}
          >
            <div>
              <label style={modalLabelStyle}>Care Item Type</label>
              <select
                style={modalInputStyle}
                value={careType}
                onChange={(e) => setCareType(e.target.value)}
              >
                <option value="Polish / Cream">Polish / Cream</option>
                <option value="Protector Spray">Protector Spray</option>
                <option value="Brush / Sponge">Brush / Sponge</option>
                <option value="Insoles">Insoles</option>
                <option value="Shoelaces">Shoelaces</option>
                <option value="Cleaning Kit">Cleaning Kit</option>
              </select>
            </div>
            <div>
              <label style={modalLabelStyle}>Packaging / Volume / Weight</label>
              <input
                style={modalInputStyle}
                value={packagingLabel}
                onChange={(e) => setPackagingLabel(e.target.value)}
                placeholder="e.g. 100 ml, 75 g, Pair"
              />
            </div>
            <div>
              <label style={modalLabelStyle}>Opening Stock Qty</label>
              <input
                type="number"
                min="0"
                style={modalInputStyle}
                value={careOpeningQty}
                onChange={(e) => setCareOpeningQty(e.target.value)}
              />
            </div>
            <div>
              <label style={modalLabelStyle}>Barcode (auto if blank)</label>
              <input
                style={modalInputStyle}
                value={careBarcode}
                onChange={(e) => setCareBarcode(e.target.value)}
                placeholder="Scan or leave blank"
              />
            </div>
          </div>
        ) : (
          /* Shoes & Bags Colors + Size Matrix */
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              padding: '14px',
              borderRadius: '12px',
              background: '#FAF6F0',
              border: '1px solid #E9E1D5',
            }}
          >
            {/* Colors */}
            <div>
              <label style={modalLabelStyle}>Colours</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                {COLOR_PRESETS.map((c) => {
                  const on = colors.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => toggleColor(c)}
                      style={{
                        height: '32px',
                        padding: '0 11px',
                        borderRadius: '8px',
                        border: on ? '2px solid #162660' : '1px solid #D9CFC0',
                        background: on ? '#EEF5FE' : '#FFFFFF',
                        color: '#162660',
                        fontSize: '12.5px',
                        fontWeight: on ? 700 : 500,
                        cursor: 'pointer',
                      }}
                    >
                      {c}
                    </button>
                  );
                })}
                {colors
                  .filter((c) => !COLOR_PRESETS.includes(c))
                  .map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => toggleColor(c)}
                      style={{
                        height: '32px',
                        padding: '0 11px',
                        borderRadius: '8px',
                        border: '2px solid #162660',
                        background: '#EEF5FE',
                        color: '#162660',
                        fontSize: '12.5px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {c} ×
                    </button>
                  ))}
              </div>
              <div style={{ display: 'flex', gap: '8px', maxWidth: '340px' }}>
                <input
                  style={{ ...modalInputStyle, height: '36px' }}
                  value={customColorInput}
                  onChange={(e) => setCustomColorInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomColor();
                    }
                  }}
                  placeholder="Add custom colour…"
                />
                <button
                  type="button"
                  onClick={addCustomColor}
                  style={{ ...secondaryBtnStyle, height: '36px', padding: '0 12px' }}
                >
                  <Plus size={15} /> Add
                </button>
              </div>
            </div>

            {/* Size Set & Sizes */}
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap',
                  marginBottom: '8px',
                }}
              >
                <label style={{ ...modalLabelStyle, marginBottom: 0 }}>
                  {productType === 'bag' ? 'Bag Sizes' : 'Size Run (EU / UK)'}
                </label>
                {matchingSizeSets.length > 0 ? (
                  <select
                    value={selectedSizeSetId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedSizeSetId(nextId);
                      const found = sizeSets.find((s) => s.id === nextId);
                      if (found) setSizes(found.sizes);
                    }}
                    style={{
                      height: '34px',
                      padding: '0 10px',
                      borderRadius: '8px',
                      border: '1px solid #D9CFC0',
                      background: '#FFFFFF',
                      fontSize: '12.5px',
                      color: '#162660',
                    }}
                  >
                    {matchingSizeSets.map((ss) => (
                      <option key={ss.id} value={ss.id}>
                        {ss.name}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                {sizes.map((sz) => (
                  <span
                    key={sz}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      height: '30px',
                      padding: '0 10px',
                      borderRadius: '8px',
                      background: '#FFFFFF',
                      border: '1px solid #D9CFC0',
                      fontSize: '12.5px',
                      fontWeight: 700,
                    }}
                  >
                    {sz}
                    {sizes.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => setSizes((prev) => prev.filter((x) => x !== sz))}
                        style={{
                          border: 0,
                          background: 'transparent',
                          color: '#B42318',
                          cursor: 'pointer',
                          padding: 0,
                          display: 'inline-flex',
                        }}
                        aria-label={`Remove size ${sz}`}
                      >
                        <Trash2 size={12} />
                      </button>
                    ) : null}
                  </span>
                ))}
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  style={{ ...modalInputStyle, height: '36px', maxWidth: '180px' }}
                  value={customSizeInput}
                  onChange={(e) => setCustomSizeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomSize();
                    }
                  }}
                  placeholder="Add size…"
                />
                <button
                  type="button"
                  onClick={addCustomSize}
                  style={{ ...secondaryBtnStyle, height: '36px', padding: '0 12px' }}
                >
                  <Plus size={15} /> Size
                </button>
                <div style={{ marginLeft: 'auto', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => fillCartonCurve(2)}
                    style={{ ...secondaryBtnStyle, height: '34px', padding: '0 10px', fontSize: '12px' }}
                  >
                    Fill +2 each
                  </button>
                  <button
                    type="button"
                    onClick={() => fillCartonCurve(4)}
                    style={{ ...secondaryBtnStyle, height: '34px', padding: '0 10px', fontSize: '12px' }}
                  >
                    Carton (4 each)
                  </button>
                  <button
                    type="button"
                    onClick={() => fillCartonCurve(0)}
                    style={{ ...secondaryBtnStyle, height: '34px', padding: '0 10px', fontSize: '12px' }}
                  >
                    Clear
                  </button>
                </div>
              </div>
            </div>

            {/* Opening Stock Grid */}
            <div style={{ overflowX: 'auto' }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  background: '#FFFFFF',
                  borderRadius: '10px',
                  overflow: 'hidden',
                  border: '1px solid #E9E1D5',
                }}
              >
                <thead>
                  <tr style={{ background: '#F6F0E7' }}>
                    <th
                      style={{
                        textAlign: 'left',
                        padding: '8px 10px',
                        fontSize: '12px',
                        fontWeight: 700,
                        color: '#454F70',
                      }}
                    >
                      Colour \ Size
                    </th>
                    {sizes.map((sz) => (
                      <th
                        key={sz}
                        style={{
                          textAlign: 'center',
                          padding: '8px 6px',
                          fontSize: '12px',
                          fontWeight: 700,
                          color: '#162660',
                        }}
                      >
                        {sz}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {colors.map((col) => (
                    <tr key={col} style={{ borderTop: '1px solid #E9E1D5' }}>
                      <td style={{ padding: '8px 10px', fontSize: '13px', fontWeight: 700 }}>
                        {col}
                      </td>
                      {sizes.map((sz) => {
                        const key = `${col}::${sz}`;
                        return (
                          <td key={sz} style={{ padding: '6px 4px', textAlign: 'center' }}>
                            <input
                              type="number"
                              min="0"
                              value={qtyMap[key] ?? 0}
                              onChange={(e) =>
                                setQtyMap((prev) => ({
                                  ...prev,
                                  [key]: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                                }))
                              }
                              style={{
                                width: '56px',
                                height: '34px',
                                textAlign: 'center',
                                borderRadius: '8px',
                                border: '1px solid #D9CFC0',
                                fontSize: '13px',
                                fontWeight: 600,
                                color: '#162660',
                              }}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Description, Image & Label Option */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '12px',
          }}
        >
          <div>
            <label style={modalLabelStyle}>Image URL (optional)</label>
            <input
              style={modalInputStyle}
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://…"
            />
          </div>
          <div>
            <label style={modalLabelStyle}>Description / Notes</label>
            <input
              style={modalInputStyle}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional material, sole, or care notes"
            />
          </div>
        </div>

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13.5px',
            fontWeight: 600,
            color: '#162660',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={createPendingLabels}
            onChange={(e) => setCreatePendingLabels(e.target.checked)}
            style={{ width: '18px', height: '18px', accentColor: '#162660' }}
          />
          Queue barcode labels in Pending Labels for all opening stock units
        </label>
      </div>
    </StockModalShell>
  );
}
