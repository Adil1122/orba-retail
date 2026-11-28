'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Plus, Archive, FolderTree, Pencil, Check, X } from 'lucide-react';
import { stockApi } from '@/lib/stockApi';
import type { StockCategoryItem } from './stockModals/AddProductModal';

interface CategoriesProps {
  w?: number;
  h?: number;
  authUser?: any;
  onNavigate?: (page: string, opts?: any) => void;
}

export default function Categories({ authUser, onNavigate }: CategoriesProps) {
  const [categories, setCategories] = useState<StockCategoryItem[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Create form
  const [newName, setNewName] = useState('');
  const [newParentId, setNewParentId] = useState('');
  const [newType, setNewType] = useState('footwear');

  // Inline rename
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  // Bulk assign
  const [assignCatId, setAssignCatId] = useState('');
  const [selectedProdIds, setSelectedProdIds] = useState<string[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [catRes, prodRes] = await Promise.all([
      stockApi.listCategories({ includeArchived: 'false' }),
      stockApi.listProducts({ status: 'active', limit: 100, page: 1 }),
    ]);
    setLoading(false);
    if (!catRes.ok) {
      setError(catRes.error?.message || 'Could not load categories.');
      return;
    }
    setError(null);
    setCategories(catRes.data?.categories || []);
    if (prodRes.ok) setProducts(prodRes.data?.products || []);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const rootCats = useMemo(() => categories.filter((c) => !c.parentId), [categories]);
  const childrenByParent = useMemo(() => {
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    setError(null);
    const res = await stockApi.createCategory({
      name: newName.trim(),
      parentId: newParentId || null,
      categoryType: newType,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not create category.');
      return;
    }
    setNewName('');
    setNewParentId('');
    showToast(`Created category "${res.data?.name || newName}"`);
    await loadData();
  };

  const handleRename = async (id: string) => {
    if (!editName.trim()) return;
    setSaving(true);
    const res = await stockApi.updateCategory(id, { name: editName.trim() });
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not update category.');
      return;
    }
    setEditingId(null);
    showToast('Category renamed');
    await loadData();
  };

  const handleArchive = async (cat: StockCategoryItem) => {
    setSaving(true);
    const res = await stockApi.archiveCategory(cat.id);
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not archive category.');
      return;
    }
    showToast(`Archived "${cat.name}"`);
    await loadData();
  };

  const handleBulkAssign = async () => {
    if (!assignCatId || selectedProdIds.length === 0) return;
    setSaving(true);
    const res = await stockApi.assignCategoryProducts({
      categoryId: assignCatId,
      productIds: selectedProdIds,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not assign products.');
      return;
    }
    setSelectedProdIds([]);
    showToast(`Assigned ${selectedProdIds.length} product(s)`);
    await loadData();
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
      <div style={{ maxWidth: '960px', marginInline: 'auto', display: 'grid', gap: '16px' }}>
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
            <h1 style={{ margin: 0, fontSize: '26px', fontWeight: 700 }}>Categories</h1>
            <span style={{ fontSize: '13px', color: '#5B6585' }}>
              {authUser?.business?.name || 'Your shop'} · {categories.length} active categories
            </span>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              background: '#FDF0EF',
              border: '1px solid #F3C2BE',
              color: '#B42318',
              borderRadius: '12px',
              padding: '10px 14px',
              fontSize: '13px',
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        )}

        {/* Create Category Form */}
        <form
          onSubmit={handleCreate}
          style={{
            background: '#FFFFFF',
            border: '1px solid #E9E1D5',
            borderRadius: '16px',
            padding: '16px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '10px',
            alignItems: 'end',
          }}
        >
          <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
            New category name
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Loafers, Sneakers, Totes"
              style={{
                minHeight: '42px',
                padding: '8px 12px',
                borderRadius: '10px',
                border: '1px solid #D9CFC0',
              }}
            />
          </label>

          <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
            Parent category (optional)
            <select
              value={newParentId}
              onChange={(e) => setNewParentId(e.target.value)}
              style={{
                minHeight: '42px',
                padding: '8px 12px',
                borderRadius: '10px',
                border: '1px solid #D9CFC0',
                background: '#FFFFFF',
              }}
            >
              <option value="">Top-level category</option>
              {rootCats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 600 }}>
            Type
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
              style={{
                minHeight: '42px',
                padding: '8px 12px',
                borderRadius: '10px',
                border: '1px solid #D9CFC0',
                background: '#FFFFFF',
              }}
            >
              <option value="footwear">Footwear</option>
              <option value="bags">Bags</option>
              <option value="shoe_care">Shoe care</option>
              <option value="general">General</option>
            </select>
          </label>

          <button
            type="submit"
            disabled={saving}
            style={{
              minHeight: '42px',
              padding: '0 16px',
              borderRadius: '10px',
              border: 0,
              background: '#162660',
              color: '#FFFFFF',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              cursor: 'pointer',
            }}
          >
            <Plus size={16} /> Create category
          </button>
        </form>

        {/* Hierarchical Tree */}
        <div
          style={{
            background: '#FFFFFF',
            border: '1px solid #E9E1D5',
            borderRadius: '16px',
            padding: '16px',
            display: 'grid',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
            <FolderTree size={18} /> Category hierarchy
          </div>

          {loading ? (
            <div style={{ color: '#5B6585', fontSize: '14px' }}>Loading categories…</div>
          ) : rootCats.length === 0 ? (
            <div style={{ color: '#5B6585', fontSize: '14px' }}>
              No categories created yet. Add one above to organize your catalogue.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '8px' }}>
              {rootCats.map((cat) => {
                const kids = childrenByParent.get(cat.id) || [];
                return (
                  <div
                    key={cat.id}
                    style={{
                      border: '1px solid #E9E1D5',
                      borderRadius: '12px',
                      padding: '12px',
                      display: 'grid',
                      gap: '8px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      {editingId === cat.id ? (
                        <div style={{ display: 'flex', gap: '6px', flex: 1 }}>
                          <input
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            style={{
                              flex: 1,
                              minHeight: '36px',
                              padding: '4px 10px',
                              borderRadius: '8px',
                              border: '1px solid #2E46A0',
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => handleRename(cat.id)}
                            style={{
                              minHeight: '36px',
                              padding: '0 10px',
                              borderRadius: '8px',
                              border: 0,
                              background: '#162660',
                              color: '#FFFFFF',
                              cursor: 'pointer',
                            }}
                          >
                            <Check size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            style={{
                              minHeight: '36px',
                              padding: '0 10px',
                              borderRadius: '8px',
                              border: '1px solid #D9CFC0',
                              background: '#FFFFFF',
                              cursor: 'pointer',
                            }}
                          >
                            <X size={15} />
                          </button>
                        </div>
                      ) : (
                        <div>
                          <b style={{ fontSize: '15px' }}>{cat.name}</b>
                          <span style={{ marginLeft: '8px', fontSize: '12px', color: '#5B6585' }}>
                            {cat.productCount || 0} article{cat.productCount === 1 ? '' : 's'} ·{' '}
                            {cat.categoryType}
                          </span>
                        </div>
                      )}

                      {editingId !== cat.id && (
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(cat.id);
                              setEditName(cat.name);
                            }}
                            style={{
                              minHeight: '34px',
                              padding: '4px 10px',
                              borderRadius: '8px',
                              border: '1px solid #D9CFC0',
                              background: '#FFFFFF',
                              color: '#162660',
                              fontWeight: 600,
                              fontSize: '12px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              cursor: 'pointer',
                            }}
                          >
                            <Pencil size={13} /> Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => handleArchive(cat)}
                            style={{
                              minHeight: '34px',
                              padding: '4px 10px',
                              borderRadius: '8px',
                              border: '1px solid #F3C2BE',
                              background: '#FDF0EF',
                              color: '#B42318',
                              fontWeight: 600,
                              fontSize: '12px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              cursor: 'pointer',
                            }}
                          >
                            <Archive size={13} /> Archive
                          </button>
                        </div>
                      )}
                    </div>

                    {kids.length > 0 && (
                      <div
                        style={{
                          paddingLeft: '16px',
                          borderLeft: '2px solid #E9E1D5',
                          display: 'grid',
                          gap: '6px',
                        }}
                      >
                        {kids.map((sub) => (
                          <div
                            key={sub.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              fontSize: '13px',
                            }}
                          >
                            <span>
                              <b>{sub.name}</b>{' '}
                              <span style={{ color: '#5B6585' }}>
                                ({sub.productCount || 0} articles)
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleArchive(sub)}
                              style={{
                                border: 0,
                                background: 'transparent',
                                color: '#B42318',
                                fontWeight: 600,
                                fontSize: '12px',
                                cursor: 'pointer',
                              }}
                            >
                              Archive
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bulk Assign Products */}
        {products.length > 0 && categories.length > 0 && (
          <div
            style={{
              background: '#FFFFFF',
              border: '1px solid #E9E1D5',
              borderRadius: '16px',
              padding: '16px',
              display: 'grid',
              gap: '10px',
            }}
          >
            <b>Bulk assign products to a category</b>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                value={assignCatId}
                onChange={(e) => setAssignCatId(e.target.value)}
                style={{
                  minHeight: '40px',
                  padding: '6px 12px',
                  borderRadius: '10px',
                  border: '1px solid #D9CFC0',
                  background: '#FFFFFF',
                }}
              >
                <option value="">Select target category…</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parentId ? '↳ ' : ''}
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!assignCatId || selectedProdIds.length === 0 || saving}
                onClick={handleBulkAssign}
                style={{
                  minHeight: '40px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: 0,
                  background: '#162660',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  opacity: !assignCatId || selectedProdIds.length === 0 ? 0.5 : 1,
                  cursor: 'pointer',
                }}
              >
                Assign {selectedProdIds.length} selected
              </button>
            </div>
            <div
              style={{
                maxHeight: '220px',
                overflow: 'auto',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                gap: '6px',
              }}
            >
              {products.map((p) => {
                const checked = selectedProdIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px',
                      borderRadius: '8px',
                      border: checked ? '1.5px solid #2E46A0' : '1px solid #E9E1D5',
                      background: checked ? '#EEF5FE' : '#FAF6F0',
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedProdIds((prev) =>
                          prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                        )
                      }
                    />
                    <span>
                      <b>{p.name}</b>
                      <div style={{ fontSize: '11px', color: '#5B6585' }}>{p.categoryPath}</div>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {toast && (
          <div
            role="status"
            style={{
              position: 'fixed',
              bottom: '20px',
              left: '50%',
              transform: 'translateX(-50%)',
              background: '#162660',
              color: '#FFFFFF',
              padding: '10px 18px',
              borderRadius: '12px',
              fontWeight: 600,
              zIndex: 1300,
            }}
          >
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
