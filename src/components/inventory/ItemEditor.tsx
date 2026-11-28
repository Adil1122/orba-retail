'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Plus, Trash2, Check } from 'lucide-react';
import { stockApi } from '@/lib/stockApi';
import type { SizeSetItem, StockCategoryItem } from './stockModals/AddProductModal';

interface ItemEditorProps {
  w?: number;
  h?: number;
  role?: string;
  authUser?: any;
  onNavigate?: (page: string, opts?: any) => void;
}

const COLOR_PRESETS = ['Black', 'Brown', 'Tan', 'Beige', 'White', 'Navy', 'Olive', 'Maroon', 'Grey'];

export default function ItemEditor({ authUser, onNavigate }: ItemEditorProps) {
  const [categories, setCategories] = useState<StockCategoryItem[]>([]);
  const [sizeSets, setSizeSets] = useState<SizeSetItem[]>([]);
  const [businessSlugs, setBusinessSlugs] = useState<string[]>(
    authUser?.business?.categorySlugs?.length ? authUser.business.categorySlugs : ['footwear']
  );

  const [productType, setProductType] = useState<'shoe' | 'bag' | 'shoe_care'>(
    businessSlugs.includes('footwear') ? 'shoe' : 'bag'
  );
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
  const [colors, setColors] = useState<string[]>(['Black']);
  const [customColor, setCustomColor] = useState('');
  const [sizeSystem, setSizeSystem] = useState('EU');
  const [selectedSizes, setSelectedSizes] = useState<string[]>(['40', '41', '42', '43', '44']);
  const [customSize, setCustomSize] = useState('');
  const [bagSizeMode, setBagSizeMode] = useState<'one_size' | 'custom'>('one_size');
  const [openingQty, setOpeningQty] = useState<Record<string, string>>({});
  const [singleQty, setSingleQty] = useState('0');
  const [singleBarcode, setSingleBarcode] = useState('');
  const [generatePendingLabels, setGeneratePendingLabels] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const [ovRes, catRes, szRes] = await Promise.all([
        stockApi.getOverview(),
        stockApi.listCategories({ includeArchived: 'false' }),
        stockApi.listSizeSets(),
      ]);
      if (!active) return;
      if (ovRes.ok && ovRes.data?.business?.categorySlugs?.length) {
        const slugs: string[] = ovRes.data.business.categorySlugs;
        setBusinessSlugs(slugs);
        if (!slugs.includes('footwear') && slugs.includes('bags')) {
          setProductType('bag');
        }
      }
      if (catRes.ok && Array.isArray(catRes.data?.categories)) setCategories(catRes.data.categories);
      if (szRes.ok && Array.isArray(szRes.data?.sizeSets)) setSizeSets(szRes.data.sizeSets);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const hasFootwear = businessSlugs.includes('footwear');
  const hasBags = businessSlugs.includes('bags');

  const rootCategories = useMemo(() => categories.filter((c) => !c.parentId), [categories]);
  const subCategories = useMemo(
    () => categories.filter((c) => c.parentId && c.parentId === categoryId),
    [categories, categoryId]
  );

  const matchingSizeSets = useMemo(
    () =>
      sizeSets.filter((s) =>
        productType === 'bag' ? s.productType === 'bag' : s.productType === 'shoe'
      ),
    [sizeSets, productType]
  );

  const activeSizes = useMemo(() => {
    if (productType === 'shoe_care') return [];
    if (productType === 'bag') return bagSizeMode === 'one_size' ? ['One Size'] : selectedSizes;
    return selectedSizes;
  }, [productType, bagSizeMode, selectedSizes]);

  const toggleColor = (col: string) => {
    setColors((prev) =>
      prev.includes(col) ? (prev.length > 1 ? prev.filter((c) => c !== col) : prev) : [...prev, col]
    );
  };

  const addCustomColor = () => {
    const clean = customColor.trim();
    if (!clean) return;
    if (!colors.includes(clean)) setColors((prev) => [...prev, clean]);
    setCustomColor('');
  };

  const addCustomSize = () => {
    const clean = customSize.trim();
    if (!clean) return;
    if (!selectedSizes.includes(clean)) setSelectedSizes((prev) => [...prev, clean]);
    setCustomSize('');
  };

  const applySizeSet = (setItem: SizeSetItem) => {
    setSizeSystem(setItem.sizeSystem || 'EU');
    setSelectedSizes(setItem.sizes || []);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!name.trim()) {
      setError('Please enter a product name.');
      return;
    }
    const sellNum = Number(sellingPrice);
    if (!Number.isFinite(sellNum) || sellNum < 0 || sellingPrice.trim() === '') {
      setError('Please enter a valid selling price.');
      return;
    }

    const variants: any[] = [];
    if (productType === 'shoe_care') {
      variants.push({
        colourName: 'Standard',
        sizeName: '',
        openingStock: Math.max(0, Number(singleQty) || 0),
        barcode: singleBarcode.trim() || undefined,
      });
    } else {
      for (const col of colors) {
        for (const sz of activeSizes) {
          const key = `${col}|${sz}`;
          variants.push({
            colourName: col,
            sizeName: sz,
            openingStock: Math.max(0, Number(openingQty[key] || 0)),
          });
        }
      }
    }

    setSaving(true);
    const res = await stockApi.createProduct({
      productType,
      name: name.trim(),
      sku: sku.trim() || undefined,
      brand: brand.trim() || undefined,
      department: productType === 'shoe' ? department : productType === 'bag' ? 'bags' : 'accessories',
      categoryId: categoryId || null,
      subcategoryId: subcategoryId || null,
      costPrice: costPrice.trim() ? Number(costPrice) : 0,
      sellingPrice: sellNum,
      salePrice: salePrice.trim() ? Number(salePrice) : null,
      description: description.trim() || undefined,
      sizeSystem: productType === 'shoe' ? sizeSystem : productType === 'bag' ? 'BAG' : null,
      sizes: productType === 'shoe_care' ? [] : activeSizes,
      colors: productType === 'shoe_care' ? [] : colors,
      variants,
      generatePendingLabels,
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.error?.message || 'Could not save product.');
      return;
    }

    setSuccessMsg(`Saved ${res.data?.name || name} to database.`);
    if (onNavigate) {
      setTimeout(() => onNavigate('inv'), 700);
    }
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
      <div style={{ maxWidth: '880px', marginInline: 'auto', display: 'grid', gap: '16px' }}>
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
            <h1 style={{ margin: 0, fontSize: '26px', fontWeight: 700 }}>Add new article</h1>
            <span style={{ fontSize: '13px', color: '#5B6585' }}>
              Saved directly to your live inventory catalogue
            </span>
          </div>
        </div>

        {loading ? (
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: '16px',
              border: '1px solid #E9E1D5',
              padding: '24px',
              color: '#5B6585',
            }}
          >
            Loading categories and size runs…
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            style={{
              background: '#FFFFFF',
              borderRadius: '18px',
              border: '1px solid #E9E1D5',
              padding: '20px',
              display: 'grid',
              gap: '16px',
            }}
          >
            {error && (
              <div
                role="alert"
                style={{
                  background: '#FDF0EF',
                  border: '1px solid #F3C2BE',
                  color: '#B42318',
                  borderRadius: '10px',
                  padding: '10px 12px',
                  fontWeight: 600,
                  fontSize: '13px',
                }}
              >
                {error}
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                style={{
                  background: '#E8F6EE',
                  border: '1px solid #B7E2C9',
                  color: '#14532D',
                  borderRadius: '10px',
                  padding: '10px 12px',
                  fontWeight: 600,
                  fontSize: '13px',
                }}
              >
                {successMsg}
              </div>
            )}

            {/* Product Type Selector driven by business categories */}
            <div>
              <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>
                Product type
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {hasFootwear && (
                  <button
                    type="button"
                    onClick={() => setProductType('shoe')}
                    style={{
                      minHeight: '42px',
                      padding: '8px 16px',
                      borderRadius: '10px',
                      border: productType === 'shoe' ? '2px solid #162660' : '1px solid #D9CFC0',
                      background: productType === 'shoe' ? '#EEF5FE' : '#FFFFFF',
                      color: '#162660',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Footwear (Shoes)
                  </button>
                )}
                {hasBags && (
                  <button
                    type="button"
                    onClick={() => {
                      setProductType('bag');
                      setBagSizeMode('one_size');
                    }}
                    style={{
                      minHeight: '42px',
                      padding: '8px 16px',
                      borderRadius: '10px',
                      border: productType === 'bag' ? '2px solid #162660' : '1px solid #D9CFC0',
                      background: productType === 'bag' ? '#EEF5FE' : '#FFFFFF',
                      color: '#162660',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Bags
                  </button>
                )}
                {hasFootwear && (
                  <button
                    type="button"
                    onClick={() => setProductType('shoe_care')}
                    style={{
                      minHeight: '42px',
                      padding: '8px 16px',
                      borderRadius: '10px',
                      border: productType === 'shoe_care' ? '2px solid #162660' : '1px solid #D9CFC0',
                      background: productType === 'shoe_care' ? '#EEF5FE' : '#FFFFFF',
                      color: '#162660',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Shoe care / Accessories
                  </button>
                )}
              </div>
            </div>

            {/* Core Info */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '12px',
              }}
            >
              <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                Article name *
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={
                    productType === 'bag'
                      ? 'e.g. Structured Leather Tote'
                      : productType === 'shoe_care'
                        ? 'e.g. Suede Protector Spray'
                        : 'e.g. Classic Suede Loafer'
                  }
                  style={{
                    minHeight: '44px',
                    padding: '8px 12px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    color: '#162660',
                  }}
                />
              </label>

              <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                Article code / SKU (optional)
                <input
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="Auto-generated if blank"
                  style={{
                    minHeight: '44px',
                    padding: '8px 12px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    color: '#162660',
                  }}
                />
              </label>

              <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                Brand
                <input
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="Optional brand"
                  style={{
                    minHeight: '44px',
                    padding: '8px 12px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    color: '#162660',
                  }}
                />
              </label>

              {productType === 'shoe' && (
                <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                  Department
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    style={{
                      minHeight: '44px',
                      padding: '8px 12px',
                      borderRadius: '10px',
                      border: '1px solid #D9CFC0',
                      background: '#FFFFFF',
                      color: '#162660',
                    }}
                  >
                    <option value="men">Men</option>
                    <option value="women">Ladies</option>
                    <option value="kids">Kids</option>
                  </select>
                </label>
              )}

              <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                Category
                <select
                  value={categoryId}
                  onChange={(e) => {
                    setCategoryId(e.target.value);
                    setSubcategoryId('');
                  }}
                  style={{
                    minHeight: '44px',
                    padding: '8px 12px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    background: '#FFFFFF',
                    color: '#162660',
                  }}
                >
                  <option value="">Uncategorized</option>
                  {rootCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              {subCategories.length > 0 && (
                <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                  Subcategory
                  <select
                    value={subcategoryId}
                    onChange={(e) => setSubcategoryId(e.target.value)}
                    style={{
                      minHeight: '44px',
                      padding: '8px 12px',
                      borderRadius: '10px',
                      border: '1px solid #D9CFC0',
                      background: '#FFFFFF',
                      color: '#162660',
                    }}
                  >
                    <option value="">None</option>
                    {subCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {/* Pricing */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '12px',
              }}
            >
              <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                Selling price *
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="0"
                  style={{
                    minHeight: '44px',
                    padding: '8px 12px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    color: '#162660',
                  }}
                />
              </label>

              <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                Cost price
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  placeholder="0"
                  style={{
                    minHeight: '44px',
                    padding: '8px 12px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    color: '#162660',
                  }}
                />
              </label>

              <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                Offer / sale price (optional)
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={salePrice}
                  onChange={(e) => setSalePrice(e.target.value)}
                  placeholder="Optional"
                  style={{
                    minHeight: '44px',
                    padding: '8px 12px',
                    borderRadius: '10px',
                    border: '1px solid #D9CFC0',
                    color: '#162660',
                  }}
                />
              </label>
            </div>

            {/* Shoe Care Simple Inventory (Never applies shoe sizes!) */}
            {productType === 'shoe_care' ? (
              <div
                style={{
                  background: '#F8F2E9',
                  borderRadius: '12px',
                  padding: '14px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '12px',
                }}
              >
                <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                  Opening quantity (pieces)
                  <input
                    type="number"
                    min="0"
                    value={singleQty}
                    onChange={(e) => setSingleQty(e.target.value)}
                    style={{
                      minHeight: '42px',
                      padding: '8px 12px',
                      borderRadius: '10px',
                      border: '1px solid #D9CFC0',
                      background: '#FFFFFF',
                    }}
                  />
                </label>
                <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
                  Barcode (optional)
                  <input
                    value={singleBarcode}
                    onChange={(e) => setSingleBarcode(e.target.value)}
                    placeholder="Auto-generated if left blank"
                    style={{
                      minHeight: '42px',
                      padding: '8px 12px',
                      borderRadius: '10px',
                      border: '1px solid #D9CFC0',
                      background: '#FFFFFF',
                    }}
                  />
                </label>
              </div>
            ) : (
              <>
                {/* Colours */}
                <div style={{ display: 'grid', gap: '8px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700 }}>Colours</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {Array.from(new Set([...COLOR_PRESETS, ...colors])).map((col) => {
                      const on = colors.includes(col);
                      return (
                        <button
                          key={col}
                          type="button"
                          onClick={() => toggleColor(col)}
                          style={{
                            minHeight: '36px',
                            padding: '6px 12px',
                            borderRadius: '999px',
                            border: on ? '1.5px solid #162660' : '1px solid #D9CFC0',
                            background: on ? '#162660' : '#FFFFFF',
                            color: on ? '#FFFFFF' : '#162660',
                            fontWeight: 600,
                            fontSize: '13px',
                            cursor: 'pointer',
                          }}
                        >
                          {col}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', gap: '8px', maxWidth: '340px' }}>
                    <input
                      value={customColor}
                      onChange={(e) => setCustomColor(e.target.value)}
                      placeholder="Add custom colour"
                      style={{
                        flex: 1,
                        minHeight: '40px',
                        padding: '6px 10px',
                        borderRadius: '10px',
                        border: '1px solid #D9CFC0',
                      }}
                    />
                    <button
                      type="button"
                      onClick={addCustomColor}
                      style={{
                        minHeight: '40px',
                        padding: '0 14px',
                        borderRadius: '10px',
                        border: '1px solid #D9CFC0',
                        background: '#F8F2E9',
                        color: '#162660',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>

                {/* Sizes */}
                <div style={{ display: 'grid', gap: '8px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700 }}>
                    {productType === 'bag' ? 'Bag size option' : 'Size run'}
                  </div>

                  {productType === 'bag' && (
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => setBagSizeMode('one_size')}
                        style={{
                          minHeight: '38px',
                          padding: '6px 14px',
                          borderRadius: '10px',
                          border: bagSizeMode === 'one_size' ? '2px solid #162660' : '1px solid #D9CFC0',
                          background: bagSizeMode === 'one_size' ? '#EEF5FE' : '#FFFFFF',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        One size
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBagSizeMode('custom');
                          setSelectedSizes(['Small', 'Medium', 'Large']);
                        }}
                        style={{
                          minHeight: '38px',
                          padding: '6px 14px',
                          borderRadius: '10px',
                          border: bagSizeMode === 'custom' ? '2px solid #162660' : '1px solid #D9CFC0',
                          background: bagSizeMode === 'custom' ? '#EEF5FE' : '#FFFFFF',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Small / Medium / Large
                      </button>
                    </div>
                  )}

                  {(productType === 'shoe' || bagSizeMode === 'custom') && (
                    <>
                      {matchingSizeSets.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {matchingSizeSets.map((ss) => (
                            <button
                              key={ss.id}
                              type="button"
                              onClick={() => applySizeSet(ss)}
                              style={{
                                minHeight: '34px',
                                padding: '4px 10px',
                                borderRadius: '8px',
                                border: '1px solid #D9CFC0',
                                background: '#F8F2E9',
                                color: '#162660',
                                fontSize: '12px',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              {ss.name}
                            </button>
                          ))}
                        </div>
                      )}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {selectedSizes.map((sz) => (
                          <span
                            key={sz}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '5px 10px',
                              borderRadius: '8px',
                              background: '#EEF5FE',
                              border: '1px solid #2E46A0',
                              fontWeight: 700,
                              fontSize: '13px',
                            }}
                          >
                            {sz}
                            {selectedSizes.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedSizes((prev) => prev.filter((x) => x !== sz))
                                }
                                style={{
                                  border: 0,
                                  background: 'transparent',
                                  color: '#B42318',
                                  cursor: 'pointer',
                                  padding: 0,
                                }}
                                aria-label={`Remove size ${sz}`}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>

                      <div style={{ display: 'flex', gap: '8px', maxWidth: '340px' }}>
                        <input
                          value={customSize}
                          onChange={(e) => setCustomSize(e.target.value)}
                          placeholder="Add size (e.g. 46 or XL)"
                          style={{
                            flex: 1,
                            minHeight: '38px',
                            padding: '6px 10px',
                            borderRadius: '10px',
                            border: '1px solid #D9CFC0',
                          }}
                        />
                        <button
                          type="button"
                          onClick={addCustomSize}
                          style={{
                            minHeight: '38px',
                            padding: '0 14px',
                            borderRadius: '10px',
                            border: '1px solid #D9CFC0',
                            background: '#F8F2E9',
                            color: '#162660',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Add
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* Opening Quantities Grid */}
                <div style={{ display: 'grid', gap: '8px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700 }}>
                    Opening stock by colour & size
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                      <thead>
                        <tr>
                          <th style={{ textAlign: 'left', padding: '6px' }}>Colour</th>
                          {activeSizes.map((sz) => (
                            <th key={sz} style={{ textAlign: 'center', padding: '6px' }}>
                              {sz}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {colors.map((col) => (
                          <tr key={col}>
                            <td style={{ padding: '6px', fontWeight: 700 }}>{col}</td>
                            {activeSizes.map((sz) => {
                              const k = `${col}|${sz}`;
                              return (
                                <td key={sz} style={{ padding: '4px', textAlign: 'center' }}>
                                  <input
                                    type="number"
                                    min="0"
                                    value={openingQty[k] ?? ''}
                                    onChange={(e) =>
                                      setOpeningQty((prev) => ({ ...prev, [k]: e.target.value }))
                                    }
                                    placeholder="0"
                                    style={{
                                      width: '56px',
                                      minHeight: '36px',
                                      textAlign: 'center',
                                      borderRadius: '8px',
                                      border: '1px solid #D9CFC0',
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
              </>
            )}

            <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
              Notes / description
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional material, sole, or supplier notes"
                style={{
                  padding: '8px 12px',
                  borderRadius: '10px',
                  border: '1px solid #D9CFC0',
                  color: '#162660',
                }}
              />
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              <input
                type="checkbox"
                checked={generatePendingLabels}
                onChange={(e) => setGeneratePendingLabels(e.target.checked)}
              />
              Queue pending barcode labels for opening stock
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('inv')}
                  style={{
                    minHeight: '44px',
                    padding: '0 18px',
                    borderRadius: '12px',
                    border: '1px solid #D9CFC0',
                    background: '#FFFFFF',
                    color: '#162660',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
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
                  cursor: saving ? 'wait' : 'pointer',
                }}
              >
                <Check size={17} />
                {saving ? 'Saving…' : 'Save product'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
