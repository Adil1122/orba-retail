'use client';

import React, { useMemo, useState } from 'react';
import { Plus, Archive, FolderTree } from 'lucide-react';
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

interface CategoriesModalProps {
  open: boolean;
  categories: StockCategoryItem[];
  products: any[];
  canWrite: boolean;
  onClose: () => void;
  onChanged: (msg?: string) => void;
}

export function CategoriesModal({
  open,
  categories,
  products,
  canWrite,
  onClose,
  onChanged,
}: CategoriesModalProps) {
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [categoryType, setCategoryType] = useState('footwear');
  const [assignCatId, setAssignCatId] = useState('');
  const [selectedProdIds, setSelectedProdIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rootCats = useMemo(() => categories.filter((c) => !c.parentId), [categories]);
  const childrenMap = useMemo(() => {
    const map = new Map<string, StockCategoryItem[]>();
    for (const c of categories) {
      if (c.parentId) {
        const list = map.get(c.parentId) || [];
        list.push(c);
        map.set(c.parentId, list);
      }
    }
    return map;
  }, [categories]);

  const handleCreate = async () => {
    setError(null);
    if (name.trim().length < 2) {
      setError('Enter a category name (at least 2 characters).');
      return;
    }
    setSaving(true);
    const res = await stockApi.createCategory({
      name: name.trim(),
      parentId: parentId || null,
      categoryType,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not create category.');
      return;
    }
    setName('');
    setParentId('');
    onChanged(`Category "${res.data.category.name}" created`);
  };

  const handleArchive = async (catId: string, catName: string) => {
    setSaving(true);
    setError(null);
    const res = await stockApi.archiveCategory(catId);
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not archive category.');
      return;
    }
    onChanged(`Archived category "${catName}"`);
  };

  const handleBulkAssign = async () => {
    setError(null);
    if (!assignCatId) {
      setError('Choose a target category or subcategory.');
      return;
    }
    if (selectedProdIds.length === 0) {
      setError('Select at least one product to assign.');
      return;
    }
    const target = categories.find((c) => c.id === assignCatId);
    const payload = target?.parentId
      ? { productIds: selectedProdIds, categoryId: target.parentId, subcategoryId: target.id }
      : { productIds: selectedProdIds, categoryId: assignCatId, subcategoryId: null };

    setSaving(true);
    const res = await stockApi.assignCategoryProducts(payload);
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not assign products.');
      return;
    }
    setSelectedProdIds([]);
    onChanged(`Assigned ${res.data.updatedCount} article(s) to ${target?.name || 'category'}`);
  };

  return (
    <StockModalShell
      open={open}
      onClose={onClose}
      title="Categories & Subcategories"
      subtitle="Create hierarchical categories, inspect live article counts, and bulk-assign products."
      maxWidth={880}
      footer={
        <button type="button" style={secondaryBtnStyle} onClick={onClose}>
          Close
        </button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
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

        {canWrite ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.3fr 1.1fr 1fr auto',
              gap: '8px',
              alignItems: 'end',
              padding: '12px',
              borderRadius: '12px',
              background: '#FAF6F0',
              border: '1px solid #E9E1D5',
            }}
          >
            <div>
              <label style={modalLabelStyle}>Category / Subcategory Name *</label>
              <input
                style={modalInputStyle}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Loafers, Formal Shoes, Tote Bags"
              />
            </div>
            <div>
              <label style={modalLabelStyle}>Parent Category (optional)</label>
              <select style={modalInputStyle} value={parentId} onChange={(e) => setParentId(e.target.value)}>
                <option value="">Top-level category</option>
                {rootCats.map((c) => (
                  <option key={c.id} value={c.id}>
                    Under: {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={modalLabelStyle}>Product Group</label>
              <select style={modalInputStyle} value={categoryType} onChange={(e) => setCategoryType(e.target.value)}>
                <option value="footwear">Footwear</option>
                <option value="bags">Bags</option>
                <option value="shoe_care">Shoe Care</option>
              </select>
            </div>
            <button type="button" style={primaryBtnStyle} onClick={handleCreate} disabled={saving}>
              <Plus size={15} /> Create
            </button>
          </div>
        ) : null}

        {/* Hierarchical Tree */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {rootCats.length === 0 ? (
            <div style={{ padding: '20px', textAlign: 'center', color: '#5B6585' }}>No categories created yet.</div>
          ) : (
            rootCats.map((root) => {
              const kids = childrenMap.get(root.id) || [];
              return (
                <div
                  key={root.id}
                  style={{
                    borderRadius: '12px',
                    border: '1px solid #E9E1D5',
                    background: '#FFFFFF',
                    padding: '10px 14px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <FolderTree size={16} color="#162660" />
                      <b style={{ fontSize: '14.5px' }}>{root.name}</b>
                      <span style={{ fontSize: '12px', color: '#5B6585' }}>
                        ({root.productCount || 0} articles · {root.categoryType})
                      </span>
                    </div>
                    {canWrite ? (
                      <button
                        type="button"
                        style={{ ...dangerBtnStyle, height: '30px', padding: '0 10px', fontSize: '12px' }}
                        onClick={() => handleArchive(root.id, root.name)}
                        disabled={saving}
                      >
                        <Archive size={12} /> Archive
                      </button>
                    ) : null}
                  </div>
                  {kids.length > 0 ? (
                    <div style={{ marginTop: '8px', paddingLeft: '22px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {kids.map((sub) => (
                        <div
                          key={sub.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '6px 10px',
                            borderRadius: '8px',
                            background: '#FAF6F0',
                            fontSize: '13px',
                          }}
                        >
                          <span>
                            ↳ <b>{sub.name}</b> ({sub.productCount || 0} articles)
                          </span>
                          {canWrite ? (
                            <button
                              type="button"
                              style={{ border: 0, background: 'transparent', color: '#B42318', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                              onClick={() => handleArchive(sub.id, sub.name)}
                              disabled={saving}
                            >
                              Archive
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>

        {/* Bulk Assign Products */}
        {canWrite && products.length > 0 ? (
          <div
            style={{
              padding: '12px',
              borderRadius: '12px',
              background: '#FAF6F0',
              border: '1px solid #E9E1D5',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: '14px' }}>Assign Articles to Category / Subcategory</div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                style={{ ...modalInputStyle, maxWidth: '280px' }}
                value={assignCatId}
                onChange={(e) => setAssignCatId(e.target.value)}
              >
                <option value="">Choose target category…</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parentId ? `↳ ${c.name}` : c.name}
                  </option>
                ))}
              </select>
              <button type="button" style={primaryBtnStyle} onClick={handleBulkAssign} disabled={saving}>
                Assign ({selectedProdIds.length})
              </button>
            </div>
            <div style={{ maxHeight: '150px', overflowY: 'auto', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {products.map((p) => {
                const checked = selectedProdIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '5px 10px',
                      borderRadius: '8px',
                      border: checked ? '1.5px solid #162660' : '1px solid #D9CFC0',
                      background: checked ? '#EEF5FE' : '#FFFFFF',
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedProdIds((prev) =>
                          prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                        )
                      }
                      style={{ accentColor: '#162660' }}
                    />
                    <span>{p.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </StockModalShell>
  );
}
