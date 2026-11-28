'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Lock,
  ChevronRight,
  Tag,
  RotateCcw,
  RefreshCw,
  FolderTree,
  Package,
} from 'lucide-react';
import { stockApi } from '@/lib/stockApi';
import {
  AddProductModal,
  type SizeSetItem,
  type StockCategoryItem,
} from './stockModals/AddProductModal';
import { ProductDetailModal } from './stockModals/ProductDetailModal';
import { ReceiveStockModal } from './stockModals/ReceiveStockModal';
import { PurchasesModal } from './stockModals/PurchasesModal';
import { LabelsModal } from './stockModals/LabelsModal';
import { StockOperationsModal } from './stockModals/StockOperationsModal';
import { CategoriesModal } from './stockModals/CategoriesModal';

interface InventoryProps {
  kit?: string;
  demo?: string;
  role?: string;
  w?: number;
  h?: number;
  preview?: boolean;
  authUser?: any;
  onNavigate?: (page: string, opts?: any) => void;
}

type ViewTab = 'catalogue' | 'matrix' | 'archived';

function formatMoney(amount: number, currency = 'PKR') {
  const num = Number(amount || 0);
  const prefix = currency === 'PKR' ? 'Rs ' : `${currency} `;
  return `${prefix}${num.toLocaleString('en-US')}`;
}

