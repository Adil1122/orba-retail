'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  ChevronRight,
  Info,
  Lock,
  Plus,
  Search,
} from 'lucide-react';
import { stockApi } from '@/lib/stockApi';
import {
  buildCategoryPaths,
  deptLabelFor,
  formatRs,
  getProductSizeGaps,
  hasLastUnitVariant,
  productCatKey,
  productUnitPlural,
  swatchFor,
  type BranchItem,
  type SavedProductNotice,
  type StockCategoryItem,
  type StockProduct,
  type StockVariant,
} from './stockTypes';
import { AddStockEntryDialog, type AddStockEntryChoice } from './stockModals/AddStockEntryDialog';
import { QuickBagCareDialog } from './stockModals/QuickBagCareDialog';
import { ProductDetailModal } from './stockModals/ProductDetailModal';
import { CategoriesModal } from './stockModals/CategoriesModal';
import { PurchasesModal } from './stockModals/PurchasesModal';
import { BarcodeLabelsHubDialog } from './stockModals/BarcodeLabelsHubDialog';
import { LabelsModal } from './stockModals/LabelsModal';
import { StockOpsV21Dialog, type V21TabKey } from './stockModals/StockOpsV21Dialog';
import {
  BranchesTransfersHubDialog,
  FootwearBagsHubDialog,
  InventoryAnalyticsHubDialog,
  InventoryAssistantHubDialog,
  OffersWholesaleHubDialog,
  SmartReplenishmentHubDialog,
  StockHistoryDialog,
  StocktakeHubDialog,
} from './stockModals/StockHubDialogs';

type HealthKey =
  | 'all'
  | 'last'
  | 'out'
  | 'labels'
  | 'reserved'
  | 'quarantine'
  | 'transit'
  | 'clearance';

type MatrixTabKey = 'all' | 'gaps' | 'last' | 'slow' | 'out';

interface InventoryProps {
  kit?: string;
  demo?: string;
  role?: string;
  w?: number;
  h?: number;
  authUser?: any;
  onNavigate?: (page: string, opts?: any) => void;
}

const CAT_CHIPS: Array<[string, string]> = [
  ['all', 'All'],
  ['women', 'Ladies'],
  ['men', 'Men'],
  ['kids', 'Kids'],
  ['bags', 'Bags'],
  ['acc', 'Shoe care'],
];

const MATRIX_CAT_CHIPS: Array<[string, string]> = [
  ['all', 'All'],
  ['men', 'Men'],
  ['women', 'Ladies'],
  ['kids', 'Kids'],
];

function variantMatchesHealth(p: StockProduct, v: StockVariant, health: HealthKey): boolean {
  switch (health) {
    case 'last':
      return v.available === 1;
    case 'out':
      return v.available <= 0;
    case 'labels':
      return v.pendingLabels > 0;
    case 'reserved':
      return v.reserved > 0;
    case 'quarantine':
      return v.quarantined > 0;
    case 'transit':
      return v.inTransit > 0;
    case 'clearance':
      return Boolean(p.hasOffer || (v.salePrice !== null && v.salePrice > 0 && v.salePrice < v.sellingPrice));
    default:
      return true;
  }
}

function productMatchesHealth(p: StockProduct, health: HealthKey): boolean {
  if (health === 'all') return true;
  if (health === 'labels') return p.totalPendingLabels > 0 || p.variants.some((v) => v.pendingLabels > 0);
  if (health === 'reserved') return p.totalReserved > 0;
  if (health === 'quarantine') return p.totalQuarantined > 0;
  if (health === 'transit') return p.totalInTransit > 0;
  if (health === 'clearance') return Boolean(p.hasOffer || (p.salePrice !== null && p.salePrice > 0 && p.salePrice < p.sellingPrice));
  return p.variants.some((v) => variantMatchesHealth(p, v, health));
}

/**
 * 100% faithful reproduction of Orba_Retail_M14_Logic_Fixed.html Stock (Inventory.dc.html)
 * powered dynamically by the live ZYRO Retail POS backend & PostgreSQL/Supabase database.
 */
