'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { stockApi } from '@/lib/stockApi';
import {
  buildCategoryPaths,
  type StockCategoryItem,
  type StockProduct,
} from '../stockTypes';
import { SfDialogShell } from './SfDialogShell';

interface CategoriesModalProps {
  open: boolean;
  categories: StockCategoryItem[];
  products: StockProduct[];
  onClose: () => void;
  onChanged: (msg?: string) => void;
}

/**
 * Exact reproduction of sfCollections() (#sf-collections / M2) from
 * Orba_Retail_M14_Logic_Fixed.html, wired to stockApi category endpoints.
 */
export function CategoriesModal({
  open,
  categories,
  products,
  onClose,
  onChanged,
}: CategoriesModalProps) {
  const [newName, setNewName] = useState('');
  const [newParentId, setNewParentId] = useState('');
  const [renameDrafts, setRenameDrafts] = useState<Record<string, string>>({});
  const [moveDrafts, setMoveDrafts] = useState<Record<string, string>>({});

  // Single article assignment
  const [singleProductId, setSingleProductId] = useState('');
  const [singleCatId, setSingleCatId] = useState('');

  // Bulk assignment
  const [bulkSearch, setBulkSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkCatId, setBulkCatId] = useState('');

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const activeProducts = useMemo(() => products.filter((p) => !p.archivedAt), [products]);
  const catNodes = useMemo(() => buildCategoryPaths(categories), [categories]);

  useEffect(() => {
    if (open) {
      setMessage(null);
      setIsError(false);
      setNewName('');
      setNewParentId('');
      setBulkSearch('');
      setSelectedIds(new Set());
      setBulkCatId('');
      if (activeProducts.length > 0) {
        const first = activeProducts[0];
        setSingleProductId(first.id);
        setSingleCatId(first.subcategoryId || first.categoryId || '');
      }
      const rDrafts: Record<string, string> = {};
      const mDrafts: Record<string, string> = {};
      for (const c of categories) {
        rDrafts[c.id] = c.name;
        mDrafts[c.id] = c.parentId || '';
      }
      setRenameDrafts(rDrafts);
      setMoveDrafts(mDrafts);
    }
  }, [open, categories, activeProducts]);

  const showStatus = (msg: string, err = false) => {
    setMessage(msg);
    setIsError(err);
  };

  const countArticlesUnder = (catId: string): number => {
    const descendants = new Set<string>([catId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const c of categories) {
        if (c.parentId && descendants.has(c.parentId) && !descendants.has(c.id)) {
          descendants.add(c.id);
          changed = true;
        }
      }
    }
    return products.filter(
      (p) =>
        (p.categoryId && descendants.has(p.categoryId)) ||
        (p.subcategoryId && descendants.has(p.subcategoryId))
    ).length;
  };

  const isDescendant = (candidateId: string, ancestorId: string): boolean => {
    if (candidateId === ancestorId) return true;
    let cur = categories.find((c) => c.id === candidateId);
    let guard = 0;
    while (cur && cur.parentId && guard < 10) {
      if (cur.parentId === ancestorId) return true;
      cur = categories.find((c) => c.id === cur!.parentId);
      guard++;
    }
    return false;
  };

  const handleCreateCategory = async () => {
    const clean = newName.trim();
    if (clean.length < 2) {
      showStatus('Enter a category name (at least 2 characters).', true);
      return;
    }
    setSaving(true);
    const res = await stockApi.createCategory({
      name: clean,
      parentId: newParentId || null,
      categoryType: 'footwear',
      department: 'men',
    });
    setSaving(false);
    if (!res.ok) {
      showStatus(res.error?.message || 'Could not create category.', true);
      return;
    }
    setNewName('');
    setNewParentId('');
    showStatus(`Category created: ${clean}`);
    onChanged();
  };

  const handleRename = async (cat: StockCategoryItem) => {
    const nextName = (renameDrafts[cat.id] || '').trim();
    if (nextName.length < 2) {
      showStatus('Category name must be at least 2 characters.', true);
      return;
    }
    setSaving(true);
    const res = await stockApi.updateCategory(cat.id, { name: nextName });
    setSaving(false);
    if (!res.ok) {
      showStatus(res.error?.message || 'Could not rename category.', true);
      return;
    }
    showStatus('Category renamed');
    onChanged();
  };

  const handleMove = async (cat: StockCategoryItem) => {
    const targetParent = moveDrafts[cat.id] || null;
    if (targetParent && isDescendant(targetParent, cat.id)) {
      showStatus('Cannot move a category under itself or its child.', true);
      return;
    }
    setSaving(true);
    const res = await stockApi.updateCategory(cat.id, { parentId: targetParent });
    setSaving(false);
    if (!res.ok) {
      showStatus(res.error?.message || 'Could not move category.', true);
      return;
    }
    showStatus('Category moved');
    onChanged();
  };

  const handleDelete = async (cat: StockCategoryItem) => {
    setSaving(true);
    const res = await stockApi.archiveCategory(cat.id);
    setSaving(false);
    if (!res.ok) {
      showStatus(res.error?.message || 'Could not delete category.', true);
      return;
    }
    showStatus('Category deleted');
    onChanged();
  };

  const handleAssignSingle = async () => {
    if (!singleProductId) return;
    setSaving(true);
    let res;
    if (!singleCatId) {
      res = await stockApi.updateProduct(singleProductId, {
        categoryId: null,
        subcategoryId: null,
      });
    } else {
      const target = categories.find((c) => c.id === singleCatId);
      res = await stockApi.assignCategoryProducts({
        productIds: [singleProductId],
        categoryId: target?.parentId ? target.parentId : singleCatId,
        subcategoryId: target?.parentId ? target.id : null,
      });
    }
    setSaving(false);
    if (!res.ok) {
      showStatus(res.error?.message || 'Could not save category assignment.', true);
      return;
    }
    showStatus('Category assignment saved');
    onChanged();
  };

  const visibleBulkProducts = useMemo(() => {
    const q = bulkSearch.trim().toLowerCase();
    if (!q) return activeProducts;
    return activeProducts.filter((p) =>
      `${p.name} ${p.sku} ${p.categoryPath}`.toLowerCase().includes(q)
    );
  }, [activeProducts, bulkSearch]);

  const handleAssignBulk = async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) {
      showStatus('Select articles first.', true);
      return;
    }
    setSaving(true);
    if (!bulkCatId) {
      for (const pid of ids) {
        await stockApi.updateProduct(pid, { categoryId: null, subcategoryId: null });
      }
      setSaving(false);
      setSelectedIds(new Set());
      showStatus(`${ids.length} category assignments cleared`);
      onChanged();
      return;
    }
    const target = categories.find((c) => c.id === bulkCatId);
    const res = await stockApi.assignCategoryProducts({
      productIds: ids,
      categoryId: target?.parentId ? target.parentId : bulkCatId,
      subcategoryId: target?.parentId ? target.id : null,
    });
    setSaving(false);
    if (!res.ok) {
      showStatus(res.error?.message || 'Could not assign selected articles.', true);
      return;
    }
    setSelectedIds(new Set());
    showStatus(`${ids.length} category assignments saved`);
    onChanged();
  };

  return (
    <SfDialogShell
      open={open}
      id="sf-collections"
      title="Manage categories"
      message={message}
      isError={isError}
      onClose={onClose}
    >
      <p className="sf-help">
        Men, Ladies, Kids, Bags and Shoe care stay as product types. Custom categories can contain
        subcategories. Changes never alter stock or barcodes.
      </p>

      <section className="m2-panel">
        <b>Add category</b>
        <label>
          Category name
          <input
            id="sf-new-category"
            maxLength={40}
            placeholder="e.g. Imported"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleCreateCategory();
              }
            }}
          />
        </label>
        <label>
          Parent category
          <select
            id="m2-parent"
            value={newParentId}
            onChange={(e) => setNewParentId(e.target.value)}
          >
            <option value="">Top-level category</option>
            {catNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.fullPath}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="sf-primary"
          id="sf-add-category"
          disabled={saving}
          onClick={handleCreateCategory}
        >
          Create category
        </button>
      </section>

      <div id="sf-category-list">
        {catNodes.length === 0 ? (
          <p className="sf-help">No custom categories yet.</p>
        ) : (
          catNodes.map((n) => (
            <section key={n.id} className="m2-category">
              <div className="m2-cat-head">
                <b>{n.fullPath}</b>
                <small>{countArticlesUnder(n.id)} articles including children</small>
              </div>
              <details>
                <summary>Manage category</summary>
                <label>
                  Name
                  <input
                    value={renameDrafts[n.id] ?? n.name}
                    onChange={(e) =>
                      setRenameDrafts((prev) => ({ ...prev, [n.id]: e.target.value }))
                    }
                  />
                </label>
                <button type="button" disabled={saving} onClick={() => handleRename(n)}>
                  Rename
                </button>
                <label>
                  Move under
                  <select
                    value={moveDrafts[n.id] ?? (n.parentId || '')}
                    onChange={(e) =>
                      setMoveDrafts((prev) => ({ ...prev, [n.id]: e.target.value }))
                    }
                  >
                    <option value="">Top-level category</option>
                    {catNodes
                      .filter((t) => !isDescendant(t.id, n.id))
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.fullPath}
                        </option>
                      ))}
                  </select>
                </label>
                <div className="m2-bulk-controls">
                  <button type="button" disabled={saving} onClick={() => handleMove(n)}>
                    Move
                  </button>
                  <button type="button" disabled={saving} onClick={() => handleDelete(n)}>
                    Delete empty category
                  </button>
                </div>
              </details>
            </section>
          ))
        )}
      </div>

      <section className="m2-panel">
        <b>Assign one article</b>
        <label>
          Article
          <select
            id="sf-assign-article"
            value={singleProductId}
            onChange={(e) => {
              const pid = e.target.value;
              setSingleProductId(pid);
              const found = activeProducts.find((p) => p.id === pid);
              setSingleCatId(found?.subcategoryId || found?.categoryId || '');
            }}
          >
            {activeProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.sku}
              </option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select
            id="sf-assign-category"
            value={singleCatId}
            onChange={(e) => setSingleCatId(e.target.value)}
          >
            <option value="">No custom category</option>
            {catNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.fullPath}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          id="sf-assign-save"
          disabled={saving || !singleProductId}
          onClick={handleAssignSingle}
        >
          Save category assignment
        </button>
      </section>

      <section className="m2-panel">
        <b>Assign multiple articles</b>
        <label>
          Find articles
          <input
            id="m2-bulk-search"
            placeholder="Name or article number"
            value={bulkSearch}
            onChange={(e) => setBulkSearch(e.target.value)}
          />
        </label>
        <div className="m2-bulk-controls">
          <button
            type="button"
            id="m2-select-visible"
            onClick={() => {
              const next = new Set(selectedIds);
              visibleBulkProducts.forEach((p) => next.add(p.id));
              setSelectedIds(next);
            }}
          >
            Select visible
          </button>
          <button
            type="button"
            id="m2-clear"
            onClick={() => setSelectedIds(new Set())}
          >
            Clear selection
          </button>
        </div>
        <div id="m2-bulk-list">
          {visibleBulkProducts.length === 0 ? (
            <p className="sf-help">No matching active products.</p>
          ) : (
            visibleBulkProducts.map((p) => (
              <label key={p.id} className="m2-check">
                <input
                  type="checkbox"
                  checked={selectedIds.has(p.id)}
                  onChange={(e) => {
                    const next = new Set(selectedIds);
                    if (e.target.checked) next.add(p.id);
                    else next.delete(p.id);
                    setSelectedIds(next);
                  }}
                />
                <span>
                  <b>{p.name}</b>
                  <small>
                    {p.sku} ·{' '}
                    {p.categoryPath && p.categoryPath !== 'Uncategorized'
                      ? p.categoryPath
                      : 'No custom category'}
                  </small>
                </span>
              </label>
            ))
          )}
        </div>
        <p id="m2-selected" role="status">
          {selectedIds.size} selected
        </p>
        <label>
          Category
          <select
            id="m2-bulk-cat"
            value={bulkCatId}
            onChange={(e) => setBulkCatId(e.target.value)}
          >
            <option value="">No custom category</option>
            {catNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.fullPath}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="sf-primary"
          id="m2-bulk-save"
          disabled={saving || selectedIds.size === 0}
          onClick={handleAssignBulk}
        >
          Assign selected articles
        </button>
      </section>
    </SfDialogShell>
  );
}