export default function Inventory({
  role = 'owner',
  w = 1048,
  h = 736,
  preview = false,
  authUser,
}: InventoryProps) {
  const W = Number(w) || 1048;
  const H = Number(h) || 736;
  const wide = W >= 920;
  const padX = wide ? 28 : 16;

  // Live backend state
  const [overview, setOverview] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [allActiveProducts, setAllActiveProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<StockCategoryItem[]>([]);
  const [sizeSets, setSizeSets] = useState<SizeSetItem[]>([]);
  const [activeBranchId, setActiveBranchId] = useState<string>('');
  const [pagination, setPagination] = useState({ page: 1, limit: 24, total: 0, totalPages: 1 });

  // Loading & feedback
  const [loading, setLoading] = useState<boolean>(true);
  const [listLoading, setListLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<any>(null);

  // View & Filters
  const [viewTab, setViewTab] = useState<ViewTab>('catalogue');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('all'); // all | women | men | kids | bags | shoe_care
  const [customCategoryId, setCustomCategoryId] = useState<string>('');
  const [healthFilter, setHealthFilter] = useState<string>('all'); // all | low | out | labels | reserved | quarantined | offer
  const [sortBy, setSortBy] = useState<string>('catalogue');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [filterOpen, setFilterOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState(1);

  // Modals (all centered via StockModalShell)
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalType, setAddModalType] = useState<'shoe' | 'bag' | 'shoe_care'>('shoe');
  const [detailProductId, setDetailProductId] = useState<string | null>(null);
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [receiveProductId, setReceiveProductId] = useState<string | null>(null);
  const [receivePO, setReceivePO] = useState<any | null>(null);
  const [purchasesModalOpen, setPurchasesModalOpen] = useState(false);
  const [labelsModalOpen, setLabelsModalOpen] = useState(false);
  const [labelsInitialTab, setLabelsInitialTab] = useState<'pending' | 'barcodes' | 'new_batch'>('pending');
  const [labelsProductId, setLabelsProductId] = useState<string | null>(null);
  const [opsModalOpen, setOpsModalOpen] = useState(false);
  const [opsInitialTab, setOpsInitialTab] = useState<
    'adjust' | 'quarantine' | 'reservations' | 'count' | 'transfer' | 'history'
  >('adjust');
  const [opsVariantId, setOpsVariantId] = useState<string | null>(null);
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 240);
    return () => clearTimeout(t);
  }, [query]);

  // Derived business categories & permissions
  const businessCategorySlugs = useMemo<string[]>(() => {
    const fromOverview = overview?.business?.categorySlugs;
    if (Array.isArray(fromOverview) && fromOverview.length > 0) return fromOverview;
    const fromAuth = authUser?.business?.categorySlugs;
    if (Array.isArray(fromAuth) && fromAuth.length > 0) return fromAuth;
    return ['footwear'];
  }, [overview, authUser]);

  const hasFootwear = businessCategorySlugs.includes('footwear');
  const hasBags = businessCategorySlugs.includes('bags');

  const canWrite = useMemo(() => {
    if (overview && typeof overview.canWrite === 'boolean') return overview.canWrite;
    const authRole = String(authUser?.role || role || 'owner').toLowerCase();
    return ['owner', 'manager', 'stock_keeper', 'admin'].includes(authRole);
  }, [overview, authUser, role]);

  const currency = overview?.business?.currency || authUser?.business?.currency || 'PKR';
  const branches: Array<{ id: string; name: string; isMain?: boolean }> = overview?.branches || [];

  // Load overview, categories, size sets, and an active products pool for modals
  const loadBootstrap = useCallback(
    async (branchOverride?: string) => {
      const targetBranch = branchOverride ?? activeBranchId;
      const [ovRes, catRes, szRes, poolRes] = await Promise.all([
        stockApi.getOverview(targetBranch || undefined),
        stockApi.listCategories({ includeArchived: 'false' }),
        stockApi.listSizeSets(),
        stockApi.listProducts({ status: 'active', limit: 100, page: 1 }, targetBranch || undefined),
      ]);

      if (!ovRes.ok) {
        setError(ovRes.error?.message || 'Could not load stock data. Please ensure you are signed in.');
        setLoading(false);
        return false;
      }

      setError(null);
      setOverview(ovRes.data);
      if (!targetBranch && ovRes.data?.branch?.id) {
        setActiveBranchId(ovRes.data.branch.id);
      }
      if (catRes.ok && Array.isArray(catRes.data?.categories)) {
        setCategories(catRes.data.categories);
      }
      if (szRes.ok && Array.isArray(szRes.data?.sizeSets)) {
        setSizeSets(szRes.data.sizeSets);
      }
      if (poolRes.ok && Array.isArray(poolRes.data?.products)) {
        setAllActiveProducts(poolRes.data.products);
      }
      setLoading(false);
      return true;
    },
    [activeBranchId]
  );

  // Load filtered product catalogue / matrix / archived list
  const loadProducts = useCallback(
    async (branchOverride?: string) => {
      setListLoading(true);
      const targetBranch = branchOverride ?? activeBranchId;
      const effectiveStatus = viewTab === 'archived' ? 'archived' : statusFilter;

      let productType = 'all';
      let department = 'all';
      if (deptFilter === 'bags') {
        productType = 'bag';
      } else if (deptFilter === 'shoe_care') {
        productType = 'shoe_care';
      } else if (['women', 'men', 'kids'].includes(deptFilter)) {
        productType = 'shoe';
        department = deptFilter;
      }

      const res = await stockApi.listProducts(
        {
          status: effectiveStatus,
          productType,
          department,
          categoryId: customCategoryId || undefined,
          health: healthFilter !== 'all' ? healthFilter : undefined,
          sort: sortBy,
          q: debouncedQuery || undefined,
          page: viewTab === 'matrix' ? 1 : page,
          limit: viewTab === 'matrix' ? 100 : 24,
        },
        targetBranch || undefined
      );

      setListLoading(false);
      if (!res.ok) {
        setError(res.error?.message || 'Could not load stock articles.');
        return;
      }

      setError(null);
      setProducts(res.data?.products || []);
      if (res.data?.pagination) {
        setPagination(res.data.pagination);
      }
    },
    [activeBranchId, viewTab, statusFilter, deptFilter, customCategoryId, healthFilter, sortBy, debouncedQuery, page]
  );

  // Initial load
  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Reload products whenever filters, tab, branch, or page change
  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const refreshAll = useCallback(
    async (msg?: string) => {
      await Promise.all([loadBootstrap(), loadProducts()]);
      if (msg) showToast(msg);
    },
    [loadBootstrap, loadProducts, showToast]
  );

  const handleBranchChange = async (newBranchId: string) => {
    setActiveBranchId(newBranchId);
    setPage(1);
    await Promise.all([loadBootstrap(newBranchId), loadProducts(newBranchId)]);
    const br = branches.find((b) => b.id === newBranchId);
    if (br) showToast(`Switched branch to ${br.name}`);
  };

  const resetFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setDeptFilter('all');
    setCustomCategoryId('');
    setHealthFilter('all');
    setSortBy('catalogue');
    setStatusFilter(viewTab === 'archived' ? 'archived' : 'active');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    debouncedQuery ||
      deptFilter !== 'all' ||
      customCategoryId ||
      healthFilter !== 'all' ||
      sortBy !== 'catalogue' ||
      (viewTab !== 'archived' && statusFilter !== 'active')
  );

  // Quick-add actions driven dynamically by business categories
  const quickAddActions = useMemo(() => {
    const actions: Array<{ icon: string; label: string; type: 'shoe' | 'bag' | 'shoe_care' }> = [];
    if (hasFootwear) {
      actions.push({ icon: '+', label: 'Add shoes', type: 'shoe' });
    }
    if (hasBags) {
      actions.push({ icon: '+', label: 'Add bag', type: 'bag' });
    }
    if (hasFootwear) {
      actions.push({ icon: '+', label: 'Add shoe care', type: 'shoe_care' });
    }
    if (actions.length === 0) {
      actions.push({ icon: '+', label: 'Add shoes', type: 'shoe' });
      actions.push({ icon: '+', label: 'Add bag', type: 'bag' });
    }
    return actions;
  }, [hasFootwear, hasBags]);

  const defaultAddType: 'shoe' | 'bag' | 'shoe_care' = hasFootwear ? 'shoe' : 'bag';

  // Category filter pills driven by business categories
  const categoryPills = useMemo(() => {
    const pills: Array<{ key: string; label: string }> = [{ key: 'all', label: 'All' }];
    if (hasFootwear) {
      pills.push({ key: 'women', label: 'Ladies' });
      pills.push({ key: 'men', label: 'Men' });
      pills.push({ key: 'kids', label: 'Kids' });
    }
    if (hasBags) {
      pills.push({ key: 'bags', label: 'Bags' });
    }
    if (hasFootwear) {
      pills.push({ key: 'shoe_care', label: 'Shoe care' });
    }
    return pills;
  }, [hasFootwear, hasBags]);

  // Overview stats cards (real DB numbers)
  const statCards = useMemo(() => {
    const st = overview?.stats || {};
    const cards: Array<{ label: string; value: number }> = [];
    if (hasFootwear) {
      cards.push({ label: 'Available shoe pairs', value: Number(st.availableShoePairs || 0) });
    }
    if (hasBags) {
      cards.push({ label: 'Available bag pieces', value: Number(st.availableBagPieces || 0) });
    }
    if (hasFootwear) {
      cards.push({ label: 'Shoe care pieces', value: Number(st.availableShoeCarePieces || 0) });
    }
    cards.push({ label: 'Pending labels', value: Number(st.pendingLabelsCount || 0) });
    return cards;
  }, [overview, hasFootwear, hasBags]);

  const healthPills = [
    { key: 'all', label: 'All stock' },
    { key: 'low', label: 'Low stock' },
    { key: 'out', label: 'Sold out' },
    { key: 'labels', label: 'Pending labels' },
    { key: 'reserved', label: 'Reserved' },
    { key: 'quarantined', label: 'Quarantine' },
    { key: 'offer', label: 'On offer' },
  ];

  // Category hierarchy display label helper
  const categoryOptions = useMemo(() => {
    const byId = new Map(categories.map((c) => [c.id, c]));
    return categories.map((c) => {
      const parent = c.parentId ? byId.get(c.parentId) : null;
      return {
        id: c.id,
        label: parent ? `${parent.name} › ${c.name}` : c.name,
      };
    });
  }, [categories]);

  // Results summary
  const resultsSummary = useMemo(() => {
    let variantsCount = 0;
    let pairsCount = 0;
    let piecesCount = 0;
    for (const p of products) {
      variantsCount += Number(p.variantCount || (p.variants || []).length);
      if ((p.productType || p.productKind) === 'shoe') {
        pairsCount += Number(p.totalAvailable || 0);
      } else {
        piecesCount += Number(p.totalAvailable || 0);
      }
    }
    return {
      articles: pagination.total || products.length,
      variants: variantsCount,
      pairs: pairsCount,
      pieces: piecesCount,
    };
  }, [products, pagination.total]);

  // Size Matrix rows: strictly exclude shoe_care from shoe size matrix rules!
  const matrixArticles = useMemo(() => {
    return products.filter(
      (p) => (p.productType || p.productKind) !== 'shoe_care' && Array.isArray(p.variants) && p.variants.length > 0
    );
  }, [products]);

  const handleRestore = async (productId: string, name: string) => {
    setRestoringId(productId);
    const res = await stockApi.restoreProduct(productId, activeBranchId || undefined);
    setRestoringId(null);
    if (!res.ok) {
      showToast(res.error?.message || 'Could not restore article.');
      return;
    }
    await refreshAll(`${name} restored to active catalogue`);
  };

  const openOperationsTab = (
    tab: 'adjust' | 'quarantine' | 'reservations' | 'count' | 'transfer' | 'history',
    variantId: string | null = null
  ) => {
    setOpsInitialTab(tab);
    setOpsVariantId(variantId);
    setOpsModalOpen(true);
  };

  const openLabelsTab = (
    tab: 'pending' | 'barcodes' | 'new_batch',
    productId: string | null = null
  ) => {
    setLabelsInitialTab(tab);
    setLabelsProductId(productId);
    setLabelsModalOpen(true);
  };

  const openReceive = (productId: string | null = null, po: any = null) => {
    setReceiveProductId(productId);
    setReceivePO(po);
    setReceiveModalOpen(true);
  };

  const pendingLabelsCount = Number(overview?.stats?.pendingLabelsCount || 0);
  const archivedCount = Number(overview?.stats?.archivedProductsCount || 0);

  // Stock Operations dropdown groups (matching M14 visual design)
  const operationGroups = [
    {
      title: 'Purchasing',
      actions: [
        { label: 'Purchase orders & suppliers', run: () => setPurchasesModalOpen(true) },
        { label: 'Receive stock', run: () => openReceive(null, null) },
      ],
    },
    {
      title: 'Stock control',
      actions: [
        { label: 'Adjust stock', run: () => openOperationsTab('adjust') },
        { label: 'Stock count', run: () => openOperationsTab('count') },
        { label: 'Damaged / quarantine', run: () => openOperationsTab('quarantine') },
      ],
    },
    {
      title: 'Stock movement',
      actions: [
        { label: 'Branches & transfers', run: () => openOperationsTab('transfer') },
        { label: 'Reservations', run: () => openOperationsTab('reservations') },
        { label: 'Stock history', run: () => openOperationsTab('history') },
      ],
    },
    {
      title: 'Merchandising',
      actions: [
        { label: 'Manage categories', run: () => setCategoriesModalOpen(true) },
        { label: 'Barcodes & labels', run: () => openLabelsTab('barcodes') },
      ],
    },
  ];

  const closeDetailsMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    const details = e.currentTarget.closest('details');
    if (details) details.open = false;
  };

  return (
    <div
      style={{
        width: preview ? `${W}px` : '100%',
        height: preview ? `${H}px` : '100%',
        position: 'relative',
        overflow: 'hidden',
        background: '#F1E4D1',
        color: '#162660',
        fontFamily: "Outfit,'Segoe UI',Roboto,system-ui,sans-serif",
        fontSize: '15px',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* HEADER */}
      <header
        className="orba-stock-head"
        style={{
          flex: 'none',
          display: 'flex',
          alignItems: 'flex-end',
          flexWrap: 'wrap',
          gap: '8px',
          padding: `12px ${padX}px 12px`,
        }}
      >
        <span
          style={{
            flex: W < 600 ? '1 1 100%' : '1 1 220px',
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
          }}
        >
          <span style={{ fontSize: '12px', color: '#5B6585', fontWeight: 600 }}>
            {overview?.business?.name || authUser?.business?.name || 'ZYRO Retail POS'}
            {overview?.branch?.name ? ` · ${overview.branch.name}` : ''}
            {businessCategorySlugs.length > 0
              ? ` · ${businessCategorySlugs
                  .map((s) => (s === 'footwear' ? 'Footwear' : s === 'bags' ? 'Bags' : s))
                  .join(' + ')}`
              : ''}
          </span>
          <h1
            style={{
              margin: 0,
              fontFamily: 'Outfit,sans-serif',
              fontSize: '28px',
              fontWeight: 700,
              lineHeight: 1.15,
            }}
          >
            Stock
          </h1>
        </span>

        {branches.length > 1 && (
          <select
            aria-label="Active branch"
            value={activeBranchId}
            onChange={(e) => handleBranchChange(e.target.value)}
            style={{
              minHeight: '44px',
              padding: '8px 12px',
              borderRadius: '12px',
              border: '1px solid #D9CFC0',
              background: '#FFFFFF',
              color: '#162660',
              fontWeight: 600,
              fontSize: '13px',
            }}
          >
            {branches.map((br) => (
              <option key={br.id} value={br.id}>
                {br.name}
                {br.isMain ? ' (Main)' : ''}
              </option>
            ))}
          </select>
        )}

        {canWrite ? (
          <button
            type="button"
            className="focus-add"
            onClick={() => {
              setAddModalType(defaultAddType);
              setAddModalOpen(true);
            }}
          >
            <Plus size={18} strokeWidth={2} />
            <span>Add stock</span>
          </button>
        ) : (
          <span
            style={{
              height: '36px',
              padding: '0 12px',
              borderRadius: '999px',
              background: '#EAF2FD',
              color: '#24398A',
              fontSize: '13px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              alignSelf: 'center',
            }}
          >
            <Lock size={14} />
            View only · ask the owner or stockkeeper to change stock
          </span>
        )}
      </header>

      {/* SINGLE-ROW STOCK TOOLBAR: Receive Stock -> Archived Articles */}
      <div
        className="orba-stock-tools"
        style={{
          flex: 'none',
          padding: `0 ${padX}px 10px`,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        <div
          className="orba-stock-primary"
          aria-label="Stock actions"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '6px',
            flex: '1 1 auto',
          }}
        >
          {canWrite && (
            <button
              type="button"
              onClick={() => openReceive(null, null)}
              style={{
                flex: 'none',
                whiteSpace: 'nowrap',
                minHeight: '42px',
                padding: '8px 12px',
                border: '1px solid #D9CFC0',
                borderRadius: '10px',
                background: '#FFFFFF',
                color: '#162660',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Receive stock
            </button>
          )}

          <button
            type="button"
            onClick={() => setPurchasesModalOpen(true)}
            style={{
              flex: 'none',
              whiteSpace: 'nowrap',
              minHeight: '42px',
              padding: '8px 12px',
              border: '1px solid #D9CFC0',
              borderRadius: '10px',
              background: '#FFFFFF',
              color: '#162660',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Purchases
          </button>

          <button
            type="button"
            onClick={() => openLabelsTab('barcodes')}
            style={{
              flex: 'none',
              whiteSpace: 'nowrap',
              minHeight: '42px',
              padding: '8px 12px',
              border: '1px solid #D9CFC0',
              borderRadius: '10px',
              background: '#FFFFFF',
              color: '#162660',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Barcode & labels
          </button>

          <button
            type="button"
            onClick={() => openLabelsTab('pending')}
            style={{
              flex: 'none',
              whiteSpace: 'nowrap',
              minHeight: '42px',
              padding: '8px 12px',
              border: pendingLabelsCount > 0 ? '1px solid #2E46A0' : '1px solid #D9CFC0',
              borderRadius: '10px',
              background: pendingLabelsCount > 0 ? '#EEF5FE' : '#FFFFFF',
              color: '#162660',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Pending labels{pendingLabelsCount > 0 ? ` (${pendingLabelsCount})` : ''}
          </button>

          <details className="orba-more">
            <summary>Stock operations</summary>
            <div className="orba-action-grid">
              {operationGroups.map((g) => (
                <section key={g.title} className="focus-op-group">
                  <b>{g.title}</b>
                  {g.actions.map((a) => (
                    <button
                      key={a.label}
                      type="button"
                      onClick={(e) => {
                        closeDetailsMenu(e);
                        a.run();
                      }}
                    >
                      {a.label}
                    </button>
                  ))}
                </section>
              ))}
            </div>
          </details>

          <button
            type="button"
            aria-pressed={viewTab === 'catalogue'}
            onClick={() => {
              setViewTab('catalogue');
              setStatusFilter('active');
              setPage(1);
            }}
            style={{
              flex: 'none',
              whiteSpace: 'nowrap',
              minHeight: '42px',
              padding: '8px 12px',
              border: viewTab === 'catalogue' ? '1px solid #162660' : '1px solid #D9CFC0',
              borderRadius: '10px',
              background: viewTab === 'catalogue' ? '#162660' : '#FFFFFF',
              color: viewTab === 'catalogue' ? '#FFFFFF' : '#162660',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Catalogue
          </button>

          <button
            type="button"
            aria-pressed={viewTab === 'matrix'}
            onClick={() => {
              setViewTab('matrix');
              setStatusFilter('active');
              setPage(1);
            }}
            style={{
              flex: 'none',
              whiteSpace: 'nowrap',
              minHeight: '42px',
              padding: '8px 12px',
              border: viewTab === 'matrix' ? '1px solid #162660' : '1px solid #D9CFC0',
              borderRadius: '10px',
              background: viewTab === 'matrix' ? '#162660' : '#FFFFFF',
              color: viewTab === 'matrix' ? '#FFFFFF' : '#162660',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Size matrix
          </button>

          <button
            type="button"
            onClick={() => setCategoriesModalOpen(true)}
            style={{
              flex: 'none',
              whiteSpace: 'nowrap',
              minHeight: '42px',
              padding: '8px 12px',
              border: '1px solid #D9CFC0',
              borderRadius: '10px',
              background: '#FFFFFF',
              color: '#162660',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Categories
          </button>

          <button
            type="button"
            aria-pressed={viewTab === 'archived'}
            onClick={() => {
              setViewTab(viewTab === 'archived' ? 'catalogue' : 'archived');
              setStatusFilter(viewTab === 'archived' ? 'active' : 'archived');
              setPage(1);
            }}
            style={{
              flex: 'none',
              whiteSpace: 'nowrap',
              minHeight: '42px',
              padding: '8px 12px',
              border: viewTab === 'archived' ? '1px solid #162660' : '1px solid #D9CFC0',
              borderRadius: '10px',
              background: viewTab === 'archived' ? '#162660' : '#FFFFFF',
              color: viewTab === 'archived' ? '#FFFFFF' : '#162660',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Archived articles{archivedCount > 0 ? ` (${archivedCount})` : ''}
          </button>
        </div>
      </div>

      {/* MAIN SCROLLABLE CONTENT */}
      <main
        style={{
          flex: 1,
          minHeight: 0,
          overflow: 'auto',
          padding: `0 ${padX}px 24px`,
          display: 'block',
        }}
      >
        <div style={{ display: 'grid', gap: '10px', minWidth: 0 }}>
          {/* Error Banner */}
          {error && (
            <div
              role="alert"
              style={{
                background: '#FDF0EF',
                border: '1px solid #F3C2BE',
                color: '#B42318',
                borderRadius: '12px',
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => refreshAll()}
                style={{
                  minHeight: '34px',
                  padding: '4px 12px',
                  borderRadius: '8px',
                  border: '1px solid #B42318',
                  background: '#FFFFFF',
                  color: '#B42318',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Retry
              </button>
            </div>
          )}

          {/* QUICK ADD PRODUCT BAR (Driven dynamically by business categories) */}
          {canWrite && viewTab === 'catalogue' && (
            <section className="simple-stock-quick" aria-label="Add product directly">
              <div className="simple-quick-title">
                <b>Add a product</b>
                <span>Choose type once</span>
              </div>
              <div className="simple-stock-shortcuts">
                {quickAddActions.map((a) => (
                  <button
                    key={a.type}
                    type="button"
                    onClick={() => {
                      setAddModalType(a.type);
                      setAddModalOpen(true);
                    }}
                  >
                    <span className="simple-shortcut-icon" aria-hidden="true">
                      {a.icon}
                    </span>
                    <span>{a.label}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* SEARCH INPUT */}
          <div className="orba-stock-search">
            <label htmlFor="zyro-stock-search" style={{ fontSize: '13px', fontWeight: 700 }}>
              Find article, variant or barcode
            </label>
            <div className="orba-stock-searchrow">
              <Search size={18} className="df-icon" aria-hidden="true" />
              <input
                id="zyro-stock-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value.slice(0, 80))}
                placeholder="Search by article name, SKU, colour, size or scan barcode"
                style={{
                  display: 'block',
                  width: '100%',
                  minHeight: '46px',
                  background: '#FFFFFF',
                  border: '1px solid #8A8276',
                  borderRadius: '12px',
                  padding: '10px',
                  marginTop: '4px',
                  color: '#162660',
                }}
              />
              {query && (
                <button
                  type="button"
                  className="orba-stock-clear"
                  onClick={() => setQuery('')}
                  aria-label="Clear stock search"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* LIVE OVERVIEW STAT CARDS */}
          {viewTab !== 'archived' && (
            <div
              className="orba-stock-overview"
              aria-label="Inventory totals"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,140px),1fr))',
                gap: '8px',
              }}
            >
              {statCards.map((st) => (
                <div
                  key={st.label}
                  className="orba-stock-stat"
                  style={{
                    padding: '12px',
                    background: '#FFFFFF',
                    border: '1px solid #E9E1D5',
                    borderRadius: '12px',
                  }}
                >
                  <span style={{ fontSize: '12px', color: '#5B6585' }}>{st.label}</span>
                  <div style={{ fontSize: '22px', fontWeight: 700 }}>
                    {loading ? '—' : st.value.toLocaleString('en-US')}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* CATEGORY FILTER PILLS */}
          {viewTab !== 'archived' && (
            <div
              className="focus-cats"
              role="group"
              aria-label="Catalogue category"
              style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}
            >
              {categoryPills.map((c) => {
                const active = deptFilter === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setDeptFilter(c.key);
                      setPage(1);
                    }}
                    style={{
                      minHeight: '40px',
                      padding: '8px 14px',
                      border: active ? '1px solid #162660' : '1px solid #D9CFC0',
                      borderRadius: '999px',
                      background: active ? '#162660' : '#FFFFFF',
                      color: active ? '#FFFFFF' : '#162660',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* QUICK HEALTH FILTERS */}
          {viewTab === 'catalogue' && (
            <div className="focus-health" role="group" aria-label="Quick inventory filters">
              {healthPills.slice(0, 4).map((hItem) => {
                const active = healthFilter === hItem.key;
                return (
                  <button
                    key={hItem.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setHealthFilter(hItem.key);
                      setPage(1);
                    }}
                  >
                    {hItem.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* ADVANCED FILTERS & SORTING */}
          {viewTab === 'catalogue' && (
            <details className="orba-filters" open={filterOpen}>
              <summary
                onClick={(e) => {
                  e.preventDefault();
                  setFilterOpen(!filterOpen);
                }}
              >
                Stock health & sorting{hasActiveFilters ? ' · Active' : ''}
              </summary>
              <div className="sf-filters">
                <label>
                  Custom category
                  <select
                    aria-label="Filter by category"
                    value={customCategoryId}
                    onChange={(e) => {
                      setCustomCategoryId(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">All custom categories</option>
                    {categoryOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Article status
                  <select
                    aria-label="Article status"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as 'active' | 'archived' | 'all');
                      setPage(1);
                    }}
                  >
                    <option value="active">Active only</option>
                    <option value="archived">Archived only</option>
                    <option value="all">All articles</option>
                  </select>
                </label>
              </div>

              <div
                role="group"
                aria-label="Inventory health"
                style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', padding: '8px 0' }}
              >
                {healthPills.map((hItem) => {
                  const active = healthFilter === hItem.key;
                  return (
                    <button
                      key={hItem.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setHealthFilter(hItem.key);
                        setPage(1);
                      }}
                      style={{
                        flex: 'none',
                        whiteSpace: 'nowrap',
                        minHeight: '40px',
                        padding: '8px 12px',
                        border: active ? '1px solid #162660' : '1px solid #D9CFC0',
                        borderRadius: '10px',
                        background: active ? '#162660' : '#FFFFFF',
                        color: active ? '#FFFFFF' : '#162660',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {hItem.label}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                <div role="status" style={{ flex: 1, minWidth: '160px', fontSize: '13px', color: '#5B6585' }}>
                  Available excludes reserved, quarantined and in-transit stock. Live branch data.
                </div>
                <label style={{ fontSize: '12px', fontWeight: 600 }}>
                  Sort articles
                  <select
                    aria-label="Sort articles"
                    value={sortBy}
                    onChange={(e) => {
                      setSortBy(e.target.value);
                      setPage(1);
                    }}
                    style={{
                      display: 'block',
                      minHeight: '40px',
                      padding: '6px',
                      background: '#FFFFFF',
                      border: '1px solid #D9CFC0',
                      borderRadius: '9px',
                      color: '#162660',
                    }}
                  >
                    <option value="catalogue">Newest / Catalogue order</option>
                    <option value="name">Name A–Z</option>
                    <option value="low">Lowest stock first</option>
                    <option value="high">Highest stock first</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={resetFilters}
                  style={{
                    minHeight: '40px',
                    background: '#FFFFFF',
                    border: '1px solid #D9CFC0',
                    borderRadius: '9px',
                    padding: '8px 12px',
                    color: '#162660',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Clear filters
                </button>
              </div>
            </details>
          )}

          {/* RESULTS BAR */}
          <div className="orba-stock-results">
            <div role="status" className="orba-result" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>
                {viewTab === 'archived'
                  ? `${resultsSummary.articles} archived articles`
                  : `${resultsSummary.articles} articles · ${resultsSummary.variants} variants · ${resultsSummary.pairs} pairs · ${resultsSummary.pieces} pieces`}
              </span>
              {listLoading && <RefreshCw size={14} className="animate-spin" />}
            </div>
            {hasActiveFilters && (
              <button type="button" onClick={resetFilters} className="orba-stock-clear">
                Reset view
              </button>
            )}
          </div>

          {/* VIEW 1: CATALOGUE & ARCHIVED */}
          {(viewTab === 'catalogue' || viewTab === 'archived') && (
            <>
              {loading && products.length === 0 ? (
                <div
                  style={{
                    background: '#FFFFFF',
                    border: '1px solid #E9E1D5',
                    borderRadius: '14px',
                    padding: '28px',
                    textAlign: 'center',
                    color: '#5B6585',
                    fontWeight: 600,
                  }}
                >
                  Loading live stock from database…
                </div>
              ) : products.length === 0 ? (
                <div
                  style={{
                    background: '#FFFFFF',
                    border: '1px solid #E9E1D5',
                    borderRadius: '14px',
                    padding: '28px',
                    textAlign: 'center',
                    display: 'grid',
                    gap: '10px',
                    justifyItems: 'center',
                  }}
                >
                  <Package size={30} color="#5B6585" />
                  <div style={{ fontWeight: 700, fontSize: '16px', color: '#162660' }}>
                    {viewTab === 'archived'
                      ? 'No archived articles'
                      : hasActiveFilters
                        ? 'No articles match these filters'
                        : 'No products in stock yet'}
                  </div>
                  <div style={{ fontSize: '13px', color: '#5B6585', maxWidth: '420px' }}>
                    {viewTab === 'archived'
                      ? 'Archived articles keep their full sales and stock history and can be restored here at any time.'
                      : hasActiveFilters
                        ? 'Try clearing your search or category filters to see all active articles.'
                        : 'Add your first product using the Add stock button or quick shortcuts above.'}
                  </div>
                  {viewTab !== 'archived' && canWrite && !hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setAddModalType(defaultAddType);
                        setAddModalOpen(true);
                      }}
                      style={{
                        minHeight: '42px',
                        padding: '8px 18px',
                        borderRadius: '10px',
                        border: 0,
                        background: '#162660',
                        color: '#FFFFFF',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      + Add your first product
                    </button>
                  )}
                </div>
              ) : (
                <div className="focus-table" aria-label="Article catalogue">
                  <div className="focus-table-head">
                    <span>Article / category</span>
                    <span>Available</span>
                    <span>Quick actions</span>
                  </div>

                  {products.map((p) => {
                    const expanded = Boolean(expandedIds[p.id]);
                    const pType = p.productType || p.productKind || 'shoe';
                    const unitWord = pType === 'shoe' ? 'pairs' : 'pcs';
                    const isArchived = Boolean(p.archivedAt);
                    const subParts = [
                      p.sku,
                      p.categoryPath,
                      p.brand,
                      `${formatMoney(p.sellingPrice, currency)}${p.salePrice ? ` (Offer ${formatMoney(p.salePrice, currency)})` : ''}`,
                    ].filter(Boolean);

                    const metaParts = [
                      `${p.variantCount || 0} variant${p.variantCount === 1 ? '' : 's'}`,
                      p.totalReserved > 0 ? `${p.totalReserved} reserved` : null,
                      p.totalQuarantined > 0 ? `${p.totalQuarantined} quarantine` : null,
                      p.totalPendingLabels > 0 ? `${p.totalPendingLabels} pending labels` : null,
                      p.isOut ? 'Sold out' : p.isLow ? 'Low stock' : null,
                    ].filter(Boolean);

                    return (
                      <article
                        key={p.id}
                        data-detail={expanded ? 'true' : 'false'}
                        className="orba-stock-card"
                        style={{
                          background: '#FFFFFF',
                          border: '1px solid #E9E1D5',
                          borderRadius: '14px',
                          padding: '12px',
                          display: 'grid',
                          gap: '8px',
                        }}
                      >
                        <div
                          className="orba-stock-cardhead"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ flex: 1, minWidth: '150px' }}>
                            <button
                              type="button"
                              className="m1-product-name"
                              onClick={() => setDetailProductId(p.id)}
                              aria-label={`Open details for ${p.name}`}
                            >
                              {p.name}
                            </button>
                            <div style={{ fontSize: '12px', color: '#5B6585' }}>
                              {subParts.join(' · ')}
                            </div>
                          </div>

                          <b
                            className="focus-total"
                            style={{
                              fontSize: '17px',
                              color: p.isOut ? '#B42318' : p.isLow ? '#8A5A00' : '#162660',
                            }}
                          >
                            {p.totalAvailable} {unitWord}
                          </b>

                          <button
                            type="button"
                            className="focus-row-actions"
                            onClick={() => setDetailProductId(p.id)}
                            aria-label={`Details for ${p.name}`}
                          >
                            <span>Details</span>
                            <ChevronRight size={15} className="df-icon" aria-hidden="true" />
                          </button>

                          {!isArchived ? (
                            <button
                              type="button"
                              className="orba-variant-toggle"
                              aria-expanded={expanded}
                              onClick={() =>
                                setExpandedIds((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                              }
                              style={{
                                minHeight: '40px',
                                border: '1px solid #D9CFC0',
                                borderRadius: '10px',
                                padding: '8px 12px',
                                background: '#F8F2E9',
                                color: '#162660',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {expanded ? 'Hide variants' : `Variants (${p.variantCount || 0})`}
                            </button>
                          ) : (
                            canWrite && (
                              <button
                                type="button"
                                disabled={restoringId === p.id}
                                onClick={() => handleRestore(p.id, p.name)}
                                style={{
                                  minHeight: '40px',
                                  border: '1px solid #162660',
                                  borderRadius: '10px',
                                  padding: '8px 14px',
                                  background: '#162660',
                                  color: '#FFFFFF',
                                  fontWeight: 700,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  cursor: 'pointer',
                                }}
                              >
                                <RotateCcw size={14} />
                                {restoringId === p.id ? 'Restoring…' : 'Restore'}
                              </button>
                            )
                          )}
                        </div>

                        {isArchived && <div className="sf-tag">Archived · history preserved</div>}

                        <div className="orba-stock-meta" style={{ fontSize: '12px', color: '#5B6585' }}>
                          {metaParts.join(' · ') || 'Healthy stock'}
                        </div>

                        {!isArchived && canWrite && expanded && (
                          <div className="easy-stock-actions">
                            <button type="button" onClick={() => openReceive(p.id, null)}>
                              Receive {pType === 'shoe' ? 'pairs' : 'stock'}
                            </button>
                            <button type="button" onClick={() => openLabelsTab('new_batch', p.id)}>
                              <Tag size={15} /> Create labels
                            </button>
                          </div>
                        )}

                        {expanded && (
                          <div>
                            {(p.variants || []).map((v: any) => (
                              <div
                                key={v.id}
                                className="orba-stock-variant"
                                style={{
                                  padding: '10px 0',
                                  borderTop: '1px solid #E9E1D5',
                                  display: 'flex',
                                  gap: '8px',
                                  flexWrap: 'wrap',
                                  alignItems: 'center',
                                }}
                              >
                                <div style={{ flex: 1, minWidth: '150px' }}>
                                  <b>{v.variantName}</b>
                                  <div
                                    className="polish-variant-code"
                                    style={{
                                      fontSize: '12px',
                                      color: '#5B6585',
                                      overflowWrap: 'anywhere',
                                    }}
                                  >
                                    SKU: {v.sku}
                                    {v.primaryBarcode ? ` · Barcode: ${v.primaryBarcode}` : ' · No barcode'}
                                  </div>
                                  <div style={{ fontSize: '12px', color: '#5B6585' }}>
                                    On hand: {v.onHand} · Reserved: {v.reserved} · Quarantine:{' '}
                                    {v.quarantined}
                                    {v.pendingLabels > 0 ? ` · ${v.pendingLabels} labels pending` : ''}
                                  </div>
                                </div>

                                <b
                                  style={{
                                    color:
                                      v.available <= 0
                                        ? '#B42318'
                                        : v.available <= v.reorderLevel
                                          ? '#8A5A00'
                                          : '#162660',
                                  }}
                                >
                                  {v.available} avail
                                </b>

                                <b>{formatMoney(v.sellingPrice, currency)}</b>

                                {canWrite && !isArchived && (
                                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                    <button
                                      type="button"
                                      onClick={() => openReceive(p.id, null)}
                                      style={{
                                        minHeight: '38px',
                                        background: '#162660',
                                        border: 0,
                                        borderRadius: '9px',
                                        padding: '6px 12px',
                                        color: '#FFFFFF',
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Receive
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openOperationsTab('adjust', v.id)}
                                      style={{
                                        minHeight: '38px',
                                        background: '#FFFFFF',
                                        border: '1px solid #D9CFC0',
                                        borderRadius: '9px',
                                        padding: '6px 12px',
                                        color: '#162660',
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Adjust
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openLabelsTab('new_batch', p.id)}
                                      style={{
                                        minHeight: '38px',
                                        background: '#FFFFFF',
                                        border: '1px solid #D9CFC0',
                                        borderRadius: '9px',
                                        padding: '6px 12px',
                                        color: '#162660',
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Labels
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {/* PAGINATION */}
              {pagination.totalPages > 1 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    paddingTop: '6px',
                  }}
                >
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    style={{
                      minHeight: '40px',
                      padding: '8px 14px',
                      borderRadius: '10px',
                      border: '1px solid #D9CFC0',
                      background: '#FFFFFF',
                      color: '#162660',
                      fontWeight: 700,
                      opacity: page <= 1 ? 0.5 : 1,
                      cursor: page <= 1 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    Previous
                  </button>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: '#5B6585' }}>
                    Page {pagination.page} of {pagination.totalPages} ({pagination.total} articles)
                  </span>
                  <button
                    type="button"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                    style={{
                      minHeight: '40px',
                      padding: '8px 14px',
                      borderRadius: '10px',
                      border: '1px solid #D9CFC0',
                      background: '#FFFFFF',
                      color: '#162660',
                      fontWeight: 700,
                      opacity: page >= pagination.totalPages ? 0.5 : 1,
                      cursor: page >= pagination.totalPages ? 'not-allowed' : 'pointer',
                    }}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}

          {/* VIEW 2: DYNAMIC SIZE MATRIX (Shoes & Bags — strictly excludes Shoe Care) */}
          {viewTab === 'matrix' && (
            <div style={{ display: 'grid', gap: '10px' }}>
              <div
                style={{
                  background: '#FFFFFF',
                  border: '1px solid #E9E1D5',
                  borderRadius: '14px',
                  padding: '12px 14px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}
              >
                <div>
                  <b style={{ fontSize: '15px' }}>Live Size Matrix</b>
                  <div style={{ fontSize: '12px', color: '#5B6585' }}>
                    Shows available stock by colour and size from the database. Shoe care items do not use shoe size runs.
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', fontSize: '12px', fontWeight: 600 }}>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: '6px',
                      background: '#FDF0EF',
                      color: '#B42318',
                    }}
                  >
                    0 = Sold out
                  </span>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: '6px',
                      background: '#FEF7E6',
                      color: '#8A5A00',
                    }}
                  >
                    1 = Low
                  </span>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: '6px',
                      background: '#EEF5FE',
                      color: '#162660',
                    }}
                  >
                    2+ = Healthy
                  </span>
                </div>
              </div>

              {matrixArticles.length === 0 ? (
                <div
                  style={{
                    background: '#FFFFFF',
                    border: '1px solid #E9E1D5',
                    borderRadius: '14px',
                    padding: '24px',
                    textAlign: 'center',
                    color: '#5B6585',
                  }}
                >
                  No sized articles found for the current filters.
                </div>
              ) : (
                matrixArticles.map((art) => {
                  // Group variants by colour
                  const sizesSet: string[] =
                    Array.isArray(art.sizeRun) && art.sizeRun.length > 0
                      ? art.sizeRun
                      : Array.from(
                          new Set(
                            (art.variants || []).map((v: any) => v.sizeName || 'Standard')
                          )
                        );
                  const coreSet = new Set(art.coreSizes || []);
                  const byColour = new Map<string, Map<string, any>>();
                  for (const v of art.variants || []) {
                    const col = v.colourName || 'Standard';
                    const sz = v.sizeName || 'Standard';
                    if (!byColour.has(col)) byColour.set(col, new Map());
                    byColour.get(col)!.set(sz, v);
                  }

                  return (
                    <div
                      key={art.id}
                      style={{
                        background: '#FFFFFF',
                        border: '1px solid #E9E1D5',
                        borderRadius: '14px',
                        padding: '12px 14px',
                        display: 'grid',
                        gap: '10px',
                        overflowX: 'auto',
                      }}
                    >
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
                          <button
                            type="button"
                            className="m1-product-name"
                            onClick={() => setDetailProductId(art.id)}
                          >
                            {art.name}
                          </button>
                          <div style={{ fontSize: '12px', color: '#5B6585' }}>
                            {art.sku} · {art.categoryPath} · {art.sizeSystem || art.productType} ·{' '}
                            {formatMoney(art.sellingPrice, currency)}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <b style={{ fontSize: '15px' }}>
                            {art.totalAvailable} {(art.productType || art.productKind) === 'shoe' ? 'pairs' : 'pcs'}
                          </b>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => openReceive(art.id, null)}
                              style={{
                                minHeight: '36px',
                                padding: '6px 12px',
                                borderRadius: '9px',
                                border: '1px solid #D9CFC0',
                                background: '#F8F2E9',
                                color: '#162660',
                                fontWeight: 700,
                                fontSize: '12px',
                                cursor: 'pointer',
                              }}
                            >
                              + Receive
                            </button>
                          )}
                        </div>
                      </div>

                      <table
                        style={{
                          width: '100%',
                          borderCollapse: 'collapse',
                          fontSize: '13px',
                          minWidth: '480px',
                        }}
                      >
                        <thead>
                          <tr>
                            <th
                              style={{
                                textAlign: 'left',
                                padding: '6px 8px',
                                borderBottom: '1px solid #E9E1D5',
                                color: '#5B6585',
                                fontWeight: 600,
                              }}
                            >
                              Colour
                            </th>
                            {sizesSet.map((sz) => (
                              <th
                                key={sz}
                                style={{
                                  textAlign: 'center',
                                  padding: '6px 6px',
                                  borderBottom: '1px solid #E9E1D5',
                                  color: coreSet.has(sz) ? '#162660' : '#5B6585',
                                  fontWeight: coreSet.has(sz) ? 800 : 600,
                                }}
                              >
                                {sz}
                                {coreSet.has(sz) ? ' ★' : ''}
                              </th>
                            ))}
                            <th
                              style={{
                                textAlign: 'right',
                                padding: '6px 8px',
                                borderBottom: '1px solid #E9E1D5',
                                color: '#5B6585',
                                fontWeight: 600,
                              }}
                            >
                              Total
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {Array.from(byColour.entries()).map(([colour, szMap]) => {
                            let rowTotal = 0;
                            return (
                              <tr key={colour}>
                                <td
                                  style={{
                                    padding: '8px',
                                    borderBottom: '1px solid #F6F0E7',
                                    fontWeight: 700,
                                  }}
                                >
                                  {colour}
                                </td>
                                {sizesSet.map((sz) => {
                                  const v = szMap.get(sz);
                                  const qty = v ? Number(v.available || 0) : null;
                                  if (qty !== null) rowTotal += qty;
                                  const bg =
                                    qty === null
                                      ? '#F8F2E9'
                                      : qty <= 0
                                        ? '#FDF0EF'
                                        : qty === 1
                                          ? '#FEF7E6'
                                          : '#EEF5FE';
                                  const fg =
                                    qty === null
                                      ? '#8A8276'
                                      : qty <= 0
                                        ? '#B42318'
                                        : qty === 1
                                          ? '#8A5A00'
                                          : '#162660';
                                  return (
                                    <td
                                      key={sz}
                                      style={{
                                        padding: '5px 4px',
                                        borderBottom: '1px solid #F6F0E7',
                                        textAlign: 'center',
                                      }}
                                    >
                                      {v ? (
                                        <button
                                          type="button"
                                          title={`${art.name} · ${colour} · ${sz} · Click to adjust`}
                                          onClick={() =>
                                            canWrite
                                              ? openOperationsTab('adjust', v.id)
                                              : setDetailProductId(art.id)
                                          }
                                          style={{
                                            minWidth: '38px',
                                            minHeight: '32px',
                                            borderRadius: '8px',
                                            border: coreSet.has(sz)
                                              ? '1.5px solid #2E46A0'
                                              : '1px solid #E9E1D5',
                                            background: bg,
                                            color: fg,
                                            fontWeight: 700,
                                            cursor: 'pointer',
                                          }}
                                        >
                                          {qty}
                                        </button>
                                      ) : (
                                        <span style={{ color: '#C8BCAA' }}>—</span>
                                      )}
                                    </td>
                                  );
                                })}
                                <td
                                  style={{
                                    padding: '8px',
                                    borderBottom: '1px solid #F6F0E7',
                                    textAlign: 'right',
                                    fontWeight: 700,
                                  }}
                                >
                                  {rowTotal}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </main>

      {/* CENTERED MODALS */}
      <AddProductModal
        open={addModalOpen}
        initialType={addModalType}
        allowedBusinessCategories={businessCategorySlugs}
        categories={categories}
        sizeSets={sizeSets}
        branchId={activeBranchId || undefined}
        onClose={() => setAddModalOpen(false)}
        onSaved={(msg) => {
          setAddModalOpen(false);
          refreshAll(msg);
        }}
      />

      <ProductDetailModal
        open={Boolean(detailProductId)}
        productId={detailProductId}
        categories={categories}
        branchId={activeBranchId || undefined}
        canWrite={canWrite}
        onClose={() => setDetailProductId(null)}
        onChanged={(msg) => refreshAll(msg)}
        onOpenReceive={(pid) => {
          setDetailProductId(null);
          openReceive(pid, null);
        }}
        onOpenAdjust={(vid) => {
          setDetailProductId(null);
          openOperationsTab('adjust', vid);
        }}
        onOpenLabels={(pid) => {
          setDetailProductId(null);
          openLabelsTab('new_batch', pid);
        }}
      />

      <ReceiveStockModal
        open={receiveModalOpen}
        products={allActiveProducts.length > 0 ? allActiveProducts : products}
        branchId={activeBranchId || undefined}
        initialProductId={receiveProductId}
        initialPurchaseOrder={receivePO}
        onClose={() => {
          setReceiveModalOpen(false);
          setReceiveProductId(null);
          setReceivePO(null);
        }}
        onSaved={(msg) => {
          setReceiveModalOpen(false);
          setReceiveProductId(null);
          setReceivePO(null);
          refreshAll(msg);
        }}
      />

      <PurchasesModal
        open={purchasesModalOpen}
        products={allActiveProducts.length > 0 ? allActiveProducts : products}
        branchId={activeBranchId || undefined}
        canWrite={canWrite}
        onClose={() => setPurchasesModalOpen(false)}
        onChanged={(msg) => refreshAll(msg)}
        onReceivePurchaseOrder={(po) => {
          setPurchasesModalOpen(false);
          openReceive(null, po);
        }}
      />

      <LabelsModal
        open={labelsModalOpen}
        initialTab={labelsInitialTab}
        products={allActiveProducts.length > 0 ? allActiveProducts : products}
        initialProductId={labelsProductId}
        branchId={activeBranchId || undefined}
        canWrite={canWrite}
        onClose={() => {
          setLabelsModalOpen(false);
          setLabelsProductId(null);
        }}
        onChanged={(msg) => refreshAll(msg)}
      />

      <StockOperationsModal
        open={opsModalOpen}
        initialTab={opsInitialTab}
        initialVariantId={opsVariantId}
        products={allActiveProducts.length > 0 ? allActiveProducts : products}
        branches={branches}
        activeBranchId={activeBranchId || undefined}
        canWrite={canWrite}
        onClose={() => {
          setOpsModalOpen(false);
          setOpsVariantId(null);
        }}
        onChanged={(msg) => refreshAll(msg)}
      />

      <CategoriesModal
        open={categoriesModalOpen}
        categories={categories}
        products={allActiveProducts.length > 0 ? allActiveProducts : products}
        canWrite={canWrite}
        onClose={() => setCategoriesModalOpen(false)}
        onChanged={(msg) => refreshAll(msg)}
      />

      {/* TOAST */}
      {toast && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: '20px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1300,
            background: '#162660',
            color: '#FFFFFF',
            padding: '10px 18px',
            borderRadius: '12px',
            fontWeight: 600,
            fontSize: '14px',
            boxShadow: '0 10px 30px rgba(12,20,50,.28)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <FolderTree size={16} style={{ display: 'none' }} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