export default function Inventory({ role, w = 1200, authUser, onNavigate }: InventoryProps) {
  const userRole = String(authUser?.role || role || 'owner').toLowerCase();
  const canWrite = userRole !== 'cashier' && userRole !== 'viewer';
  const viewOnly = !canWrite;
  const currency = authUser?.business?.currency || 'PKR';
  const padX = w <= 600 ? 12 : 20;

  // Core DB data
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [categories, setCategories] = useState<StockCategoryItem[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [branchId, setBranchId] = useState<string | undefined>(authUser?.branch?.id || undefined);
  const [branchName, setBranchName] = useState<string>(authUser?.branch?.name || 'Main branch');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Stock page view & filter states (exact match to Inventory.dc.html)
  const [viewMode, setViewMode] = useState<'list' | 'matrix'>('list');
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [healthFilter, setHealthFilter] = useState<HealthKey>('all');
  const [customCategoryId, setCustomCategoryId] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('active');
  const [sortBy, setSortBy] = useState<'catalogue' | 'name' | 'low'>('catalogue');
  const [filterOpen, setFilterOpen] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(24);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // Matrix view states
  const [matrixTab, setMatrixTab] = useState<MatrixTabKey>('all');
  const [matrixQuery, setMatrixQuery] = useState('');
  const [matrixCat, setMatrixCat] = useState('all');

  // Toast / saved product notice
  const [savedNotice, setSavedNotice] = useState<SavedProductNotice | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Ops dropdown ref so clicking an operation closes the <details className="orba-more">
  const opsDetailsRef = useRef<HTMLDetailsElement | null>(null);

  // Dialog states
  const [entryDialogOpen, setEntryDialogOpen] = useState(false);
  const [quickBagState, setQuickBagState] = useState<{ open: boolean; kind: 'bags' | 'acc' }>({
    open: false,
    kind: 'bags',
  });
  const [detailState, setDetailState] = useState<{
    open: boolean;
    productId: string | null;
    variantId?: string | null;
  }>({ open: false, productId: null, variantId: null });
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [purchasesOpen, setPurchasesOpen] = useState(false);
  const [barcodeHubOpen, setBarcodeHubOpen] = useState(false);
  const [labelsState, setLabelsState] = useState<{
    open: boolean;
    tab: 'pending' | 'barcodes' | 'new_batch';
    productId?: string | null;
  }>({ open: false, tab: 'pending', productId: null });
  const [v21State, setV21State] = useState<{
    open: boolean;
    tab: V21TabKey;
    productId?: string | null;
    variantId?: string | null;
    easyMatrix?: boolean;
    po?: any | null;
  }>({ open: false, tab: 'receive' });

  const [stocktakeOpen, setStocktakeOpen] = useState(false);
  const [branchesHubState, setBranchesHubState] = useState<{ open: boolean; productId?: string | null }>({
    open: false,
    productId: null,
  });
  const [offersHubOpen, setOffersHubOpen] = useState(false);
  const [replenishmentOpen, setReplenishmentOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [footwearHubOpen, setFootwearHubOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [historyState, setHistoryState] = useState<{
    open: boolean;
    productId?: string | null;
    productName?: string | null;
  }>({ open: false, productId: null, productName: null });

  const flashToast = useCallback((msg?: string) => {
    if (!msg) return;
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 4500);
  }, []);

  const loadAll = useCallback(async () => {
    setLoadError(null);
    const [ovRes, prodRes, catRes] = await Promise.all([
      stockApi.getOverview(branchId),
      stockApi.listProducts({ status: 'all', limit: 250, page: 1 }, branchId),
      stockApi.listCategories({ includeArchived: 'false' }),
    ]);

    if (ovRes.ok && ovRes.data) {
      if (Array.isArray(ovRes.data.branches)) {
        setBranches(ovRes.data.branches);
        if (!branchId && ovRes.data.branches[0]) {
          const active = ovRes.data.branches.find((b: any) => b.isMain) || ovRes.data.branches[0];
          setBranchId(active.id);
          setBranchName(active.name || 'Main branch');
        } else if (branchId) {
          const found = ovRes.data.branches.find((b: any) => b.id === branchId);
          if (found) setBranchName(found.name);
        }
      }
    }

    if (prodRes.ok && prodRes.data) {
      setProducts(Array.isArray(prodRes.data.products) ? prodRes.data.products : []);
    } else if (!prodRes.ok) {
      setLoadError(prodRes.error?.message || 'Could not load stock catalogue.');
    }

    if (catRes.ok && catRes.data) {
      setCategories(Array.isArray(catRes.data.categories) ? catRes.data.categories : []);
    }

    setLoading(false);
  }, [branchId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleDataChanged = useCallback(
    (msg?: string) => {
      if (msg) flashToast(msg);
      void loadAll();
    },
    [flashToast, loadAll]
  );

  const closeOpsMenu = () => {
    if (opsDetailsRef.current) {
      opsDetailsRef.current.open = false;
    }
  };

  const openV21 = useCallback(
    (
      tab: V21TabKey,
      opts?: { productId?: string | null; variantId?: string | null; easyMatrix?: boolean; po?: any | null }
    ) => {
      closeOpsMenu();
      setV21State({
        open: true,
        tab,
        productId: opts?.productId ?? null,
        variantId: opts?.variantId ?? null,
        easyMatrix: Boolean(opts?.easyMatrix),
        po: opts?.po ?? null,
      });
    },
    []
  );

  const openNewArticlePage = useCallback(() => {
    closeOpsMenu();
    if (onNavigate) {
      onNavigate('additem');
    } else {
      window.location.href = '/inventory/add';
    }
  }, [onNavigate]);

  const handleAddEntryChoice = (choice: AddStockEntryChoice) => {
    if (choice === 'new') {
      openNewArticlePage();
    } else if (choice === 'bag') {
      setQuickBagState({ open: true, kind: 'bags' });
    } else if (choice === 'acc') {
      setQuickBagState({ open: true, kind: 'acc' });
    } else if (choice === 'existing') {
      openV21('receive', { easyMatrix: false });
    } else if (choice === 'bulk') {
      openV21('receive', { easyMatrix: true });
    } else if (choice === 'scan') {
      setBarcodeHubOpen(true);
    }
  };

  const categoryPaths = useMemo(() => buildCategoryPaths(categories), [categories]);

  // Active products for headline KPIs & counts
  const activeProducts = useMemo(() => products.filter((p) => p.isActive !== false), [products]);

  const overviewStats = useMemo(() => {
    let shoePairs = 0;
    let bagPieces = 0;
    let carePieces = 0;
    let pendingStickers = 0;
    for (const p of activeProducts) {
      const k = productCatKey(p);
      if (k === 'bags') bagPieces += p.totalAvailable;
      else if (k === 'acc') carePieces += p.totalAvailable;
      else shoePairs += p.totalAvailable;
      pendingStickers += p.totalPendingLabels;
    }
    return [
      { t: 'Available shoe pairs', n: shoePairs },
      { t: 'Available bag pieces', n: bagPieces },
      { t: 'Shoe care pieces', n: carePieces },
      { t: 'Pending stickers', n: pendingStickers },
    ];
  }, [activeProducts]);

  // Health filter counts (computed over status-scoped & category-scoped products)
  const statusScopedProducts = useMemo(() => {
    if (statusFilter === 'active') return products.filter((p) => p.isActive !== false);
    if (statusFilter === 'archived') return products.filter((p) => p.isActive === false);
    return products;
  }, [products, statusFilter]);

  const healthCounts = useMemo(() => {
    const counts: Record<HealthKey, number> = {
      all: 0,
      last: 0,
      out: 0,
      labels: 0,
      reserved: 0,
      quarantine: 0,
      transit: 0,
      clearance: 0,
    };
    for (const p of statusScopedProducts) {
      if (catFilter !== 'all' && productCatKey(p) !== catFilter) continue;
      for (const v of p.variants) {
        counts.all++;
        if (v.available === 1) counts.last++;
        if (v.available <= 0) counts.out++;
        if (v.pendingLabels > 0) counts.labels++;
        if (v.reserved > 0) counts.reserved++;
        if (v.quarantined > 0) counts.quarantine++;
        if (v.inTransit > 0) counts.transit++;
        if (p.hasOffer || (v.salePrice !== null && v.salePrice > 0 && v.salePrice < v.sellingPrice)) {
          counts.clearance++;
        }
      }
    }
    return counts;
  }, [statusScopedProducts, catFilter]);

  const allHealthFilters: Array<{ key: HealthKey; label: string }> = useMemo(
    () => [
      { key: 'all', label: `All variants · ${healthCounts.all}` },
      { key: 'last', label: `Last unit · ${healthCounts.last}` },
      { key: 'out', label: `Sold out · ${healthCounts.out}` },
      { key: 'labels', label: `Pending labels · ${healthCounts.labels}` },
      { key: 'reserved', label: `Reserved · ${healthCounts.reserved}` },
      { key: 'quarantine', label: `Quarantine · ${healthCounts.quarantine}` },
      { key: 'transit', label: `In transit · ${healthCounts.transit}` },
      { key: 'clearance', label: `Clearance · ${healthCounts.clearance}` },
    ],
    [healthCounts]
  );

  // Filtered + sorted catalogue rows
  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = statusScopedProducts.filter((p) => {
      if (catFilter !== 'all' && productCatKey(p) !== catFilter) return false;
      if (customCategoryId && p.categoryId !== customCategoryId && p.subcategoryId !== customCategoryId) {
        return false;
      }
      if (!productMatchesHealth(p, healthFilter)) return false;
      if (q) {
        const hitProd =
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q) ||
          (p.categoryPath || '').toLowerCase().includes(q);
        if (!hitProd) {
          const hitVar = p.variants.some(
            (v) =>
              (v.barcode || '').toLowerCase().includes(q) ||
              (v.sku || '').toLowerCase().includes(q) ||
              (v.colourName || '').toLowerCase().includes(q) ||
              v.sizeName.toLowerCase().includes(q) ||
              v.barcodes.some((b) => b.barcode.toLowerCase().includes(q))
          );
          if (!hitVar) return false;
        }
      }
      return true;
    });

    if (sortBy === 'name') {
      return list.slice().sort((a, b) => a.name.localeCompare(b.name));
    }
    if (sortBy === 'low') {
      return list.slice().sort((a, b) => a.totalAvailable - b.totalAvailable);
    }
    return list;
  }, [statusScopedProducts, catFilter, customCategoryId, healthFilter, query, sortBy]);

  const resultSummary = useMemo(() => {
    let variants = 0;
    let pairs = 0;
    let pieces = 0;
    for (const p of filteredProducts) {
      variants += p.variants.length;
      if (p.productType === 'shoe') pairs += p.totalAvailable;
      else pieces += p.totalAvailable;
    }
    return {
      articles: filteredProducts.length,
      variants,
      pairs,
      pieces,
    };
  }, [filteredProducts]);

  const hasActiveFilters =
    query.trim() !== '' ||
    catFilter !== 'all' ||
    healthFilter !== 'all' ||
    customCategoryId !== '' ||
    statusFilter !== 'active' ||
    sortBy !== 'catalogue';

  const resetAllFilters = () => {
    setQuery('');
    setCatFilter('all');
    setHealthFilter('all');
    setCustomCategoryId('');
    setStatusFilter('active');
    setSortBy('catalogue');
    setVisibleLimit(24);
  };

  // Size Matrix computations (footwear articles)
  const footwearProducts = useMemo(
    () => activeProducts.filter((p) => p.productType === 'shoe'),
    [activeProducts]
  );

  const matrixCounts = useMemo(() => {
    let gaps = 0;
    let last = 0;
    let slow = 0;
    let out = 0;
    for (const p of footwearProducts) {
      if (getProductSizeGaps(p).length > 0) gaps++;
      if (hasLastUnitVariant(p)) last++;
      if (p.totalAvailable > 0 && p.totalAvailable === p.totalOnHand && p.totalOnHand >= 8) slow++;
      if (p.totalAvailable <= 0) out++;
    }
    return { all: footwearProducts.length, gaps, last, slow, out };
  }, [footwearProducts]);

  const matrixRows = useMemo(() => {
    const q = matrixQuery.trim().toLowerCase();
    return footwearProducts.filter((p) => {
      if (matrixCat !== 'all' && productCatKey(p) !== matrixCat) return false;
      if (matrixTab === 'gaps' && getProductSizeGaps(p).length === 0) return false;
      if (matrixTab === 'last' && !hasLastUnitVariant(p)) return false;
      if (matrixTab === 'slow' && !(p.totalAvailable > 0 && p.totalOnHand >= 8)) return false;
      if (matrixTab === 'out' && p.totalAvailable > 0) return false;
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.colors.some((c) => c.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [footwearProducts, matrixCat, matrixTab, matrixQuery]);

  // Stock operations dropdown groups (exact 5 groups & 14 operations from reference HTML)
  const opsGroups = useMemo(
    () => [
      {
        title: 'Purchasing',
        actions: [
          { t: 'Smart replenishment', run: () => { closeOpsMenu(); setReplenishmentOpen(true); } },
          { t: 'Supplier balances', run: () => openV21('payable') },
          { t: 'Supplier returns', run: () => openV21('returns') },
        ],
      },
      {
        title: 'Stock control',
        actions: [
          { t: 'Stocktake', run: () => { closeOpsMenu(); setStocktakeOpen(true); } },
          { t: 'Stock count', run: () => openV21('count') },
          { t: 'Damaged stock', run: () => openV21('quarantine') },
        ],
      },
      {
        title: 'Stock movement',
        actions: [
          { t: 'Branches & transfers', run: () => { closeOpsMenu(); setBranchesHubState({ open: true, productId: null }); } },
          { t: 'Reservations', run: () => openV21('reservations') },
          { t: 'Stock history', run: () => { closeOpsMenu(); setHistoryState({ open: true, productId: null, productName: null }); } },
        ],
      },
      {
        title: 'Merchandising',
        actions: [
          { t: 'Footwear & bags', run: () => { closeOpsMenu(); setFootwearHubOpen(true); } },
          { t: 'Offers & wholesale', run: () => { closeOpsMenu(); setOffersHubOpen(true); } },
          { t: 'Manage categories', run: () => { closeOpsMenu(); setCategoriesOpen(true); } },
        ],
      },
      {
        title: 'Reports',
        actions: [
          { t: 'Inventory assistant', run: () => { closeOpsMenu(); setAssistantOpen(true); } },
          { t: 'Inventory analytics', run: () => { closeOpsMenu(); setAnalyticsOpen(true); } },
        ],
      },
    ],
    [openV21]
  );

  const visibleProducts = filteredProducts.slice(0, visibleLimit);
  const hasMore = filteredProducts.length > visibleLimit;

  const matrixGapCount = matrixCounts.gaps;

  return (
    <div
      className="zyro-stock-page"
      style={{
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: '#F1E4D1',
        color: '#162660',
        fontFamily: "Outfit,'Segoe UI',Roboto,system-ui,sans-serif",
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* ===================== HEADER (.orba-stock-head) ===================== */}
      <header
        className="orba-stock-head"
        style={{
          flex: 'none',
          display: 'flex',
          alignItems: 'flex-end',
          flexWrap: 'wrap',
          gap: '6px',
          padding: `12px ${padX}px 10px`,
        }}
      >
        <span style={{ flex: '1 1 160px', display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
          {viewMode === 'matrix' && (
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#5B6585', letterSpacing: '0.04em' }}>
              SIZE RUNS &amp; MISSING SIZES · {branchName.toUpperCase()}
            </span>
          )}
          <h1 style={{ margin: 0, fontSize: '26px', fontWeight: 600, lineHeight: 1.15, color: '#162660' }}>
            Stock
          </h1>
        </span>

        {canWrite ? (
          <button
            type="button"
            className="focus-add"
            onClick={() => setEntryDialogOpen(true)}
            style={{
              fontSize: '14px',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              cursor: 'pointer',
            }}
          >
            <Plus size={17} strokeWidth={2} className="df-icon" aria-hidden="true" />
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
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              alignSelf: 'center',
            }}
          >
            <Lock size={15} aria-hidden="true" />
            View only · ask the stockkeeper to change stock
          </span>
        )}
      </header>

      {/* ===================== TOOLBAR (.orba-stock-tools) ===================== */}
      <div
        className="orba-stock-tools"
        style={{ flex: 'none', padding: `0 ${padX}px 10px`, display: 'grid', gap: '6px' }}
      >
        {/* Left group: Primary action bar + compact Stock operations dropdown */}
        <div className="orba-stock-primary" aria-label="Stock actions">
          {canWrite && (
            <button
              type="button"
              onClick={() => openV21('receive', { easyMatrix: false })}
              style={{
                flex: 'none',
                whiteSpace: 'nowrap',
                minHeight: '34px',
                padding: '0 10px',
                border: '1px solid #162660',
                borderRadius: '9px',
                background: '#162660',
                color: '#FFFFFF',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Receive stock
            </button>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                closeOpsMenu();
                setPurchasesOpen(true);
              }}
              style={{
                flex: 'none',
                whiteSpace: 'nowrap',
                minHeight: '34px',
                padding: '0 10px',
                border: '1px solid #D9CFC0',
                borderRadius: '9px',
                background: '#FFFFFF',
                color: '#162660',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Purchases
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              closeOpsMenu();
              setBarcodeHubOpen(true);
            }}
            style={{
              flex: 'none',
              whiteSpace: 'nowrap',
              minHeight: '34px',
              padding: '0 10px',
              border: '1px solid #D9CFC0',
              borderRadius: '9px',
              background: '#FFFFFF',
              color: '#162660',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Barcode &amp; labels
          </button>
          <button
            type="button"
            onClick={() => {
              closeOpsMenu();
              setLabelsState({ open: true, tab: 'pending', productId: null });
            }}
            style={{
              flex: 'none',
              whiteSpace: 'nowrap',
              minHeight: '34px',
              padding: '0 10px',
              border: '1px solid #D9CFC0',
              borderRadius: '9px',
              background: '#FFFFFF',
              color: '#162660',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Pending labels{overviewStats[3].n > 0 ? ` (${overviewStats[3].n})` : ''}
          </button>

          {canWrite && (
            <details ref={opsDetailsRef} className="orba-more">
              <summary>Stock operations</summary>
              <div className="orba-action-grid">
                {opsGroups.map((g) => (
                  <section key={g.title} className="focus-op-group">
                    <b>{g.title}</b>
                    {g.actions.map((a) => (
                      <button key={a.t} type="button" onClick={a.run}>
                        {a.t}
                      </button>
                    ))}
                  </section>
                ))}
              </div>
            </details>
          )}
        </div>

        {/* Right group: View Switcher (Catalogue | Size matrix | Categories | Archived articles) */}
        <div className="orba-stock-views" style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
          <button
            type="button"
            aria-pressed={viewMode === 'list' && statusFilter !== 'archived'}
            onClick={() => {
              setViewMode('list');
              if (statusFilter === 'archived') setStatusFilter('active');
            }}
            style={{
              minHeight: '34px',
              padding: '0 10px',
              border: '1px solid #D9CFC0',
              borderRadius: '9px',
              background: viewMode === 'list' && statusFilter !== 'archived' ? '#D0E6FD' : '#FFFFFF',
              color: '#162660',
              fontWeight: viewMode === 'list' && statusFilter !== 'archived' ? 600 : 500,
              cursor: 'pointer',
            }}
          >
            Catalogue
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'matrix'}
            onClick={() => setViewMode('matrix')}
            style={{
              minHeight: '34px',
              padding: '0 10px',
              border: '1px solid #D9CFC0',
              borderRadius: '9px',
              background: viewMode === 'matrix' ? '#D0E6FD' : '#FFFFFF',
              color: '#162660',
              fontWeight: viewMode === 'matrix' ? 600 : 500,
              cursor: 'pointer',
            }}
          >
            Size matrix
          </button>
          <button
            type="button"
            aria-pressed={categoriesOpen}
            onClick={() => setCategoriesOpen(true)}
            style={{
              minHeight: '34px',
              padding: '0 10px',
              border: '1px solid #D9CFC0',
              borderRadius: '9px',
              background: '#FFFFFF',
              color: '#162660',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Categories
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'list' && statusFilter === 'archived'}
            onClick={() => {
              setViewMode('list');
              setStatusFilter((prev) => (prev === 'archived' ? 'active' : 'archived'));
            }}
            style={{
              minHeight: '34px',
              padding: '0 10px',
              border: '1px solid #D9CFC0',
              borderRadius: '9px',
              background: viewMode === 'list' && statusFilter === 'archived' ? '#D0E6FD' : '#FFFFFF',
              color: '#162660',
              fontWeight: viewMode === 'list' && statusFilter === 'archived' ? 600 : 500,
              cursor: 'pointer',
            }}
          >
            Archived articles
          </button>
        </div>
      </div>

      {/* ===================== CATALOGUE VIEW (v26List) ===================== */}
      {viewMode === 'list' && (
        <main style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: `0 ${padX}px 20px`, display: 'block' }}>
          <div style={{ display: 'grid', gap: '10px', minWidth: 0 }}>
            {/* Quick Add a product strip (.simple-stock-quick) */}
            {canWrite && (
              <section className="simple-stock-quick" aria-label="Add product directly">
                <div className="simple-quick-title">
                  <b>Add a product</b>
                  <span>Choose type once</span>
                </div>
                <div className="simple-stock-shortcuts">
                  <button type="button" onClick={openNewArticlePage}>
                    <span className="simple-shortcut-icon" aria-hidden="true">
                      +
                    </span>
                    <span>Add shoes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickBagState({ open: true, kind: 'bags' })}
                  >
                    <span className="simple-shortcut-icon" aria-hidden="true">
                      +
                    </span>
                    <span>Add bag</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickBagState({ open: true, kind: 'acc' })}
                  >
                    <span className="simple-shortcut-icon" aria-hidden="true">
                      +
                    </span>
                    <span>Add shoe care</span>
                  </button>
                </div>
              </section>
            )}

            {/* Saved product notice (.simple-stock-notice) */}
            {savedNotice && (
              <section className="simple-stock-notice" role="status">
                <div>
                  <b>Saved · {savedNotice.name}</b>
                  <span>
                    {savedNotice.sku} · {savedNotice.total} {savedNotice.unit}
                    {savedNotice.receiptNumber ? ` · Receipt ${savedNotice.receiptNumber}` : ''}
                  </span>
                </div>
                {savedNotice.productId && (
                  <button
                    type="button"
                    onClick={() =>
                      setDetailState({ open: true, productId: savedNotice.productId || null, variantId: null })
                    }
                  >
                    View product
                  </button>
                )}
                {savedNotice.hasPendingLabels && (
                  <button
                    type="button"
                    onClick={() =>
                      setLabelsState({
                        open: true,
                        tab: 'pending',
                        productId: savedNotice.productId || null,
                      })
                    }
                  >
                    Labels
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Dismiss saved product message"
                  onClick={() => setSavedNotice(null)}
                >
                  Dismiss
                </button>
              </section>
            )}

            {/* Operation status toast */}
            {toastMsg && !savedNotice && (
              <section className="simple-stock-notice" role="status">
                <div>
                  <b>{toastMsg}</b>
                </div>
                <button type="button" onClick={() => setToastMsg(null)}>
                  Dismiss
                </button>
              </section>
            )}

            {loadError && (
              <div
                role="alert"
                style={{
                  background: '#FDF0EF',
                  border: '1px solid #F1B4AE',
                  color: '#B42318',
                  borderRadius: '12px',
                  padding: '12px',
                  fontWeight: 500,
                  fontSize: '13px',
                }}
              >
                {loadError}
              </div>
            )}

            {/* Search bar (.orba-stock-search) */}
            <div className="orba-stock-search">
              <label htmlFor="v26-stock-search" style={{ fontSize: '13px', fontWeight: 600 }}>
                Find article, variant or barcode
              </label>
              <div className="orba-stock-searchrow">
                <Search className="df-icon" size={18} aria-hidden="true" />
                <input
                  id="v26-stock-search"
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setVisibleLimit(24);
                  }}
                  placeholder="Search or scan barcode"
                  style={{
                    display: 'block',
                    width: '100%',
                    minHeight: '46px',
                    background: 'white',
                    border: '1px solid #8A8276',
                    borderRadius: '12px',
                    padding: '10px',
                    marginTop: '4px',
                    color: '#162660',
                  }}
                />
                {query.trim() !== '' && (
                  <button
                    type="button"
                    className="orba-stock-clear"
                    aria-label="Clear stock search"
                    onClick={() => setQuery('')}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* 4 Overview Stat Cards (.orba-stock-overview) */}
            <div
              className="orba-stock-overview"
              aria-label="Inventory totals"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,135px),1fr))',
                gap: '8px',
              }}
            >
              {overviewStats.map((st) => (
                <div
                  key={st.t}
                  className="orba-stock-stat"
                  style={{
                    padding: '12px',
                    background: 'white',
                    border: '1px solid #E9E1D5',
                    borderRadius: '12px',
                  }}
                >
                  <span style={{ fontSize: '12px', color: '#5B6585', fontWeight: 400 }}>{st.t}</span>
                  <div style={{ fontSize: '20px', fontWeight: 600 }}>{st.n.toLocaleString()}</div>
                </div>
              ))}
            </div>

            {/* Category Chips (.focus-cats) */}
            <div
              className="focus-cats"
              role="group"
              aria-label="Catalogue category"
              style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}
            >
              {CAT_CHIPS.map(([key, label]) => {
                const active = catFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setCatFilter(key);
                      setVisibleLimit(24);
                    }}
                    style={{
                      minHeight: '36px',
                      padding: '6px 12px',
                      border: `1px solid ${active ? '#162660' : '#D9CFC0'}`,
                      borderRadius: '999px',
                      background: active ? '#162660' : '#FFFFFF',
                      color: active ? '#FFFFFF' : '#162660',
                      fontWeight: active ? 600 : 500,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Quick Health Filter Bar (.focus-health — first 4 filters) */}
            <div className="focus-health" role="group" aria-label="Quick inventory filters">
              {allHealthFilters.slice(0, 4).map((hf) => (
                <button
                  key={hf.key}
                  type="button"
                  aria-pressed={healthFilter === hf.key}
                  onClick={() => {
                    setHealthFilter(hf.key);
                    setVisibleLimit(24);
                  }}
                >
                  {hf.label}
                </button>
              ))}
            </div>

            {/* Collapsible Stock Health & Sorting (.orba-filters) */}
            <details
              className="orba-filters"
              open={filterOpen}
              onToggle={(e) => setFilterOpen((e.currentTarget as HTMLDetailsElement).open)}
            >
              <summary>
                Stock health &amp; sorting{hasActiveFilters ? ' · Active' : ''}
              </summary>
              <div className="sf-filters" style={{ marginTop: '8px' }}>
                <label>
                  Custom category
                  <select
                    aria-label="Filter by category"
                    value={customCategoryId}
                    onChange={(e) => setCustomCategoryId(e.target.value)}
                  >
                    <option value="">All custom categories</option>
                    {categoryPaths.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullPath}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Article status
                  <select
                    aria-label="Article status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'archived')}
                  >
                    <option value="all">All articles</option>
                    <option value="active">Active only</option>
                    <option value="archived">Archived only</option>
                  </select>
                </label>
              </div>

              <div role="group" aria-label="Inventory health" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', padding: '8px 0' }}>
                {allHealthFilters.map((hf) => {
                  const on = healthFilter === hf.key;
                  return (
                    <button
                      key={hf.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setHealthFilter(hf.key)}
                      style={{
                        flex: 'none',
                        whiteSpace: 'nowrap',
                        minHeight: '40px',
                        padding: '8px 12px',
                        border: `1px solid ${on ? '#162660' : '#D9CFC0'}`,
                        borderRadius: '10px',
                        background: on ? '#D0E6FD' : '#FFFFFF',
                        color: '#162660',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {hf.label}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                <div role="status" style={{ flex: 1, minWidth: '140px', fontSize: '13px', color: '#5B6585' }}>
                  {resultSummary.articles} articles · {resultSummary.variants} variants · {resultSummary.pairs} pairs ·{' '}
                  {resultSummary.pieces} pieces in results
                  <br />
                  Available excludes held, quarantine and in-transit units.
                </div>
                <label style={{ fontSize: '12px', fontWeight: 600 }}>
                  Sort articles
                  <select
                    aria-label="Sort articles"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as 'catalogue' | 'name' | 'low')}
                    style={{
                      display: 'block',
                      minHeight: '40px',
                      padding: '6px',
                      background: 'white',
                      border: '1px solid #D9CFC0',
                      borderRadius: '9px',
                      color: '#162660',
                    }}
                  >
                    <option value="catalogue">Catalogue order</option>
                    <option value="name">Name A–Z</option>
                    <option value="low">Lowest stock first</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  style={{
                    minHeight: '40px',
                    background: 'white',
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

            {/* Results summary bar (.orba-stock-results) */}
            <div className="orba-stock-results">
              <div role="status" className="orba-result">
                {loading
                  ? 'Loading live inventory…'
                  : `${resultSummary.articles} articles · ${resultSummary.variants} variants · ${resultSummary.pairs} pairs · ${resultSummary.pieces} pieces in results`}
              </div>
              {hasActiveFilters && (
                <button type="button" className="orba-stock-clear" onClick={resetAllFilters}>
                  Reset view
                </button>
              )}
            </div>

            {/* Article Catalogue Table (.focus-table) */}
            {!loading && visibleProducts.length > 0 && (
              <div className="focus-table" aria-label="Article catalogue">
                <div className="focus-table-head">
                  <span>Article / category</span>
                  <span>Available</span>
                  <span>Quick actions</span>
                </div>

                {visibleProducts.map((p) => {
                  const isExpanded = expandedIds.has(p.id);
                  const unitPlural = productUnitPlural(p.productType);
                  const subText = [
                    p.sku,
                    deptLabelFor(p),
                    p.categoryPath || null,
                    p.hasOffer && p.salePrice
                      ? `${formatRs(p.salePrice, currency)} (was ${formatRs(p.sellingPrice, currency)})`
                      : formatRs(p.sellingPrice, currency),
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  const metaParts: string[] = [
                    `${p.variantCount} variant${p.variantCount === 1 ? '' : 's'}`,
                    p.colors.length > 0 ? p.colors.slice(0, 3).join(', ') : null,
                    p.totalReserved > 0 ? `${p.totalReserved} held` : null,
                    p.totalQuarantined > 0 ? `${p.totalQuarantined} damaged` : null,
                    p.totalPendingLabels > 0 ? `${p.totalPendingLabels} labels pending` : null,
                  ].filter((x): x is string => Boolean(x));

                  const statusFlag =
                    p.isActive === false
                      ? 'Archived article'
                      : p.hasOffer && p.salePrice
                        ? 'On clearance offer'
                        : p.totalAvailable <= 0
                          ? 'Sold out'
                          : null;

                  return (
                    <article
                      key={p.id}
                      data-detail={String(isExpanded)}
                      className="orba-stock-card"
                      style={{
                        background: 'white',
                        border: '1px solid #E9E1D5',
                        borderRadius: '14px',
                        padding: '12px',
                        display: 'grid',
                        gap: '8px',
                      }}
                    >
                      <div
                        className="orba-stock-cardhead"
                        style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}
                      >
                        <div style={{ flex: 1, minWidth: '140px' }}>
                          <button
                            type="button"
                            className="m1-product-name"
                            aria-label={`Open ${p.name} details`}
                            onClick={() =>
                              setDetailState({ open: true, productId: p.id, variantId: null })
                            }
                          >
                            {p.name}
                          </button>
                          <div style={{ fontSize: '12px', color: '#5B6585' }}>{subText}</div>
                        </div>

                        <b className="focus-total" style={{ fontSize: '18px' }}>
                          {p.totalAvailable} {unitPlural}
                        </b>

                        <button
                          type="button"
                          className="focus-row-actions"
                          aria-label={`Details · ${p.name}`}
                          onClick={() =>
                            setDetailState({ open: true, productId: p.id, variantId: null })
                          }
                        >
                          <span>Details</span>
                          <ChevronRight className="df-icon" size={15} aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          className="orba-variant-toggle"
                          aria-label={`${isExpanded ? 'Hide variants' : 'Show variants'} · ${p.name}`}
                          aria-expanded={isExpanded}
                          onClick={() => {
                            setExpandedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(p.id)) next.delete(p.id);
                              else next.add(p.id);
                              return next;
                            });
                          }}
                          style={{
                            minHeight: '40px',
                            border: '1px solid #D9CFC0',
                            borderRadius: '10px',
                            padding: '8px 12px',
                            background: '#F8F2E9',
                            color: '#162660',
                            fontWeight: 500,
                          }}
                        >
                          {isExpanded ? 'Hide variants' : `Variants (${p.variantCount})`}
                        </button>

                        {canWrite && (
                          <button
                            type="button"
                            className="sf-manage"
                            onClick={() =>
                              setDetailState({ open: true, productId: p.id, variantId: null })
                            }
                          >
                            Manage
                          </button>
                        )}
                      </div>

                      {statusFlag && <div className="sf-tag">{statusFlag}</div>}

                      <div className="orba-stock-meta" style={{ fontSize: '12px', color: '#5B6585' }}>
                        {metaParts.join(' · ')}
                      </div>

                      {canWrite && p.isActive !== false && (
                        <div className="easy-stock-actions">
                          <button
                            type="button"
                            onClick={() =>
                              openV21('receive', {
                                productId: p.id,
                                easyMatrix: p.productType === 'shoe',
                              })
                            }
                          >
                            {p.productType === 'shoe' ? 'Receive sizes' : 'Receive stock'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLabelsState({ open: true, tab: 'new_batch', productId: p.id })
                            }
                          >
                            <Barcode size={18} aria-hidden="true" /> Create labels
                          </button>
                        </div>
                      )}

                      {isExpanded &&
                        p.variants.map((v) => {
                          const vLabel =
                            [v.colourName, v.sizeName].filter(Boolean).join(' · ') || v.variantName;
                          const vMeta = [
                            `On hand ${v.onHand}`,
                            v.reserved > 0 ? `${v.reserved} held` : null,
                            v.quarantined > 0 ? `${v.quarantined} damaged` : null,
                            v.pendingLabels > 0 ? `${v.pendingLabels} labels pending` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ');
                          return (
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
                              <div style={{ flex: 1, minWidth: '130px' }}>
                                <b>{vLabel}</b>
                                <div
                                  className="polish-variant-code"
                                  style={{ fontSize: '12px', color: '#5B6585', overflowWrap: 'anywhere' }}
                                >
                                  Barcode: {v.barcode || 'Not assigned'}
                                </div>
                                <div style={{ fontSize: '12px', color: '#5B6585' }}>{vMeta}</div>
                              </div>
                              <b>
                                {v.available} {unitPlural}
                              </b>
                              <b>{formatRs(v.salePrice || v.sellingPrice, currency)}</b>
                              {canWrite && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openV21('receive', { productId: p.id, variantId: v.id })
                                    }
                                    style={{
                                      minHeight: '40px',
                                      background: '#162660',
                                      border: 0,
                                      borderRadius: '9px',
                                      padding: '8px 12px',
                                      color: 'white',
                                      fontWeight: 600,
                                    }}
                                  >
                                    Receive
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLabelsState({ open: true, tab: 'new_batch', productId: p.id })
                                    }
                                    style={{
                                      minHeight: '40px',
                                      background: 'white',
                                      border: '1px solid #D9CFC0',
                                      borderRadius: '9px',
                                      padding: '8px 12px',
                                      color: '#162660',
                                      fontWeight: 500,
                                    }}
                                  >
                                    Labels
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openV21('count', { variantId: v.id })}
                                    style={{
                                      minHeight: '40px',
                                      background: 'white',
                                      border: '1px solid #D9CFC0',
                                      borderRadius: '9px',
                                      padding: '8px 12px',
                                      color: '#162660',
                                      fontWeight: 600,
                                    }}
                                  >
                                    Count variant
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openV21('reservations', { variantId: v.id })}
                                    style={{
                                      minHeight: '40px',
                                      background: 'white',
                                      border: '1px solid #D9CFC0',
                                      borderRadius: '9px',
                                      padding: '8px 12px',
                                      color: '#162660',
                                      fontWeight: 600,
                                    }}
                                  >
                                    Reserve variant
                                  </button>
                                </>
                              )}
                            </div>
                          );
                        })}
                    </article>
                  );
                })}
              </div>
            )}

            {/* Pagination (.sf-more) */}
            {hasMore && (
              <button
                type="button"
                className="sf-more"
                onClick={() => setVisibleLimit((prev) => prev + 24)}
              >
                Show more · {visibleProducts.length} of {filteredProducts.length}
              </button>
            )}

            {/* Empty state */}
            {!loading && filteredProducts.length === 0 && (
              <div
                style={{
                  background: 'white',
                  padding: '24px',
                  borderRadius: '14px',
                  textAlign: 'center',
                  color: '#5B6585',
                }}
              >
                <b style={{ display: 'block', color: '#162660', marginBottom: '8px' }}>
                  No matching articles
                </b>
                <span>Try a different barcode, article name or filter.</span>
                <div style={{ marginTop: '12px' }}>
                  <button type="button" className="orba-stock-clear" onClick={resetAllFilters}>
                    Show all articles
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
      )}

      {/* ===================== SIZE MATRIX VIEW (v26Matrix) ===================== */}
      {viewMode === 'matrix' && (
        <>
          <div
            className="orba-matrix-tools"
            style={{
              flex: 'none',
              padding: `0 ${padX}px 10px`,
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            {/* Insight banner (.orba-matrix-insight) */}
            {canWrite && (
              <div
                className="orba-matrix-insight"
                role="status"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px 14px',
                  borderRadius: '14px',
                  background: matrixGapCount > 0 ? '#FFF3D6' : '#EAF6EE',
                  color: matrixGapCount > 0 ? '#7A4F00' : '#1E5135',
                }}
              >
                {matrixGapCount > 0 ? (
                  <AlertTriangle size={20} style={{ flex: 'none' }} aria-hidden="true" />
                ) : (
                  <CheckCircle2 size={20} style={{ flex: 'none' }} aria-hidden="true" />
                )}
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '1px' }}>
                  <b style={{ fontSize: '15px' }}>
                    {matrixGapCount > 0
                      ? `${matrixGapCount} footwear article${matrixGapCount === 1 ? '' : 's'} have missing sizes`
                      : 'All active footwear size runs are filled'}
                  </b>
                  <span style={{ fontSize: '13px', lineHeight: 1.4 }}>
                    {matrixGapCount > 0
                      ? 'Red boxes show sold-out sizes; yellow boxes are last pairs. Tap any article to restock.'
                      : 'Keep monitoring fast-selling middle sizes as pairs sell through.'}
                  </span>
                </span>
                <button
                  type="button"
                  className="bs"
                  onClick={() => setReplenishmentOpen(true)}
                  style={{
                    height: '44px',
                    padding: '0 14px',
                    border: `1px solid ${matrixGapCount > 0 ? '#7A4F00' : '#1E5135'}`,
                    borderRadius: '12px',
                    background: '#ffffff',
                    color: matrixGapCount > 0 ? '#7A4F00' : '#1E5135',
                    fontSize: '14px',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                  }}
                >
                  Reorder list
                </button>
              </div>
            )}

            {/* Tabs + Search */}
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <div
                role="tablist"
                aria-label="Show"
                style={{ display: 'flex', gap: '2px', padding: '3px', borderRadius: '12px', background: '#ECE4D8' }}
              >
                {(
                  [
                    ['all', 'All', matrixCounts.all],
                    ['gaps', 'Missing sizes', matrixCounts.gaps],
                    ['last', 'Last pair', matrixCounts.last],
                    ['slow', 'Not selling', matrixCounts.slow],
                    ['out', 'Sold out', matrixCounts.out],
                  ] as Array<[MatrixTabKey, string, number]>
                ).map(([k, label, count]) => {
                  const sel = matrixTab === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      role="tab"
                      aria-selected={sel}
                      onClick={() => setMatrixTab(k)}
                      style={{
                        height: '40px',
                        padding: '0 12px',
                        border: 0,
                        borderRadius: '9px',
                        background: sel ? '#FFFFFF' : 'transparent',
                        color: '#162660',
                        boxShadow: sel ? '0 1px 3px #16266018' : 'none',
                        fontSize: '14px',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        whiteSpace: 'nowrap',
                        cursor: 'pointer',
                      }}
                    >
                      {label}
                      <span
                        className="num"
                        style={{
                          minWidth: '22px',
                          height: '22px',
                          padding: '0 6px',
                          borderRadius: '999px',
                          background: sel ? '#D0E6FD' : '#DFD5C7',
                          color: '#162660',
                          fontSize: '12px',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div
                className="field"
                style={{
                  flex: 1,
                  minWidth: '220px',
                  height: '46px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  border: '1px solid #8A8276',
                  borderRadius: '12px',
                  padding: '0 12px',
                  background: '#ffffff',
                }}
              >
                <Search size={18} color="#5B6585" aria-hidden="true" />
                <input
                  id="inv-q"
                  type="search"
                  autoComplete="off"
                  value={matrixQuery}
                  onChange={(e) => setMatrixQuery(e.target.value)}
                  placeholder="Search footwear articles, SKU or colour"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    border: 0,
                    outline: 0,
                    background: 'transparent',
                    fontSize: '15px',
                    color: '#162660',
                  }}
                />
              </div>
            </div>

            {/* Matrix Category Chips */}
            <div role="group" aria-label="Category" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {MATRIX_CAT_CHIPS.map(([key, label]) => {
                const on = matrixCat === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setMatrixCat(key)}
                    style={{
                      minHeight: '38px',
                      padding: '6px 14px',
                      borderRadius: '999px',
                      border: `1px solid ${on ? '#162660' : '#D9CFC0'}`,
                      background: on ? '#162660' : '#FFFFFF',
                      color: on ? '#FFFFFF' : '#162660',
                      fontWeight: on ? 600 : 500,
                      cursor: 'pointer',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="orba-matrix-hint">
            <Info size={16} aria-hidden="true" />
            <span>
              Click any article row to inspect its full colour × size matrix, receive pairs, or print barcode labels.
            </span>
          </div>

          <div
            className="orba-matrix-scroll"
            tabIndex={0}
            style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: `0 ${padX}px 20px` }}
          >
            <div
              className="orba-matrix-table"
              role="table"
              aria-label="Footwear size matrix"
              style={{
                minWidth: '720px',
                background: '#ffffff',
                border: '1px solid #E9E1D5',
                borderRadius: '18px',
              }}
            >
              {/* Header row */}
              <div
                role="row"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(180px, 1.4fr) 110px minmax(220px, 2fr) 70px 100px',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '10px 14px',
                  background: '#F8F2E9',
                  borderBottom: '1px solid #E9E1D5',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#5B6585',
                  position: 'sticky',
                  top: 0,
                }}
              >
                <span role="columnheader">Article</span>
                <span role="columnheader">Colours</span>
                <span role="columnheader">Pairs by size</span>
                <span role="columnheader" style={{ textAlign: 'right' }}>
                  Pairs
                </span>
                <span role="columnheader" style={{ textAlign: 'right' }}>
                  Price
                </span>
              </div>

              {matrixRows.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: '#5B6585' }}>
                  No footwear articles match this size-matrix filter.
                </div>
              ) : (
                matrixRows.map((p) => {
                  // Aggregate available pairs by size across colours
                  const bySize = new Map<string, number>();
                  for (const sz of p.sizes) bySize.set(sz, 0);
                  for (const v of p.variants) {
                    bySize.set(v.sizeName, (bySize.get(v.sizeName) || 0) + v.available);
                  }
                  const sizeEntries = Array.from(bySize.entries());
                  const coreSet = new Set(p.coreSizes || []);

                  return (
                    <div
                      key={p.id}
                      role="row"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(180px, 1.4fr) 110px minmax(220px, 2fr) 70px 100px',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '10px 14px',
                        borderBottom: '1px solid #EFE8DD',
                        background: '#FFFFFF',
                      }}
                    >
                      <div role="rowheader" style={{ minWidth: 0 }}>
                        <button
                          type="button"
                          onClick={() => setDetailState({ open: true, productId: p.id, variantId: null })}
                          style={{
                            border: 0,
                            background: 'transparent',
                            color: '#162660',
                            textAlign: 'left',
                            cursor: 'pointer',
                            padding: 0,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            width: '100%',
                          }}
                        >
                          <span
                            style={{
                              width: '32px',
                              height: '32px',
                              borderRadius: '8px',
                              background: '#EAF2FD',
                              color: '#162660',
                              fontWeight: 600,
                              fontSize: '11px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flex: 'none',
                            }}
                          >
                            {p.sizeSystem || 'EU'}
                          </span>
                          <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                            <span style={{ fontWeight: 600, fontSize: '14px' }}>{p.name}</span>
                            <span style={{ fontSize: '11px', color: '#5B6585' }}>
                              {p.sku} · {deptLabelFor(p)}
                            </span>
                          </span>
                        </button>
                      </div>

                      <div role="cell" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                        {p.colors.slice(0, 4).map((c) => (
                          <span
                            key={c}
                            title={c}
                            style={{
                              width: '14px',
                              height: '14px',
                              borderRadius: '50%',
                              background: swatchFor(c),
                              border: '1px solid #C8BEB0',
                              display: 'inline-block',
                            }}
                          />
                        ))}
                        <span style={{ fontSize: '11px', color: '#5B6585' }}>
                          {p.colors.length}
                        </span>
                      </div>

                      <div role="cell">
                        <span className="orba-size-run" style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          {sizeEntries.map(([sz, qty]) => {
                            const isCore = coreSet.has(sz);
                            const bg = qty <= 0 ? '#FDF0EF' : qty === 1 ? '#FFF3C4' : '#EAF2FD';
                            const fg = qty <= 0 ? '#B42318' : qty === 1 ? '#7A4F00' : '#162660';
                            return (
                              <span
                                key={sz}
                                title={`Size ${sz}: ${qty} pairs${isCore ? ' (core size)' : ''}`}
                                style={{
                                  display: 'inline-flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  padding: '3px 6px',
                                  background: bg,
                                  color: fg,
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  border: isCore ? '1.5px solid #162660' : '1px solid transparent',
                                }}
                              >
                                <span style={{ fontSize: '10px', opacity: 0.75 }}>{sz}</span>
                                <span>{qty}</span>
                              </span>
                            );
                          })}
                        </span>
                      </div>

                      <div role="cell" style={{ textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                        {p.totalAvailable}
                      </div>

                      <div role="cell" style={{ textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                        {formatRs(p.salePrice || p.sellingPrice, currency)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div
              style={{
                display: 'flex',
                gap: '14px',
                flexWrap: 'wrap',
                padding: '10px 4px 0',
                fontSize: '12px',
                color: '#5B6585',
              }}
            >
              <span>Red = 0 pairs (sold out)</span>
              <span>Yellow = 1 pair (last pair)</span>
              <span>Blue = 2+ pairs</span>
              <span>Outlined = core selling sizes</span>
            </div>
          </div>
        </>
      )}

      {/* ===================== ALL REFERENCE STOCK DIALOGS ===================== */}

      {/* 1. 6-Option "+ Add stock" Chooser Dialog (#focus-entry) */}
      <AddStockEntryDialog
        open={entryDialogOpen}
        onClose={() => setEntryDialogOpen(false)}
        onSelect={handleAddEntryChoice}
      />

      {/* 2. Quick Bag / Shoe Care Dialog (#sc-bag + #sc-bag-done) */}
      <QuickBagCareDialog
        open={quickBagState.open}
        kind={quickBagState.kind}
        categories={categories}
        branchId={branchId}
        currency={currency}
        onClose={() => setQuickBagState((prev) => ({ ...prev, open: false }))}
        onSaved={(notice) => {
          setSavedNotice(notice);
          void loadAll();
        }}
        onOpenLabels={(pid) =>
          setLabelsState({ open: true, tab: 'pending', productId: pid || null })
        }
      />

      {/* 3. Product Detail & Interactive Matrix + 7 Sub-Dialogs (#focus-article) */}
      <ProductDetailModal
        open={detailState.open}
        productId={detailState.productId}
        initialVariantId={detailState.variantId}
        categories={categories}
        branchId={branchId}
        branchName={branchName}
        currency={currency}
        canWrite={canWrite}
        onClose={() => setDetailState({ open: false, productId: null, variantId: null })}
        onChanged={handleDataChanged}
        onOpenReceive={(opts) =>
          openV21('receive', {
            productId: opts.productId,
            variantId: opts.variantId,
            easyMatrix: opts.easyMatrix,
          })
        }
        onOpenV21Op={(tab, variantId) =>
          openV21(tab as V21TabKey, { variantId: variantId || null })
        }
        onOpenLabels={(opts) =>
          setLabelsState({
            open: true,
            tab: opts.tab || 'pending',
            productId: opts.productId || null,
          })
        }
        onOpenHistory={(productId, productName) =>
          setHistoryState({ open: true, productId, productName })
        }
        onOpenLocations={(productId) =>
          setBranchesHubState({ open: true, productId })
        }
      />

      {/* 4. Categories Dialog (#sf-collections / M2) */}
      <CategoriesModal
        open={categoriesOpen}
        categories={categories}
        products={products}
        onClose={() => setCategoriesOpen(false)}
        onChanged={handleDataChanged}
      />

      {/* 5. Purchases & Suppliers Dialog (#m4-purchases / M4) */}
      <PurchasesModal
        open={purchasesOpen}
        products={products}
        branchId={branchId}
        currency={currency}
        onClose={() => setPurchasesOpen(false)}
        onChanged={handleDataChanged}
        onOpenReceiveForPO={(po) => openV21('receive', { po })}
        onOpenV21Op={(tab) => openV21(tab as V21TabKey)}
      />

      {/* 6. Barcode & Labels Hub (#m5-barcode / M5) */}
      <BarcodeLabelsHubDialog
        open={barcodeHubOpen}
        products={products}
        onClose={() => setBarcodeHubOpen(false)}
        onChanged={handleDataChanged}
        onOpenProduct={(pid, vid) =>
          setDetailState({ open: true, productId: pid, variantId: vid || null })
        }
        onOpenReceive={(opts) =>
          openV21('receive', { productId: opts.productId, variantId: opts.variantId })
        }
        onOpenV21Op={(tab, variantId) =>
          openV21(tab as V21TabKey, { variantId: variantId || null })
        }
        onOpenLabels={(opts) =>
          setLabelsState({
            open: true,
            tab: opts.tab || 'pending',
            productId: opts.productId || null,
          })
        }
        onOpenHistory={(productId, productName) =>
          setHistoryState({ open: true, productId, productName })
        }
        onAddProduct={openNewArticlePage}
      />

      {/* 7. Pending Labels / Barcode Registry / New Batch Dialog */}
      <LabelsModal
        open={labelsState.open}
        initialTab={labelsState.tab}
        products={products}
        initialProductId={labelsState.productId}
        branchId={branchId}
        canWrite={canWrite}
        onClose={() => setLabelsState((prev) => ({ ...prev, open: false }))}
        onChanged={handleDataChanged}
      />

      {/* 8. Multi-Tab Stock Operations Dialog (#orba-v21-dialog) */}
      <StockOpsV21Dialog
        open={v21State.open}
        initialTab={v21State.tab}
        initialProductId={v21State.productId}
        initialVariantId={v21State.variantId}
        initialEasyMatrix={v21State.easyMatrix}
        initialPO={v21State.po}
        products={products}
        branches={branches}
        branchId={branchId}
        currency={currency}
        canWrite={canWrite}
        onClose={() => setV21State((prev) => ({ ...prev, open: false, po: null }))}
        onChanged={handleDataChanged}
        onOpenProduct={(pid, vid) =>
          setDetailState({ open: true, productId: pid, variantId: vid || null })
        }
        onOpenOffersHub={() => setOffersHubOpen(true)}
        onOpenLabels={(opts) =>
          setLabelsState({
            open: true,
            tab: opts.tab || 'pending',
            productId: opts.productId || null,
          })
        }
      />

      {/* 9. M6 Stocktake */}
      <StocktakeHubDialog
        open={stocktakeOpen}
        products={products}
        branchId={branchId}
        canWrite={canWrite}
        onClose={() => setStocktakeOpen(false)}
        onChanged={handleDataChanged}
      />

      {/* 10. M7 Branches & Transfers */}
      <BranchesTransfersHubDialog
        open={branchesHubState.open}
        products={products}
        branches={branches}
        branchId={branchId}
        initialProductId={branchesHubState.productId}
        canWrite={canWrite}
        onClose={() => setBranchesHubState({ open: false, productId: null })}
        onChanged={handleDataChanged}
        onOpenV21Transfer={() => openV21('transfers')}
      />

      {/* 11. M8 Offers & Wholesale */}
      <OffersWholesaleHubDialog
        open={offersHubOpen}
        products={products}
        branchId={branchId}
        currency={currency}
        canWrite={canWrite}
        onClose={() => setOffersHubOpen(false)}
        onChanged={handleDataChanged}
      />

      {/* 12. M9 Smart Replenishment */}
      <SmartReplenishmentHubDialog
        open={replenishmentOpen}
        products={products}
        branchId={branchId}
        currency={currency}
        canWrite={canWrite}
        onClose={() => setReplenishmentOpen(false)}
        onChanged={handleDataChanged}
        onOpenPurchases={() => setPurchasesOpen(true)}
      />

      {/* 13. M10 Inventory Analytics */}
      <InventoryAnalyticsHubDialog
        open={analyticsOpen}
        products={products}
        branchId={branchId}
        currency={currency}
        canWrite={canWrite}
        onClose={() => setAnalyticsOpen(false)}
        onChanged={handleDataChanged}
      />

      {/* 14. M11 Footwear & Bags */}
      <FootwearBagsHubDialog
        open={footwearHubOpen}
        products={products}
        branchId={branchId}
        canWrite={canWrite}
        onClose={() => setFootwearHubOpen(false)}
        onChanged={handleDataChanged}
        onOpenProduct={(pid, vid) =>
          setDetailState({ open: true, productId: pid, variantId: vid || null })
        }
      />

      {/* 15. M12 Inventory Assistant */}
      <InventoryAssistantHubDialog
        open={assistantOpen}
        products={products}
        onClose={() => setAssistantOpen(false)}
        onAction={(target) => {
          if (target === 'replenishment') setReplenishmentOpen(true);
          else if (target === 'analytics') setAnalyticsOpen(true);
          else if (target === 'quarantine') openV21('quarantine');
          else if (target === 'reservations') openV21('reservations');
          else if (target === 'labels') setLabelsState({ open: true, tab: 'pending', productId: null });
          else if (target === 'footwear') setFootwearHubOpen(true);
        }}
      />

      {/* 16. Stock Movement History (#sc-history) */}
      <StockHistoryDialog
        open={historyState.open}
        productId={historyState.productId}
        productName={historyState.productName}
        branchId={branchId}
        onClose={() => setHistoryState({ open: false, productId: null, productName: null })}
        onBackToProduct={(pid) => setDetailState({ open: true, productId: pid, variantId: null })}
      />
    </div>
  );
}
