'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronLeft,
  Download,
  Footprints,
  Info,
  Plus,
  Printer,
  Sparkles,
  X,
} from 'lucide-react';
import { stockApi } from '@/lib/stockApi';
import { buildCode128Bars } from '@/lib/labelDesignEngine';
import {
  buildCategoryPaths,
  formatRs,
  m11FieldsFor,
  swatchFor,
  type SizeSetItem,
  type StockCategoryItem,
} from './stockTypes';

interface ItemEditorProps {
  kit?: string;
  demo?: string;
  w?: number;
  h?: number;
  role?: string;
  authUser?: any;
  onNavigate?: (page: string, opts?: any) => void;
}

type EditorCatKey = 'men' | 'women' | 'kids' | 'bags' | 'acc';

interface CatTile {
  key: EditorCatKey;
  label: string;
  type: string;
  productType: 'shoe' | 'bag' | 'shoe_care';
  department: string;
  note: string;
  defaultSizes: string[];
  coreSizes: string[];
}

const CAT_TILES: CatTile[] = [
  {
    key: 'men',
    label: "Men's shoes",
    type: 'Sizes & colours · pairs',
    productType: 'shoe',
    department: 'men',
    note: 'Footwear tracks pairs by colour and size, and can generate barcode stickers for every box automatically.',
    defaultSizes: ['40', '41', '42', '43', '44', '45'],
    coreSizes: ['41', '42', '43', '44'],
  },
  {
    key: 'women',
    label: "Ladies' shoes",
    type: 'Sizes & colours · pairs',
    productType: 'shoe',
    department: 'women',
    note: "Ladies' footwear tracks pairs across colours and sizes with automatic size-gap alerts.",
    defaultSizes: ['36', '37', '38', '39', '40', '41'],
    coreSizes: ['37', '38', '39', '40'],
  },
  {
    key: 'kids',
    label: "Kids' shoes",
    type: 'Sizes & colours · pairs',
    productType: 'shoe',
    department: 'kids',
    note: "Kids' footwear tracks pairs across junior size runs with automatic barcode assignment.",
    defaultSizes: ['28', '29', '30', '31', '32', '33', '34', '35'],
    coreSizes: ['30', '31', '32', '33'],
  },
  {
    key: 'bags',
    label: 'Bags',
    type: 'Colours & sizes · pieces',
    productType: 'bag',
    department: 'bags',
    note: 'Bags are tracked in pieces by colour (and optional size such as Small / Medium / Large or One Size).',
    defaultSizes: ['One Size'],
    coreSizes: [],
  },
  {
    key: 'acc',
    label: 'Shoe care',
    type: 'Single pack · pieces',
    productType: 'shoe_care',
    department: 'shoe_care',
    note: 'Shoe care items (polish, brushes, sprays, insoles, laces) are tracked in pieces without a shoe size matrix.',
    defaultSizes: [],
    coreSizes: [],
  },
];

const COLOUR_PALETTE: Array<{ name: string; sw: string; light?: boolean }> = [
  { name: 'Black', sw: '#1C1D22' },
  { name: 'Brown', sw: '#6B4226' },
  { name: 'Tan', sw: '#C68B59' },
  { name: 'Coffee', sw: '#4B2E1E' },
  { name: 'Navy', sw: '#1D2F5F' },
  { name: 'Grey', sw: '#8A8F99' },
  { name: 'White', sw: '#F7F7F5', light: true },
  { name: 'Cream', sw: '#F2E7D3', light: true },
  { name: 'Maroon', sw: '#6E1E2B' },
  { name: 'Olive', sw: '#5E6B3C' },
  { name: 'Camel', sw: '#C19A6B' },
  { name: 'Gold', sw: '#CFA443', light: true },
];

const CUSTOM_SHADES = [
  { name: 'Midnight', hex: '#1E2A4A' },
  { name: 'Burgundy', hex: '#7A1F2B' },
  { name: 'Espresso', hex: '#4A2C1D' },
  { name: 'Mustard', hex: '#C9962B' },
  { name: 'Forest', hex: '#2E6F4E' },
  { name: 'Rose', hex: '#D67C8C' },
  { name: 'Slate', hex: '#697586' },
  { name: 'Ivory', hex: '#EFE6D5' },
];

const BUILTIN_SIZE_PRESETS: Record<'EU' | 'UK', Array<{ label: string; sizes: string[] }>> = {
  EU: [
    { label: 'Men 40–45', sizes: ['40', '41', '42', '43', '44', '45'] },
    { label: 'Men 39–46', sizes: ['39', '40', '41', '42', '43', '44', '45', '46'] },
    { label: 'Ladies 36–41', sizes: ['36', '37', '38', '39', '40', '41'] },
    { label: 'Kids 28–35', sizes: ['28', '29', '30', '31', '32', '33', '34', '35'] },
  ],
  UK: [
    { label: 'Men UK 6–11', sizes: ['6', '7', '8', '9', '10', '11'] },
    { label: 'Ladies UK 3–8', sizes: ['3', '4', '5', '6', '7', '8'] },
    { label: 'Kids UK 10–3', sizes: ['10', '11', '12', '13', '1', '2', '3'] },
  ],
};

interface SavedSticker {
  label: string;
  code: string;
  price: string;
  bars: Array<{ x: number; w: number }>;
}

interface SavedResult {
  id?: string;
  labelBatchId: string | null;
  name: string;
  sku: string;
  categoryLabel: string;
  isCare: boolean;
  barcodeMode: 'zyro' | 'existing';
  totalUnits: number;
  variantCount: number;
  labelCount: number;
  unitWord: string;
  sellingPrice: number;
  hasLabels: boolean;
  stickers: SavedSticker[];
}

/**
 * 100% faithful reproduction of ItemEditor.dc.html ("Add new article")
 * from Orba_Retail_M14_Logic_Fixed.html, connected live to stockApi.
 */
export default function ItemEditor({ w = 1200, authUser, onNavigate }: ItemEditorProps) {
  const padX = w <= 600 ? 12 : 20;
  const twoCol = w >= 900;
  const currency = authUser?.business?.currency || 'PKR';
  const shopName = authUser?.business?.name || 'ZYRO Retail';

  // Loaded DB metadata
  const [categories, setCategories] = useState<StockCategoryItem[]>([]);
  const [sizeSets, setSizeSets] = useState<SizeSetItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Section 1: Category
  const [catKey, setCatKey] = useState<EditorCatKey>('men');
  const [customCategoryId, setCustomCategoryId] = useState('');

  // Inline New Category modal (#ie-dt)
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [ncName, setNcName] = useState('');
  const [ncType, setNcType] = useState<'footwear' | 'bags' | 'shoe_care'>('footwear');
  const [ncSaving, setNcSaving] = useState(false);
  const [ncError, setNcError] = useState<string | null>(null);

  // Section 2: Name, Article #, Profile, Pricing
  const [name, setName] = useState('');
  const [artNo, setArtNo] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [retailProfile, setRetailProfile] = useState<Record<string, string>>({});
  const [sellingPrice, setSellingPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [salePrice, setSalePrice] = useState('');

  // Section 3: Colours, Sizes, Opening Stock
  const [palette, setPalette] = useState(COLOUR_PALETTE);
  const [selectedColors, setSelectedColors] = useState<string[]>(['Black']);
  const [ownColorName, setOwnColorName] = useState('');
  const [ownColorHex, setOwnColorHex] = useState(CUSTOM_SHADES[0].hex);

  const [sizeSystem, setSizeSystem] = useState<'EU' | 'UK'>('EU');
  const [selectedSizes, setSelectedSizes] = useState<string[]>(['40', '41', '42', '43', '44', '45']);
  const [addSizeInput, setAddSizeInput] = useState('');
  const [sizeMsg, setSizeMsg] = useState('Tap presets above or add any custom size.');

  // Opening stock matrix (key = `${colour}||${size}`)
  const [fillVal, setFillVal] = useState('2');
  const [matrixQtys, setMatrixQtys] = useState<Record<string, string>>({});

  // Shoe care single quantity & pack label
  const [singleQty, setSingleQty] = useState('12');
  const [packLabel, setPackLabel] = useState('Standard Pack');

  // Right sidebar: Barcodes
  const [barcodeMode, setBarcodeMode] = useState<'zyro' | 'existing'>('zyro');
  const [makerBarcode, setMakerBarcode] = useState('');

  // Save state
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);
  const [savedResult, setSavedResult] = useState<SavedResult | null>(null);

  const currentCat = useMemo(
    () => CAT_TILES.find((c) => c.key === catKey) || CAT_TILES[0],
    [catKey]
  );

  const isShoe = currentCat.productType === 'shoe';
  const isBag = currentCat.productType === 'bag';
  const isCare = currentCat.productType === 'shoe_care';
  const unitSingle = isShoe ? 'pair' : 'piece';
  const unitPlural = isShoe ? 'pairs' : 'pieces';

  const categoryPaths = useMemo(() => buildCategoryPaths(categories), [categories]);

  useEffect(() => {
    let active = true;
    (async () => {
      const [catRes, szRes] = await Promise.all([
        stockApi.listCategories({ includeArchived: 'false' }),
        stockApi.listSizeSets(),
      ]);
      if (!active) return;
      if (catRes.ok && Array.isArray(catRes.data?.categories)) {
        setCategories(catRes.data.categories);
      }
      if (szRes.ok && Array.isArray(szRes.data?.sizeSets)) {
        setSizeSets(szRes.data.sizeSets);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const showToast = (text: string) => {
    setToastText(text);
    setTimeout(() => {
      setToastText((cur) => (cur === text ? null : cur));
    }, 3200);
  };

  const selectCategoryTile = (tile: CatTile) => {
    setCatKey(tile.key);
    setErrorMsg(null);
    if (tile.productType === 'shoe') {
      setSelectedSizes(tile.defaultSizes);
      if (selectedColors.length === 0) setSelectedColors(['Black']);
    } else if (tile.productType === 'bag') {
      setSelectedSizes(['One Size']);
      if (selectedColors.length === 0) setSelectedColors(['Black']);
    }
  };

  const toggleColor = (col: string) => {
    setSelectedColors((prev) =>
      prev.includes(col)
        ? prev.length > 1
          ? prev.filter((x) => x !== col)
          : prev
        : [...prev, col]
    );
  };

  const handleAddOwnColor = () => {
    const clean = ownColorName.trim();
    if (!clean) return;
    if (!palette.some((p) => p.name.toLowerCase() === clean.toLowerCase())) {
      setPalette((prev) => [...prev, { name: clean, sw: ownColorHex }]);
    }
    if (!selectedColors.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setSelectedColors((prev) => [...prev, clean]);
    }
    setOwnColorName('');
    showToast(`Added colour ${clean}`);
  };

  const handleAddSize = () => {
    const clean = addSizeInput.trim();
    if (!clean) return;
    if (selectedSizes.includes(clean)) {
      setSizeMsg(`Size ${clean} is already in the list.`);
      return;
    }
    setSelectedSizes((prev) => [...prev, clean]);
    setAddSizeInput('');
    setSizeMsg(`Added size ${clean}.`);
  };

  const handleRemoveSize = (sz: string) => {
    if (selectedSizes.length <= 1) {
      setSizeMsg('Keep at least one size.');
      return;
    }
    setSelectedSizes((prev) => prev.filter((s) => s !== sz));
  };

  const handleApplyFill = () => {
    const n = Math.max(0, Math.floor(Number(fillVal) || 0));
    const next: Record<string, string> = {};
    for (const c of selectedColors) {
      for (const s of selectedSizes) {
        next[`${c}||${s}`] = String(n);
      }
    }
    setMatrixQtys(next);
    showToast(`Put ${n} in all ${selectedColors.length * selectedSizes.length} boxes`);
  };

  // Auto code preview
  const previewSku = useMemo(() => {
    if (artNo.trim()) return artNo.trim().toUpperCase();
    const base = name
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 6);
    const prefix = isShoe ? 'SH' : isBag ? 'BG' : 'SC';
    return base ? `${prefix}-${base}` : `${prefix}-AUTO`;
  }, [artNo, name, isShoe, isBag]);

  // Profit / margin preview
  const profitInfo = useMemo(() => {
    const sp = Number(sellingPrice);
    const cp = Number(costPrice);
    if (!sellingPrice.trim() || !costPrice.trim() || !Number.isFinite(sp) || !Number.isFinite(cp) || sp <= 0) {
      return null;
    }
    const profit = sp - cp;
    const pct = Math.round((profit / sp) * 100);
    return {
      profit,
      pct,
      positive: profit > 0,
    };
  }, [sellingPrice, costPrice]);

  // Opening stock totals
  const matrixTotals = useMemo(() => {
    if (isCare) {
      const q = Math.max(0, Math.floor(Number(singleQty) || 0));
      return { total: q, variantCount: 1, rowTotals: {} as Record<string, number>, colTotals: {} as Record<string, number> };
    }
    const rowTotals: Record<string, number> = {};
    const colTotals: Record<string, number> = {};
    let total = 0;
    for (const c of selectedColors) {
      rowTotals[c] = 0;
      for (const s of selectedSizes) {
        const q = Math.max(0, Math.floor(Number(matrixQtys[`${c}||${s}`] || 0)));
        rowTotals[c] += q;
        colTotals[s] = (colTotals[s] || 0) + q;
        total += q;
      }
    }
    return {
      total,
      variantCount: selectedColors.length * selectedSizes.length,
      rowTotals,
      colTotals,
    };
  }, [isCare, singleQty, selectedColors, selectedSizes, matrixQtys]);

  const checklist = useMemo(() => {
    const hasName = name.trim().length >= 2;
    const hasPrice = sellingPrice.trim() !== '' && Number(sellingPrice) > 0;
    const hasOptions = isCare ? true : selectedColors.length > 0 && selectedSizes.length > 0;
    return [
      { ok: true, label: `Category: ${currentCat.label}` },
      { ok: hasName, label: hasName ? `Name: ${name.trim()}` : 'Enter an article name' },
      {
        ok: hasPrice,
        label: hasPrice
          ? `Selling price: ${formatRs(Number(sellingPrice), currency)} / ${unitSingle}`
          : 'Enter a selling price',
      },
      {
        ok: hasOptions,
        label: isCare
          ? `Opening stock: ${matrixTotals.total} pieces`
          : `${selectedColors.length} colour${selectedColors.length === 1 ? '' : 's'} × ${selectedSizes.length} size${selectedSizes.length === 1 ? '' : 's'} (${matrixTotals.variantCount} variants)`,
      },
    ];
  }, [name, sellingPrice, isCare, currentCat.label, currency, unitSingle, matrixTotals, selectedColors.length, selectedSizes.length]);

  const livePreviewLabels = useMemo(() => {
    const sp = Number(salePrice) > 0 ? Number(salePrice) : Number(sellingPrice);
    const priceLabel = Number.isFinite(sp) && sp > 0 ? formatRs(sp, currency) : 'Rs 0';
    const itemName = name.trim() || 'New item';
    const entries: Array<{ name: string; v: string; code: string; price: string; bars: Array<{ x: number; w: number }> }> = [];

    if (isCare) {
      const code = barcodeMode === 'existing' && makerBarcode.trim() ? makerBarcode.trim() : `${previewSku}-01`;
      entries.push({
        name: itemName,
        v: packLabel.trim() || 'Standard Pack',
        code,
        price: priceLabel,
        bars: buildCode128Bars(code, 118),
      });
      return entries;
    }

    // Prefer stocked combinations first, fall back to first 2 combinations
    const stocked: Array<{ c: string; s: string }> = [];
    const fallback: Array<{ c: string; s: string }> = [];
    for (const c of selectedColors) {
      for (const s of selectedSizes) {
        const q = Math.max(0, Math.floor(Number(matrixQtys[`${c}||${s}`] || 0)));
        if (q > 0 && stocked.length < 2) stocked.push({ c, s });
        if (fallback.length < 2) fallback.push({ c, s });
      }
    }
    const chosen = stocked.length > 0 ? stocked : fallback;
    for (const { c, s } of chosen) {
      const colTok = c.slice(0, 3).toUpperCase().replace(/[^A-Z0-9]/g, '');
      const szTok = s.replace(/[^A-Z0-9]/gi, '').toUpperCase();
      const code = `${previewSku}-${colTok}-${szTok}`;
      entries.push({
        name: itemName,
        v: `${c} · ${s}`,
        code,
        price: priceLabel,
        bars: buildCode128Bars(code, 118),
      });
    }
    return entries;
  }, [
    salePrice,
    sellingPrice,
    currency,
    name,
    isCare,
    barcodeMode,
    makerBarcode,
    previewSku,
    packLabel,
    selectedColors,
    selectedSizes,
    matrixQtys,
  ]);

  const canSave =
    !saving &&
    name.trim().length >= 2 &&
    sellingPrice.trim() !== '' &&
    Number(sellingPrice) > 0 &&
    (isCare || (selectedColors.length > 0 && selectedSizes.length > 0));

  const resetForAnother = () => {
    setName('');
    setArtNo('');
    setSellingPrice('');
    setCostPrice('');
    setSalePrice('');
    setRetailProfile({});
    setMatrixQtys({});
    setSingleQty('12');
    setMakerBarcode('');
    setSavedResult(null);
    setErrorMsg(null);
  };

  const handleCreateInlineCategory = async () => {
    const clean = ncName.trim();
    if (clean.length < 2) {
      setNcError('Enter a category name (at least 2 characters).');
      return;
    }
    setNcSaving(true);
    setNcError(null);
    const res = await stockApi.createCategory({
      name: clean,
      categoryType: ncType,
      department: ncType === 'bags' ? 'bags' : ncType === 'shoe_care' ? 'shoe_care' : currentCat.department,
    });
    setNcSaving(false);
    if (!res.ok) {
      setNcError(res.error?.message || 'Could not create category.');
      return;
    }
    const created = res.data?.category || res.data;
    const catRes = await stockApi.listCategories({ includeArchived: 'false' });
    if (catRes.ok && Array.isArray(catRes.data?.categories)) {
      setCategories(catRes.data.categories);
    }
    if (created?.id) setCustomCategoryId(created.id);
    setNcName('');
    setNewCatOpen(false);
    showToast(`Category "${clean}" created and selected`);
  };

  const handleSave = async (andAnother: boolean) => {
    setErrorMsg(null);
    const sp = Number(sellingPrice);
    if (name.trim().length < 2) {
      setErrorMsg('Enter an article name (at least 2 characters).');
      return;
    }
    if (!Number.isFinite(sp) || sp <= 0) {
      setErrorMsg('Selling price must be greater than 0.');
      return;
    }

    const cp = costPrice.trim() ? Math.max(0, Number(costPrice)) : 0;
    const sale = salePrice.trim() && Number(salePrice) > 0 ? Number(salePrice) : null;

    const variants: Array<Record<string, any>> = [];
    if (isCare) {
      variants.push({
        colourName: null,
        sizeName: packLabel.trim() || 'Standard Pack',
        packagingLabel: packLabel.trim() || 'Standard Pack',
        openingQty: Math.max(0, Math.floor(Number(singleQty) || 0)),
        costPrice: cp,
        sellingPrice: sp,
        salePrice: sale,
        barcode: barcodeMode === 'existing' && makerBarcode.trim() ? makerBarcode.trim() : null,
      });
    } else {
      for (const col of selectedColors) {
        for (const sz of selectedSizes) {
          variants.push({
            colourName: col,
            sizeName: sz,
            openingQty: Math.max(0, Math.floor(Number(matrixQtys[`${col}||${sz}`] || 0))),
            costPrice: cp,
            sellingPrice: sp,
            salePrice: sale,
          });
        }
      }
    }

    const cleanProfile: Record<string, string> = {};
    for (const [k, v] of Object.entries(retailProfile)) {
      if (v && v.trim()) cleanProfile[k] = v.trim();
    }

    setSaving(true);
    const res = await stockApi.createProduct({
      productType: currentCat.productType,
      name: name.trim(),
      sku: artNo.trim() || undefined,
      brand: cleanProfile.brand || undefined,
      department: currentCat.department,
      categoryId: customCategoryId || null,
      costPrice: cp,
      sellingPrice: sp,
      salePrice: sale,
      sizeSystem: isShoe ? sizeSystem : isBag ? 'BAG' : null,
      sizes: isCare ? [] : selectedSizes,
      coreSizes: isShoe ? currentCat.coreSizes.filter((s) => selectedSizes.includes(s)) : [],
      colors: isCare ? [] : selectedColors,
      retailProfile: cleanProfile,
      variants,
      createPendingLabels: barcodeMode === 'zyro',
    });
    setSaving(false);

    if (!res.ok) {
      setErrorMsg(res.error?.message || 'Could not save article.');
      return;
    }

    const created = res.data?.product || res.data || {};
    const labelBatchId: string | null = res.data?.labelBatchId || null;
    const savedVars: any[] = Array.isArray(created.variants) ? created.variants : [];
    const resolvedSku = created.sku || previewSku;
    const resolvedName = created.name || name.trim();
    const resolvedPrice = sale || sp;

    if (andAnother) {
      showToast(
        `${resolvedName} saved · ${
          barcodeMode === 'zyro' && matrixTotals.total > 0
            ? `${matrixTotals.total} labels pending in Labels`
            : 'add the next one'
        }`
      );
      resetForAnother();
      return;
    }

    // Build real generated Code 128 label stickers from saved backend variants
    const stickers: SavedSticker[] = [];
    if (barcodeMode === 'zyro') {
      if (savedVars.length > 0) {
        if (matrixTotals.total > 0) {
          // One sticker per stocked unit, up to 12 shown in sheet preview (matching reference HTML)
          for (const sv of savedVars) {
            const qty = Math.max(0, Number(sv.onHand ?? sv.available ?? 0));
            const vLabel =
              [sv.colourName, sv.sizeName].filter(Boolean).join(' · ') ||
              sv.variantName ||
              'Standard';
            const bc = String(
              sv.barcode || sv.barcodes?.[0]?.barcode || sv.sku || resolvedSku
            );
            const vPrice = formatRs(
              Number(sv.salePrice || sv.sellingPrice || resolvedPrice),
              currency
            );
            const bars = buildCode128Bars(bc, 100);
            for (let i = 0; i < qty && stickers.length < 12; i++) {
              stickers.push({ label: vLabel, code: bc, price: vPrice, bars });
            }
            if (stickers.length >= 12) break;
          }
        }
        // If saved with 0 opening stock, still display the generated Code 128 variant barcode labels (up to 12)
        if (stickers.length === 0) {
          for (const sv of savedVars.slice(0, 12)) {
            const vLabel =
              [sv.colourName, sv.sizeName].filter(Boolean).join(' · ') ||
              sv.variantName ||
              'Standard';
            const bc = String(
              sv.barcode || sv.barcodes?.[0]?.barcode || sv.sku || resolvedSku
            );
            const vPrice = formatRs(
              Number(sv.salePrice || sv.sellingPrice || resolvedPrice),
              currency
            );
            stickers.push({
              label: vLabel,
              code: bc,
              price: vPrice,
              bars: buildCode128Bars(bc, 100),
            });
          }
        }
      } else {
        for (const v of variants.slice(0, 12)) {
          const vLabel = [v.colourName, v.sizeName].filter(Boolean).join(' · ') || 'Standard';
          const bc = String(v.barcode || resolvedSku);
          stickers.push({
            label: vLabel,
            code: bc,
            price: formatRs(resolvedPrice, currency),
            bars: buildCode128Bars(bc, 100),
          });
        }
      }
    }

    const totalSavedUnits =
      savedVars.length > 0
        ? savedVars.reduce((sum, sv) => sum + Math.max(0, Number(sv.onHand ?? sv.available ?? 0)), 0)
        : matrixTotals.total;
    const totalPendingCount = barcodeMode === 'zyro' ? totalSavedUnits : 0;

    setSavedResult({
      id: created.id,
      labelBatchId,
      name: resolvedName,
      sku: resolvedSku,
      categoryLabel: currentCat.label,
      isCare,
      barcodeMode,
      totalUnits: totalSavedUnits,
      variantCount: savedVars.length || variants.length,
      labelCount: totalPendingCount,
      unitWord: unitPlural,
      sellingPrice: sp,
      hasLabels: barcodeMode === 'zyro' && stickers.length > 0,
      stickers,
    });
  };

  const goBackToStock = () => {
    if (onNavigate) onNavigate('inv');
    else window.location.href = '/inventory';
  };

  const goToLabels = (batchId?: string | null, productId?: string | null) => {
    try {
      if (batchId) {
        sessionStorage.setItem('zyro.labels.handoffBatchId', batchId);
        sessionStorage.removeItem('zyro.labels.handoffProductId');
      } else if (productId) {
        sessionStorage.setItem('zyro.labels.handoffProductId', productId);
        sessionStorage.removeItem('zyro.labels.handoffBatchId');
      }
    } catch {
      // ignore storage errors
    }
    if (onNavigate) onNavigate('labels');
    else window.location.href = '/labels';
  };

  const activePresets = useMemo(() => {
    const builtins = BUILTIN_SIZE_PRESETS[sizeSystem] || [];
    const customFromDb = sizeSets
      .filter((s) => s.productType === 'shoe' && (s.sizeSystem || 'EU').toUpperCase() === sizeSystem)
      .map((s) => ({ label: s.name, sizes: s.sizes }));
    return [...builtins, ...customFromDb];
  }, [sizeSystem, sizeSets]);

  const gridCols = `minmax(120px, 1.3fr) repeat(${Math.max(1, selectedSizes.length)}, minmax(60px, 1fr)) 68px`;
  const gridMinW = 190 + selectedSizes.length * 64;

  return (
    <div
      className="zyro-item-editor"
      style={{
        width: '100%',
        height: '100%',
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
      {/* ===================== HEADER ===================== */}
      <header
        style={{
          flex: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
          padding: `14px ${padX}px 12px`,
          background: '#F1E4D1',
          borderBottom: '1px solid #E9E1D5',
        }}
      >
        <button
          type="button"
          onClick={goBackToStock}
          style={{
            height: '40px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            border: 0,
            background: 'transparent',
            color: '#2E46A0',
            fontSize: '14px',
            fontWeight: 500,
            padding: '0 4px',
            cursor: 'pointer',
          }}
        >
          <ChevronLeft size={18} aria-hidden="true" />
          <span>Stock</span>
        </button>

        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 600, lineHeight: 1.15, color: '#162660' }}>
            Add new article
          </h1>
          <span style={{ fontSize: '13px', color: '#5B6585', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {shopName} · {currentCat.label}
          </span>
        </span>
      </header>

      {/* ===================== SAVED CONFIRMATION VIEW ===================== */}
      {savedResult ? (
        <main style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: `24px ${padX}px` }}>
          <div
            style={{
              maxWidth: '1120px',
              marginInline: 'auto',
              display: 'grid',
              gridTemplateColumns: twoCol ? 'minmax(0, 1fr) minmax(0, 1.1fr)' : 'minmax(0, 1fr)',
              gap: '24px',
              alignItems: 'start',
            }}
          >
            {/* Left column: Saved banner, 4-row summary, and actions */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                role="status"
                style={{
                  display: 'flex',
                  gap: '14px',
                  alignItems: 'center',
                  padding: '18px',
                  borderRadius: '18px',
                  background: '#E8F6EE',
                  color: '#14532D',
                }}
              >
                <span
                  style={{
                    width: '52px',
                    height: '52px',
                    flex: 'none',
                    borderRadius: '999px',
                    background: '#14532D',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <CheckCircle2 size={26} />
                </span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0 }}>
                  <span style={{ fontSize: '21px', fontWeight: 700, lineHeight: 1.2 }}>
                    {savedResult.name} is saved
                  </span>
                  <span className="num" style={{ fontSize: '14px' }}>
                    {savedResult.totalUnits} {savedResult.unitWord} in stock
                    {savedResult.labelCount > 0
                      ? ` · ${savedResult.labelCount} stickers pending`
                      : savedResult.hasLabels
                        ? ` · ${savedResult.variantCount} barcodes generated`
                        : ''}
                  </span>
                </span>
              </div>

              {/* 4-row summary list matching reference HTML */}
              <ul
                style={{
                  margin: 0,
                  padding: 0,
                  listStyle: 'none',
                  background: '#FFFFFF',
                  border: '1px solid #E9E1D5',
                  borderRadius: '18px',
                  overflow: 'hidden',
                }}
              >
                {[
                  { k: 'Category', v: savedResult.categoryLabel },
                  { k: 'Article number', v: savedResult.sku },
                  {
                    k: savedResult.isCare ? 'Stock' : 'Sizes and colours',
                    v: savedResult.isCare
                      ? `${savedResult.totalUnits} ${savedResult.unitWord}`
                      : `${savedResult.variantCount} · ${savedResult.totalUnits} ${savedResult.unitWord}`,
                  },
                  {
                    k: 'Barcodes',
                    v:
                      savedResult.barcodeMode === 'existing'
                        ? 'Uses the barcode on the pack'
                        : `${savedResult.variantCount} variant identit${savedResult.variantCount === 1 ? 'y' : 'ies'}`,
                  },
                ].map((r, i, arr) => (
                  <li
                    key={r.k}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '12px 16px',
                      borderBottom: i === arr.length - 1 ? 'none' : '1px solid #F6F0E7',
                      fontSize: '14px',
                    }}
                  >
                    <span style={{ color: '#5B6585' }}>{r.k}</span>
                    <span className="num" style={{ fontWeight: 700, textAlign: 'right' }}>
                      {r.v}
                    </span>
                  </li>
                ))}
              </ul>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {savedResult.hasLabels && (
                  <>
                    <button
                      type="button"
                      className="bk"
                      onClick={() => goToLabels(savedResult.labelBatchId, savedResult.id)}
                      style={{
                        height: '52px',
                        border: 0,
                        borderRadius: '14px',
                        background: '#162660',
                        color: '#FFFFFF',
                        fontSize: '16px',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        cursor: 'pointer',
                      }}
                    >
                      <Download size={19} aria-hidden="true" />
                      {savedResult.labelCount > 0
                        ? `Review ${savedResult.labelCount} labels`
                        : `Review ${savedResult.stickers.length} variant labels`}
                    </button>
                    <button
                      type="button"
                      className="bs"
                      onClick={() => goToLabels(savedResult.labelBatchId, savedResult.id)}
                      style={{
                        height: '48px',
                        border: '1px solid #D9CFC0',
                        borderRadius: '14px',
                        background: '#FFFFFF',
                        color: '#162660',
                        fontSize: '15px',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        cursor: 'pointer',
                      }}
                    >
                      <Printer size={18} aria-hidden="true" />
                      Open label workspace
                    </button>
                  </>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    className="bs"
                    onClick={resetForAnother}
                    style={{
                      height: '48px',
                      border: '1px solid #D9CFC0',
                      borderRadius: '14px',
                      background: '#FFFFFF',
                      color: '#162660',
                      fontSize: '14px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Add another in {savedResult.categoryLabel}
                  </button>
                  <button
                    type="button"
                    className="bs"
                    onClick={goBackToStock}
                    style={{
                      height: '48px',
                      border: '1px solid #D9CFC0',
                      borderRadius: '14px',
                      background: '#FFFFFF',
                      color: '#162660',
                      fontSize: '14px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    See it in stock
                  </button>
                </div>
              </div>
            </div>

            {/* Right column: Labels to stick on (4-col sheet preview with real Code 128 bars) */}
            <section
              aria-labelledby="ie-sheet"
              style={{
                background: '#FFFFFF',
                border: '1px solid #E9E1D5',
                borderRadius: '18px',
                padding: '18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                <h2 id="ie-sheet" style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>
                  {savedResult.hasLabels ? 'Labels to stick on' : 'Nothing to label'}
                </h2>
                {savedResult.hasLabels && (
                  <span className="num" style={{ fontSize: '13px', color: '#5B6585' }}>
                    {savedResult.labelCount > 0
                      ? `${savedResult.stickers.length} of ${savedResult.labelCount} pending · Code 128`
                      : `${savedResult.stickers.length} variant barcode${savedResult.stickers.length === 1 ? '' : 's'} · Code 128`}
                  </span>
                )}
              </div>

              {savedResult.hasLabels && (
                <div
                  aria-label="Label sheet preview"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: w <= 560 ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))',
                    gap: '6px',
                    padding: '12px',
                    borderRadius: '12px',
                    background: '#F6F0E7',
                  }}
                >
                  {savedResult.stickers.map((l, idx) => (
                    <span
                      key={idx}
                      style={{
                        borderRadius: '6px',
                        background: '#FFFFFF',
                        padding: '6px 6px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '2px',
                        minWidth: 0,
                        border: '1px solid #EAE2D6',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 700,
                          color: '#162660',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {l.label}
                      </span>
                      <svg
                        width="100%"
                        height="22"
                        viewBox="0 0 100 22"
                        preserveAspectRatio="none"
                        aria-hidden="true"
                      >
                        {l.bars.map((b, bi) => (
                          <rect key={bi} x={b.x} y={0} width={b.w} height={22} fill="#111111" />
                        ))}
                      </svg>
                      <span
                        className="mono"
                        style={{
                          fontSize: '9.5px',
                          color: '#5B6585',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {l.code}
                      </span>
                      <span className="num" style={{ fontSize: '12px', fontWeight: 700, color: '#162660' }}>
                        {l.price}
                      </span>
                    </span>
                  ))}
                </div>
              )}

              <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.5, color: '#454F70' }}>
                {savedResult.barcodeMode === 'existing'
                  ? 'These items already carry the supplier barcode. Scan the box at the counter to find this item.'
                  : savedResult.labelCount > 0
                    ? 'One label per piece with its size, colour and price. Stick it on before the piece goes to the shelf, so a scan at the counter finds the exact one.'
                    : 'Unique Code 128 barcodes have been generated for every variant. Add opening stock or open the Labels workspace any time to print stickers.'}
              </p>
            </section>
          </div>
        </main>
      ) : (
        <>
          {/* ===================== MAIN 2-COLUMN FORM ===================== */}
          <main style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: `18px ${padX}px 24px` }}>
            {loading ? (
              <div
                style={{
                  maxWidth: '1140px',
                  marginInline: 'auto',
                  background: '#FFFFFF',
                  border: '1px solid #E9E1D5',
                  borderRadius: '18px',
                  padding: '20px',
                  color: '#5B6585',
                }}
              >
                Loading categories and size runs…
              </div>
            ) : (
              <div
                style={{
                  maxWidth: '1140px',
                  marginInline: 'auto',
                  display: 'grid',
                  gridTemplateColumns: twoCol ? 'minmax(0, 1fr) 320px' : 'minmax(0, 1fr)',
                  gap: '18px',
                  alignItems: 'start',
                }}
              >
                {/* LEFT COLUMN: 3 numbered cards */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
                  {errorMsg && (
                    <div
                      role="alert"
                      style={{
                        background: '#FDF0EF',
                        border: '1px solid #F2C4BE',
                        color: '#B42318',
                        borderRadius: '14px',
                        padding: '12px 14px',
                        fontSize: '13px',
                        fontWeight: 500,
                      }}
                    >
                      {errorMsg}
                    </div>
                  )}

                  {/* -------- 1 · Category -------- */}
                  <section
                    aria-labelledby="ie-s1"
                    style={{
                      background: '#FFFFFF',
                      border: '1px solid #E9E1D5',
                      borderRadius: '18px',
                      padding: '18px 20px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
                      <h2 id="ie-s1" style={{ margin: 0, flex: 1, fontSize: '16px', fontWeight: 600 }}>
                        <span className="num" style={{ color: '#2E46A0' }}>
                          1
                        </span>{' '}
                        · Category
                      </h2>
                      <button
                        type="button"
                        onClick={() => setNewCatOpen(true)}
                        style={{
                          border: 0,
                          background: 'transparent',
                          color: '#2E46A0',
                          fontSize: '13px',
                          fontWeight: 500,
                          cursor: 'pointer',
                        }}
                      >
                        + New category
                      </button>
                    </div>

                    <div
                      role="radiogroup"
                      aria-labelledby="ie-s1"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))',
                        gap: '8px',
                      }}
                    >
                      {CAT_TILES.map((tile) => {
                        const on = catKey === tile.key;
                        return (
                          <button
                            key={tile.key}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => selectCategoryTile(tile)}
                            style={{
                              minHeight: '62px',
                              padding: '8px 10px 8px 8px',
                              border: on ? '2px solid #2E46A0' : '1px solid #D9CFC0',
                              borderRadius: '14px',
                              background: on ? '#EEF5FE' : '#FFFFFF',
                              color: '#162660',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              textAlign: 'left',
                              cursor: 'pointer',
                            }}
                          >
                            <span
                              style={{
                                width: '40px',
                                height: '40px',
                                flex: 'none',
                                borderRadius: '10px',
                                background: on ? '#D0E6FD' : '#F6F0E7',
                                color: '#162660',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              {tile.productType === 'shoe' ? (
                                <Footprints size={20} />
                              ) : tile.productType === 'bag' ? (
                                <Briefcase size={20} />
                              ) : (
                                <Sparkles size={20} />
                              )}
                            </span>
                            <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                              <span style={{ fontSize: '14px', fontWeight: 600, lineHeight: 1.2 }}>
                                {tile.label}
                              </span>
                              <span style={{ fontSize: '12px', color: '#5B6585', lineHeight: 1.25 }}>
                                {tile.type}
                              </span>
                            </span>
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => setNewCatOpen(true)}
                        style={{
                          minHeight: '62px',
                          padding: '8px 10px',
                          border: '2px dashed #C8BCAA',
                          borderRadius: '14px',
                          background: '#F8F2E9',
                          color: '#2E46A0',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '8px',
                          fontSize: '14px',
                          fontWeight: 500,
                          cursor: 'pointer',
                        }}
                      >
                        <Plus size={18} aria-hidden="true" />
                        <span>New category</span>
                      </button>
                    </div>

                    {categoryPaths.length > 0 && (
                      <label style={{ display: 'grid', gap: '5px', fontSize: '13px', fontWeight: 500, color: '#454F70' }}>
                        Custom category (optional)
                        <select
                          value={customCategoryId}
                          onChange={(e) => setCustomCategoryId(e.target.value)}
                          style={{
                            minHeight: '44px',
                            border: '1px solid #D9CFC0',
                            borderRadius: '10px',
                            padding: '8px 10px',
                            color: '#162660',
                            background: '#FFFFFF',
                          }}
                        >
                          <option value="">None (use department only)</option>
                          {categoryPaths.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.fullPath}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <p
                      style={{
                        margin: 0,
                        display: 'flex',
                        gap: '8px',
                        alignItems: 'flex-start',
                        padding: '10px 12px',
                        borderRadius: '12px',
                        background: '#EAF2FD',
                        color: '#24398A',
                        fontSize: '13px',
                        lineHeight: 1.45,
                      }}
                    >
                      <Info size={16} style={{ flex: 'none', marginTop: '2px' }} aria-hidden="true" />
                      <span>{currentCat.note}</span>
                    </p>
                  </section>

                  {/* -------- 2 · Name and price -------- */}
                  <section
                    aria-labelledby="ie-s2"
                    style={{
                      background: '#FFFFFF',
                      border: '1px solid #E9E1D5',
                      borderRadius: '18px',
                      padding: '18px 20px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '14px',
                    }}
                  >
                    <h2 id="ie-s2" style={{ margin: 0, fontSize: '16px', fontWeight: 600 }}>
                      <span className="num" style={{ color: '#2E46A0' }}>
                        2
                      </span>{' '}
                      · Name and price
                    </h2>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <label htmlFor="ie-name" style={{ fontSize: '13px', fontWeight: 500, color: '#454F70' }}>
                        Item name
                      </label>
                      <div
                        className="field"
                        style={{
                          height: '48px',
                          display: 'flex',
                          alignItems: 'center',
                          border: '1px solid #8A8276',
                          borderRadius: '12px',
                          padding: '0 14px',
                          background: '#FFFFFF',
                        }}
                      >
                        <input
                          id="ie-name"
                          autoComplete="off"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder={
                            isShoe
                              ? 'e.g. Oxford Leather Loafer'
                              : isBag
                                ? 'e.g. Quilted Crossbody Tote'
                                : 'e.g. Neutral Cream Polish 75ml'
                          }
                          style={{
                            flex: 1,
                            minWidth: 0,
                            border: 0,
                            outline: 0,
                            background: 'transparent',
                            fontSize: '16px',
                            fontWeight: 500,
                          }}
                        />
                      </div>
                      <span className="mono" style={{ fontSize: '12px', color: '#5B6585' }}>
                        Code preview: {previewSku}
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxWidth: '280px' }}>
                      <label htmlFor="ie-art" style={{ fontSize: '13px', fontWeight: 500, color: '#454F70' }}>
                        Article number
                      </label>
                      <div
                        className="field"
                        style={{
                          height: '46px',
                          display: 'flex',
                          alignItems: 'center',
                          border: '1px solid #8A8276',
                          borderRadius: '12px',
                          padding: '0 14px',
                          background: '#FFFFFF',
                        }}
                      >
                        <input
                          id="ie-art"
                          autoComplete="off"
                          value={artNo}
                          onChange={(e) => setArtNo(e.target.value)}
                          placeholder="Auto-generated if blank"
                          className="mono"
                          style={{
                            flex: 1,
                            minWidth: 0,
                            border: 0,
                            outline: 0,
                            background: 'transparent',
                            fontSize: '15px',
                            fontWeight: 500,
                          }}
                        />
                      </div>
                      <span style={{ fontSize: '12px', color: '#5B6585' }}>
                        Optional · enter the number on the box or leave blank
                      </span>
                    </div>

                    {/* Collapsible M11 Product profile */}
                    <div className="m11-editor-profile">
                      <button
                        type="button"
                        className="m11-editor-toggle"
                        aria-expanded={profileOpen}
                        onClick={() => setProfileOpen((v) => !v)}
                        style={{ fontWeight: 500 }}
                      >
                        Product profile · optional
                      </button>
                      {profileOpen && (
                        <div className="m11-field-grid">
                          {m11FieldsFor(catKey).map(([fieldKey, label, opts]) => (
                            <label key={fieldKey}>
                              {label}
                              {opts ? (
                                <select
                                  aria-label={label}
                                  value={retailProfile[fieldKey] || ''}
                                  onChange={(e) =>
                                    setRetailProfile((prev) => ({ ...prev, [fieldKey]: e.target.value }))
                                  }
                                >
                                  <option value="">Optional</option>
                                  {opts.map((o) => (
                                    <option key={o} value={o}>
                                      {o}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  aria-label={label}
                                  value={retailProfile[fieldKey] || ''}
                                  onChange={(e) =>
                                    setRetailProfile((prev) => ({ ...prev, [fieldKey]: e.target.value }))
                                  }
                                  maxLength={80}
                                  placeholder="Optional"
                                />
                              )}
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Money inputs */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                        gap: '12px',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', minWidth: 0 }}>
                        <label htmlFor="ie-sell" style={{ fontSize: '13px', fontWeight: 500, color: '#454F70' }}>
                          Selling price
                        </label>
                        <div
                          className="field"
                          style={{
                            height: '48px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            border: '1px solid #8A8276',
                            borderRadius: '12px',
                            padding: '0 12px',
                            background: '#FFFFFF',
                          }}
                        >
                          <span style={{ fontWeight: 500, color: '#5B6585' }}>Rs</span>
                          <input
                            id="ie-sell"
                            inputMode="decimal"
                            autoComplete="off"
                            value={sellingPrice}
                            onChange={(e) => setSellingPrice(e.target.value)}
                            placeholder="4500"
                            className="num"
                            style={{
                              flex: 1,
                              minWidth: 0,
                              border: 0,
                              outline: 0,
                              background: 'transparent',
                              fontSize: '16px',
                              fontWeight: 600,
                            }}
                          />
                          <span style={{ fontSize: '12px', color: '#5B6585', whiteSpace: 'nowrap' }}>
                            / {unitSingle}
                          </span>
                        </div>
                        <span style={{ fontSize: '12px', color: '#5B6585' }}>Shown on barcode stickers &amp; Sell</span>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', minWidth: 0 }}>
                        <label htmlFor="ie-cost" style={{ fontSize: '13px', fontWeight: 500, color: '#454F70' }}>
                          Cost price (optional)
                        </label>
                        <div
                          className="field"
                          style={{
                            height: '48px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            border: '1px solid #8A8276',
                            borderRadius: '12px',
                            padding: '0 12px',
                            background: '#FFFFFF',
                          }}
                        >
                          <span style={{ fontWeight: 500, color: '#5B6585' }}>Rs</span>
                          <input
                            id="ie-cost"
                            inputMode="decimal"
                            autoComplete="off"
                            value={costPrice}
                            onChange={(e) => setCostPrice(e.target.value)}
                            placeholder="2400"
                            className="num"
                            style={{
                              flex: 1,
                              minWidth: 0,
                              border: 0,
                              outline: 0,
                              background: 'transparent',
                              fontSize: '16px',
                              fontWeight: 600,
                            }}
                          />
                          <span style={{ fontSize: '12px', color: '#5B6585', whiteSpace: 'nowrap' }}>
                            / {unitSingle}
                          </span>
                        </div>
                        <span style={{ fontSize: '12px', color: '#5B6585' }}>Used for valuation &amp; margin</span>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', minWidth: 0 }}>
                        <label htmlFor="ie-sale" style={{ fontSize: '13px', fontWeight: 500, color: '#454F70' }}>
                          Offer price (optional)
                        </label>
                        <div
                          className="field"
                          style={{
                            height: '48px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            border: '1px solid #8A8276',
                            borderRadius: '12px',
                            padding: '0 12px',
                            background: '#FFFFFF',
                          }}
                        >
                          <span style={{ fontWeight: 500, color: '#5B6585' }}>Rs</span>
                          <input
                            id="ie-sale"
                            inputMode="decimal"
                            autoComplete="off"
                            value={salePrice}
                            onChange={(e) => setSalePrice(e.target.value)}
                            placeholder="Optional"
                            className="num"
                            style={{
                              flex: 1,
                              minWidth: 0,
                              border: 0,
                              outline: 0,
                              background: 'transparent',
                              fontSize: '16px',
                              fontWeight: 600,
                            }}
                          />
                        </div>
                        <span style={{ fontSize: '12px', color: '#5B6585' }}>Leave blank for regular price</span>
                      </div>
                    </div>

                    {profitInfo && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          fontSize: '13px',
                          color: profitInfo.positive ? '#14532D' : '#6B4E00',
                        }}
                      >
                        <span
                          className="num"
                          style={{
                            height: '26px',
                            padding: '0 10px',
                            borderRadius: '999px',
                            background: profitInfo.positive ? '#E8F6EE' : '#FFF3C4',
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                          }}
                        >
                          {formatRs(profitInfo.profit, currency)} / {unitSingle} ({profitInfo.pct}%)
                        </span>
                        <span>
                          {profitInfo.positive
                            ? 'Estimated gross margin at regular selling price'
                            : 'Cost is equal to or higher than selling price'}
                        </span>
                      </div>
                    )}
                  </section>

                  {/* -------- 3 · Colours, sizes & opening stock -------- */}
                  <section
                    aria-labelledby="ie-s3"
                    style={{
                      background: '#FFFFFF',
                      border: '1px solid #E9E1D5',
                      borderRadius: '18px',
                      padding: '18px 20px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '16px',
                    }}
                  >
                    <h2 id="ie-s3" style={{ margin: 0, fontSize: '16px', fontWeight: 600 }}>
                      <span className="num" style={{ color: '#2E46A0' }}>
                        3
                      </span>{' '}
                      · {isCare ? 'Opening stock' : 'Colours, sizes and opening stock'}
                    </h2>

                    {isCare ? (
                      <div style={{ display: 'flex', alignItems: 'flex-end', gap: '14px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <label htmlFor="ie-qty" style={{ fontSize: '13px', fontWeight: 500, color: '#454F70' }}>
                            Opening stock
                          </label>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <button
                              type="button"
                              className="bs"
                              aria-label="One less"
                              onClick={() => setSingleQty(String(Math.max(0, (Number(singleQty) || 0) - 1)))}
                              style={{
                                width: '44px',
                                height: '46px',
                                border: '1px solid #D9CFC0',
                                borderRadius: '12px',
                                background: '#FFFFFF',
                                fontSize: '20px',
                              }}
                            >
                              −
                            </button>
                            <span
                              className="field"
                              style={{
                                width: '110px',
                                height: '46px',
                                display: 'flex',
                                alignItems: 'center',
                                border: '1px solid #8A8276',
                                borderRadius: '12px',
                                padding: '0 10px',
                              }}
                            >
                              <input
                                id="ie-qty"
                                inputMode="numeric"
                                autoComplete="off"
                                value={singleQty}
                                onChange={(e) => setSingleQty(e.target.value)}
                                className="num"
                                style={{
                                  width: '100%',
                                  border: 0,
                                  outline: 0,
                                  background: 'transparent',
                                  fontSize: '17px',
                                  fontWeight: 600,
                                  textAlign: 'center',
                                }}
                              />
                            </span>
                            <button
                              type="button"
                              className="bs"
                              aria-label="One more"
                              onClick={() => setSingleQty(String((Number(singleQty) || 0) + 1))}
                              style={{
                                width: '44px',
                                height: '46px',
                                border: '1px solid #D9CFC0',
                                borderRadius: '12px',
                                background: '#FFFFFF',
                                fontSize: '20px',
                              }}
                            >
                              +
                            </button>
                            <span style={{ fontSize: '14px', color: '#5B6585' }}>pieces</span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1, minWidth: '180px' }}>
                          <label htmlFor="ie-ps" style={{ fontSize: '13px', fontWeight: 500, color: '#454F70' }}>
                            Pack / volume label
                          </label>
                          <div
                            className="field"
                            style={{
                              height: '46px',
                              display: 'flex',
                              alignItems: 'center',
                              border: '1px solid #8A8276',
                              borderRadius: '12px',
                              padding: '0 12px',
                            }}
                          >
                            <input
                              id="ie-ps"
                              autoComplete="off"
                              value={packLabel}
                              onChange={(e) => setPackLabel(e.target.value)}
                              placeholder="e.g. 75ml Tin"
                              style={{
                                flex: 1,
                                minWidth: 0,
                                border: 0,
                                outline: 0,
                                background: 'transparent',
                                fontSize: '15px',
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Colours palette */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
                            <span id="ie-fcol" style={{ flex: 1, fontSize: '13px', fontWeight: 500, color: '#454F70' }}>
                              Colours · tap to pick
                            </span>
                            <span className="num" style={{ fontSize: '12px', color: '#5B6585' }}>
                              {selectedColors.length} selected
                            </span>
                          </div>

                          <div
                            role="group"
                            aria-labelledby="ie-fcol"
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))',
                              gap: '6px',
                            }}
                          >
                            {palette.map((c) => {
                              const on = selectedColors.includes(c.name);
                              return (
                                <button
                                  key={c.name}
                                  type="button"
                                  aria-pressed={on}
                                  onClick={() => toggleColor(c.name)}
                                  style={{
                                    height: '42px',
                                    padding: '0 8px',
                                    border: on ? '2px solid #2E46A0' : '1px solid #D9CFC0',
                                    borderRadius: '12px',
                                    background: on ? '#EEF5FE' : '#FFFFFF',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    fontSize: '13px',
                                    fontWeight: on ? 600 : 500,
                                    textAlign: 'left',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <span
                                    style={{
                                      width: '20px',
                                      height: '20px',
                                      flex: 'none',
                                      borderRadius: '999px',
                                      background: c.sw,
                                      boxShadow: 'inset 0 0 0 1px rgba(22,38,96,.25)',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      color: c.light ? '#162660' : '#FFFFFF',
                                    }}
                                  >
                                    {on && <Check size={12} strokeWidth={3} />}
                                  </span>
                                  <span style={{ minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {c.name}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Your own colour bar */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              flexWrap: 'wrap',
                              padding: '10px',
                              borderRadius: '12px',
                              background: '#F8F2E9',
                            }}
                          >
                            <span style={{ fontSize: '13px', fontWeight: 500, color: '#454F70' }}>
                              Your own colour
                            </span>
                            <span
                              className="field"
                              style={{
                                height: '40px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                border: '1px solid #8A8276',
                                borderRadius: '10px',
                                padding: '0 10px',
                                background: '#FFFFFF',
                              }}
                            >
                              <input
                                id="ie-oc"
                                autoComplete="off"
                                value={ownColorName}
                                onChange={(e) => setOwnColorName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddOwnColor();
                                  }
                                }}
                                placeholder="e.g. Dark Wine"
                                style={{
                                  width: '120px',
                                  border: 0,
                                  outline: 0,
                                  background: 'transparent',
                                  fontSize: '14px',
                                }}
                              />
                            </span>
                            <span role="radiogroup" aria-label="Shade" style={{ display: 'flex', gap: '4px' }}>
                              {CUSTOM_SHADES.map((sh) => {
                                const on = ownColorHex === sh.hex;
                                return (
                                  <button
                                    key={sh.name}
                                    type="button"
                                    role="radio"
                                    aria-checked={on}
                                    aria-label={sh.name}
                                    onClick={() => setOwnColorHex(sh.hex)}
                                    style={{
                                      width: '26px',
                                      height: '26px',
                                      border: 0,
                                      borderRadius: '999px',
                                      background: sh.hex,
                                      boxShadow: on
                                        ? '0 0 0 2px #FFFFFF, 0 0 0 4px #2E46A0'
                                        : 'inset 0 0 0 1px rgba(22,38,96,.25)',
                                    }}
                                  />
                                );
                              })}
                            </span>
                            <button
                              type="button"
                              className="bs"
                              disabled={!ownColorName.trim()}
                              onClick={handleAddOwnColor}
                              style={{
                                height: '40px',
                                padding: '0 12px',
                                border: '1px solid #D9CFC0',
                                borderRadius: '10px',
                                background: '#FFFFFF',
                                fontSize: '13px',
                                fontWeight: 500,
                              }}
                            >
                              Add colour
                            </button>
                          </div>
                        </div>

                        {/* Sizes */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                            <span id="ie-fsz" style={{ flex: 1, fontSize: '13px', fontWeight: 500, color: '#454F70' }}>
                              Sizes · {selectedSizes.length} selected ({isBag ? 'BAG' : sizeSystem})
                            </span>
                            {isShoe && (
                              <span
                                role="radiogroup"
                                aria-label="Size system"
                                style={{ display: 'flex', gap: '2px', padding: '3px', borderRadius: '10px', background: '#ECE4D8' }}
                              >
                                {(['EU', 'UK'] as const).map((sys) => {
                                  const on = sizeSystem === sys;
                                  return (
                                    <button
                                      key={sys}
                                      type="button"
                                      role="radio"
                                      aria-checked={on}
                                      onClick={() => {
                                        setSizeSystem(sys);
                                        const firstPreset = BUILTIN_SIZE_PRESETS[sys][0];
                                        if (firstPreset) setSelectedSizes(firstPreset.sizes);
                                      }}
                                      style={{
                                        height: '34px',
                                        padding: '0 14px',
                                        border: 0,
                                        borderRadius: '8px',
                                        background: on ? '#FFFFFF' : 'transparent',
                                        color: '#162660',
                                        boxShadow: on ? '0 1px 2px #16266018' : 'none',
                                        fontSize: '13px',
                                        fontWeight: on ? 600 : 500,
                                      }}
                                    >
                                      {sys}
                                    </button>
                                  );
                                })}
                              </span>
                            )}
                          </div>

                          {/* Size presets */}
                          {isShoe ? (
                            <div role="group" aria-label="Size range" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              {activePresets.map((pr) => {
                                const on = pr.sizes.join(',') === selectedSizes.join(',');
                                return (
                                  <button
                                    key={pr.label}
                                    type="button"
                                    className="opt"
                                    aria-pressed={on}
                                    onClick={() => {
                                      setSelectedSizes(pr.sizes);
                                      setSizeMsg(`Applied ${pr.label} (${pr.sizes.length} sizes).`);
                                    }}
                                    style={{
                                      height: '36px',
                                      padding: '0 12px',
                                      border: on ? '1.5px solid #2E46A0' : '1px solid #D9CFC0',
                                      borderRadius: '999px',
                                      background: on ? '#EEF5FE' : '#FFFFFF',
                                      fontSize: '13px',
                                      fontWeight: on ? 600 : 500,
                                    }}
                                  >
                                    {pr.label}
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <div role="group" aria-label="Bag size presets" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              {[
                                { label: 'One Size', sizes: ['One Size'] },
                                { label: 'Small / Medium / Large', sizes: ['Small', 'Medium', 'Large'] },
                              ].map((pr) => {
                                const on = pr.sizes.join(',') === selectedSizes.join(',');
                                return (
                                  <button
                                    key={pr.label}
                                    type="button"
                                    className="opt"
                                    aria-pressed={on}
                                    onClick={() => setSelectedSizes(pr.sizes)}
                                    style={{
                                      height: '36px',
                                      padding: '0 12px',
                                      border: on ? '1.5px solid #2E46A0' : '1px solid #D9CFC0',
                                      borderRadius: '999px',
                                      background: on ? '#EEF5FE' : '#FFFFFF',
                                      fontSize: '13px',
                                      fontWeight: on ? 600 : 500,
                                    }}
                                  >
                                    {pr.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* Selected size chips + Add size input */}
                          <div
                            role="group"
                            aria-labelledby="ie-fsz"
                            style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}
                          >
                            {selectedSizes.map((sz) => (
                              <span
                                key={sz}
                                className="num"
                                style={{
                                  height: '40px',
                                  padding: '0 4px 0 12px',
                                  borderRadius: '10px',
                                  border: '1.5px solid #2E46A0',
                                  background: '#EEF5FE',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  fontSize: '14px',
                                  fontWeight: 600,
                                }}
                              >
                                {sz}
                                <button
                                  type="button"
                                  aria-label={`Remove size ${sz}`}
                                  disabled={selectedSizes.length <= 1}
                                  onClick={() => handleRemoveSize(sz)}
                                  style={{
                                    width: '28px',
                                    height: '28px',
                                    border: 0,
                                    borderRadius: '999px',
                                    background: 'transparent',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  }}
                                >
                                  <X size={13} />
                                </button>
                              </span>
                            ))}

                            <span
                              className="field"
                              style={{
                                height: '40px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                border: '1px dashed #8A8276',
                                borderRadius: '10px',
                                padding: '0 4px 0 10px',
                                background: '#FFFFFF',
                              }}
                            >
                              <input
                                id="ie-asz"
                                autoComplete="off"
                                value={addSizeInput}
                                onChange={(e) => setAddSizeInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddSize();
                                  }
                                }}
                                placeholder="Add size"
                                className="num"
                                style={{
                                  width: '72px',
                                  border: 0,
                                  outline: 0,
                                  background: 'transparent',
                                  fontSize: '14px',
                                  fontWeight: 500,
                                }}
                              />
                              <button
                                type="button"
                                disabled={!addSizeInput.trim()}
                                aria-label="Add this size"
                                onClick={handleAddSize}
                                style={{
                                  width: '30px',
                                  height: '30px',
                                  border: 0,
                                  borderRadius: '8px',
                                  background: '#162660',
                                  color: '#FFFFFF',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Plus size={14} />
                              </button>
                            </span>
                          </div>
                          <span style={{ fontSize: '12px', color: '#5B6585' }}>{sizeMsg}</span>
                        </div>

                        {/* Opening stock matrix (.orba-opening-matrix) */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                            <span style={{ flex: 1, fontSize: '13px', fontWeight: 500, color: '#454F70' }}>
                              Opening stock by colour &amp; size
                            </span>
                            <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#454F70' }}>
                              <label htmlFor="ie-fill">Put</label>
                              <span
                                className="field"
                                style={{
                                  width: '56px',
                                  height: '38px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  border: '1px solid #8A8276',
                                  borderRadius: '9px',
                                  padding: '0 6px',
                                  background: '#FFFFFF',
                                }}
                              >
                                <input
                                  id="ie-fill"
                                  inputMode="numeric"
                                  autoComplete="off"
                                  value={fillVal}
                                  onChange={(e) => setFillVal(e.target.value)}
                                  className="num"
                                  style={{
                                    width: '100%',
                                    border: 0,
                                    outline: 0,
                                    background: 'transparent',
                                    fontSize: '14px',
                                    fontWeight: 600,
                                    textAlign: 'center',
                                  }}
                                />
                              </span>
                              <span>in every box</span>
                              <button
                                type="button"
                                className="bs"
                                onClick={handleApplyFill}
                                style={{
                                  height: '38px',
                                  padding: '0 12px',
                                  border: '1px solid #D9CFC0',
                                  borderRadius: '9px',
                                  background: '#FFFFFF',
                                  fontSize: '13px',
                                  fontWeight: 500,
                                }}
                              >
                                Fill
                              </button>
                            </span>
                          </div>

                          <div
                            className="orba-opening-matrix"
                            role="table"
                            aria-label="Opening stock matrix"
                            tabIndex={0}
                            style={{ border: '1px solid #E9E1D5', borderRadius: '14px', overflow: 'auto' }}
                          >
                            <div
                              role="row"
                              style={{
                                display: 'grid',
                                gridTemplateColumns: gridCols,
                                background: '#F8F2E9',
                                borderBottom: '1px solid #E9E1D5',
                                minWidth: `${gridMinW}px`,
                              }}
                            >
                              <span role="columnheader" style={{ padding: '8px 12px', fontSize: '12px', fontWeight: 600, color: '#5B6585' }}>
                                Colour
                              </span>
                              {selectedSizes.map((sz) => (
                                <span
                                  key={sz}
                                  role="columnheader"
                                  className="num"
                                  style={{ padding: '8px 4px', fontSize: '13px', fontWeight: 600, textAlign: 'center' }}
                                >
                                  {sz}
                                </span>
                              ))}
                              <span
                                role="columnheader"
                                style={{ padding: '8px 12px', fontSize: '12px', fontWeight: 600, color: '#5B6585', textAlign: 'right' }}
                              >
                                Total
                              </span>
                            </div>

                            {selectedColors.map((col) => (
                              <div
                                key={col}
                                role="row"
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: gridCols,
                                  borderBottom: '1px solid #F6F0E7',
                                  alignItems: 'center',
                                  minWidth: `${gridMinW}px`,
                                }}
                              >
                                <span
                                  role="rowheader"
                                  style={{
                                    padding: '6px 12px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    fontSize: '14px',
                                    fontWeight: 500,
                                  }}
                                >
                                  <span
                                    style={{
                                      width: '14px',
                                      height: '14px',
                                      flex: 'none',
                                      borderRadius: '999px',
                                      background: swatchFor(col),
                                      boxShadow: 'inset 0 0 0 1px rgba(22,38,96,.2)',
                                    }}
                                  />
                                  {col}
                                </span>

                                {selectedSizes.map((sz) => {
                                  const key = `${col}||${sz}`;
                                  return (
                                    <span key={sz} role="cell" style={{ padding: '5px 4px', minWidth: 0 }}>
                                      <span
                                        className="field"
                                        style={{
                                          width: '100%',
                                          height: '42px',
                                          display: 'flex',
                                          alignItems: 'center',
                                          border: '1px solid #8A8276',
                                          borderRadius: '10px',
                                          background: '#FFFFFF',
                                        }}
                                      >
                                        <input
                                          size={2}
                                          aria-label={`${col} size ${sz}`}
                                          inputMode="numeric"
                                          autoComplete="off"
                                          placeholder="0"
                                          value={matrixQtys[key] ?? ''}
                                          onChange={(e) =>
                                            setMatrixQtys((prev) => ({ ...prev, [key]: e.target.value }))
                                          }
                                          className="num"
                                          style={{
                                            width: '100%',
                                            border: 0,
                                            outline: 0,
                                            background: 'transparent',
                                            fontSize: '15px',
                                            fontWeight: 600,
                                            textAlign: 'center',
                                            color: '#162660',
                                          }}
                                        />
                                      </span>
                                    </span>
                                  );
                                })}

                                <span
                                  role="cell"
                                  className="num"
                                  style={{ padding: '6px 12px', fontSize: '14px', fontWeight: 600, textAlign: 'right' }}
                                >
                                  {matrixTotals.rowTotals[col] || 0}
                                </span>
                              </div>
                            ))}

                            <div
                              role="row"
                              style={{
                                display: 'grid',
                                gridTemplateColumns: gridCols,
                                background: '#F8F2E9',
                                minWidth: `${gridMinW}px`,
                              }}
                            >
                              <span role="rowheader" style={{ padding: '8px 12px', fontSize: '12px', fontWeight: 600, color: '#5B6585' }}>
                                Total
                              </span>
                              {selectedSizes.map((sz) => (
                                <span
                                  key={sz}
                                  role="cell"
                                  className="num"
                                  style={{ padding: '8px 4px', fontSize: '13px', fontWeight: 600, textAlign: 'center' }}
                                >
                                  {matrixTotals.colTotals[sz] || 0}
                                </span>
                              ))}
                              <span
                                role="cell"
                                className="num"
                                style={{ padding: '8px 12px', fontSize: '14px', fontWeight: 600, textAlign: 'right' }}
                              >
                                {matrixTotals.total}
                              </span>
                            </div>
                          </div>

                          <span style={{ fontSize: '12px', color: '#5B6585', lineHeight: 1.4 }}>
                            Leave boxes at 0 if you want to create the sizes now and receive stock later on a supplier invoice.
                          </span>
                        </div>
                      </>
                    )}
                  </section>
                </div>

                {/* RIGHT COLUMN: Sticky Barcodes & Checklist aside */}
                <aside
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '16px',
                    minWidth: 0,
                    position: twoCol ? 'sticky' : 'static',
                    top: 0,
                  }}
                >
                  {/* Barcodes card */}
                  <section
                    aria-labelledby="ie-bc"
                    style={{
                      background: '#FFFFFF',
                      border: '1px solid #E9E1D5',
                      borderRadius: '18px',
                      padding: '16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <h2 id="ie-bc" style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>
                      Barcodes
                    </h2>
                    <div role="radiogroup" aria-labelledby="ie-bc" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {(
                        [
                          {
                            key: 'zyro',
                            label: 'Generate ZYRO barcodes & labels',
                            sub: 'Creates unique barcodes and queues stickers for opening stock.',
                          },
                          {
                            key: 'existing',
                            label: 'Already have box barcodes',
                            sub: 'Skips pending label stickers; scan or link supplier barcodes later.',
                          },
                        ] as const
                      ).map((o) => {
                        const on = barcodeMode === o.key;
                        return (
                          <button
                            key={o.key}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => setBarcodeMode(o.key)}
                            style={{
                              minHeight: '54px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              padding: '8px 10px',
                              border: on ? '2px solid #2E46A0' : '1px solid #D9CFC0',
                              borderRadius: '12px',
                              background: on ? '#EEF5FE' : '#FFFFFF',
                              textAlign: 'left',
                              cursor: 'pointer',
                            }}
                          >
                            <span
                              style={{
                                width: '18px',
                                height: '18px',
                                flex: 'none',
                                borderRadius: '999px',
                                border: `2px solid ${on ? '#2E46A0' : '#8A8276'}`,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              {on && (
                                <span
                                  style={{
                                    width: '8px',
                                    height: '8px',
                                    borderRadius: '999px',
                                    background: '#2E46A0',
                                  }}
                                />
                              )}
                            </span>
                            <span style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                              <span style={{ fontSize: '13.5px', fontWeight: 600 }}>{o.label}</span>
                              <span style={{ fontSize: '12px', color: '#5B6585', lineHeight: 1.3 }}>{o.sub}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {isCare && barcodeMode === 'existing' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <label htmlFor="ie-mk" style={{ fontSize: '12px', fontWeight: 500, color: '#454F70' }}>
                          Barcode on the pack
                        </label>
                        <div
                          className="field"
                          style={{
                            height: '44px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            border: '1px solid #8A8276',
                            borderRadius: '10px',
                            padding: '0 10px',
                          }}
                        >
                          <Barcode size={18} color="#5B6585" />
                          <input
                            id="ie-mk"
                            autoComplete="off"
                            value={makerBarcode}
                            onChange={(e) => setMakerBarcode(e.target.value)}
                            placeholder="Scan or type barcode"
                            className="mono"
                            style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: 'transparent', fontSize: '14px' }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Live label sticker preview matching reference HTML */}
                    {barcodeMode === 'zyro' && livePreviewLabels.length > 0 && (
                      <div style={{ display: 'flex', gap: '6px', overflow: 'hidden' }}>
                        {livePreviewLabels.map((l, idx) => (
                          <span
                            key={idx}
                            aria-hidden="true"
                            style={{
                              width: '136px',
                              flex: 'none',
                              borderRadius: '9px',
                              border: '1px solid #E9E1D5',
                              padding: '6px 8px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '2px',
                              background: '#FFFFFF',
                            }}
                          >
                            <span
                              style={{
                                fontSize: '12px',
                                fontWeight: 700,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {l.name}
                            </span>
                            <span style={{ fontSize: '12px', color: '#454F70', whiteSpace: 'nowrap' }}>
                              {l.v}
                            </span>
                            <svg width="118" height="24" viewBox="0 0 118 24">
                              {l.bars.map((b, bi) => (
                                <rect key={bi} x={b.x} y={0} width={b.w} height={24} fill="#111111" />
                              ))}
                            </svg>
                            <span style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0 4px' }}>
                              <span className="mono" style={{ fontSize: '11px', color: '#454F70', whiteSpace: 'nowrap' }}>
                                {l.code}
                              </span>
                              <span className="num" style={{ fontSize: '11.5px', fontWeight: 700 }}>
                                {l.price}
                              </span>
                            </span>
                          </span>
                        ))}
                      </div>
                    )}

                    <span style={{ fontSize: '12px', lineHeight: 1.4, color: '#5B6585' }}>
                      {barcodeMode === 'existing'
                        ? 'No labels to print: the pack already has its barcode.'
                        : matrixTotals.total > 0
                          ? `${matrixTotals.total} labels will be ready to print after you save.`
                          : 'Labels are made for each piece you add.'}
                    </span>
                  </section>

                  {/* Checklist summary card */}
                  <section
                    aria-labelledby="ie-chk"
                    style={{
                      background: '#FFFFFF',
                      border: '1px solid #E9E1D5',
                      borderRadius: '18px',
                      padding: '16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <h2 id="ie-chk" style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>
                      Ready to save
                    </h2>
                    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
                      {checklist.map((c, idx) => (
                        <li
                          key={idx}
                          style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '13px', lineHeight: 1.4 }}
                        >
                          <span
                            style={{
                              width: '18px',
                              height: '18px',
                              flex: 'none',
                              borderRadius: '999px',
                              background: c.ok ? '#2F9E63' : '#ECE4D8',
                              color: '#FFFFFF',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              marginTop: '1px',
                            }}
                          >
                            {c.ok && <Check size={11} strokeWidth={3} />}
                          </span>
                          <span style={{ color: c.ok ? '#162660' : '#5B6585' }}>{c.label}</span>
                        </li>
                      ))}
                    </ul>

                    {matrixTotals.total > 0 && Number(sellingPrice) > 0 && (
                      <div
                        style={{
                          marginTop: '4px',
                          padding: '10px 12px',
                          borderRadius: '12px',
                          background: '#F8F2E9',
                          fontSize: '13px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '8px',
                        }}
                      >
                        <span style={{ color: '#5B6585' }}>Opening retail value</span>
                        <b className="num">
                          {formatRs(matrixTotals.total * Number(sellingPrice), currency)}
                        </b>
                      </div>
                    )}
                  </section>
                </aside>
              </div>
            )}
          </main>

          {/* ===================== STICKY FOOTER (.orba-item-footer) ===================== */}
          <footer
            className="orba-item-footer"
            style={{
              flex: 'none',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: `12px ${padX}px`,
              background: '#FFFFFF',
              borderTop: '1px solid #E9E1D5',
            }}
          >
            <span
              className="num"
              role="status"
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: '14px',
                color: canSave ? '#14532D' : '#5B6585',
                fontWeight: 500,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {canSave
                ? `${matrixTotals.total} ${unitPlural} across ${matrixTotals.variantCount} variant${matrixTotals.variantCount === 1 ? '' : 's'} · Ready to save`
                : 'Enter article name and selling price to save'}
            </span>

            <button
              type="button"
              className="bs"
              disabled={!canSave}
              onClick={() => void handleSave(true)}
              style={{
                height: '46px',
                padding: '0 16px',
                border: '1px solid #D9CFC0',
                borderRadius: '12px',
                background: '#FFFFFF',
                fontSize: '14px',
                fontWeight: 500,
              }}
            >
              Save and add another
            </button>

            <button
              type="button"
              className="bk"
              disabled={!canSave}
              onClick={() => void handleSave(false)}
              style={{
                height: '46px',
                padding: '0 22px',
                border: 0,
                borderRadius: '12px',
                background: '#162660',
                color: '#FFFFFF',
                fontSize: '15px',
                fontWeight: 600,
              }}
            >
              {saving ? 'Saving…' : 'Save article'}
            </button>
          </footer>
        </>
      )}

      {/* ===================== INLINE NEW CATEGORY DIALOG (#ie-dt) ===================== */}
      {newCatOpen && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <button
            type="button"
            aria-label="Close"
            tabIndex={-1}
            onClick={() => setNewCatOpen(false)}
            style={{ position: 'absolute', inset: 0, border: 0, background: 'rgba(12,20,50,.45)' }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ie-dt"
            style={{
              position: 'relative',
              width: 'min(480px, calc(100vw - 24px))',
              maxHeight: '92%',
              overflow: 'auto',
              background: '#FFFFFF',
              borderRadius: '20px',
              padding: '20px 22px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              boxShadow: '0 24px 64px rgba(12,20,50,.3)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h2 id="ie-dt" style={{ margin: 0, flex: 1, fontSize: '20px', fontWeight: 600 }}>
                New category
              </h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setNewCatOpen(false)}
                style={{
                  width: '40px',
                  height: '40px',
                  border: 0,
                  borderRadius: '999px',
                  background: '#F6F0E7',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label htmlFor="ie-cn" style={{ fontSize: '13px', fontWeight: 500, color: '#454F70' }}>
                Category name
              </label>
              <div
                className="field"
                style={{
                  height: '46px',
                  display: 'flex',
                  alignItems: 'center',
                  border: '1px solid #8A8276',
                  borderRadius: '12px',
                  padding: '0 12px',
                }}
              >
                <input
                  id="ie-cn"
                  autoComplete="off"
                  value={ncName}
                  onChange={(e) => setNcName(e.target.value)}
                  placeholder="e.g. Formal Loafers, Bridal Heels"
                  style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: 'transparent', fontSize: '15px' }}
                />
              </div>
              {ncError && <span style={{ fontSize: '12px', color: '#B42318' }}>{ncError}</span>}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={{ fontSize: '13px', fontWeight: 500, color: '#454F70' }}>Category type</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                {(
                  [
                    ['footwear', 'Footwear'],
                    ['bags', 'Bags'],
                    ['shoe_care', 'Shoe care'],
                  ] as const
                ).map(([k, label]) => {
                  const on = ncType === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setNcType(k)}
                      style={{
                        height: '42px',
                        border: on ? '2px solid #2E46A0' : '1px solid #D9CFC0',
                        borderRadius: '10px',
                        background: on ? '#EEF5FE' : '#FFFFFF',
                        fontSize: '13px',
                        fontWeight: on ? 600 : 500,
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="bs"
                onClick={() => setNewCatOpen(false)}
                style={{
                  height: '44px',
                  padding: '0 16px',
                  border: '1px solid #D9CFC0',
                  borderRadius: '12px',
                  background: '#FFFFFF',
                  fontSize: '14px',
                  fontWeight: 500,
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="bk"
                disabled={ncSaving || ncName.trim().length < 2}
                onClick={() => void handleCreateInlineCategory()}
                style={{
                  height: '44px',
                  padding: '0 18px',
                  border: 0,
                  borderRadius: '12px',
                  background: '#162660',
                  color: '#FFFFFF',
                  fontSize: '14px',
                  fontWeight: 600,
                }}
              >
                {ncSaving ? 'Creating…' : 'Create and use it'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toastText && (
        <div
          role="status"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: '80px',
            zIndex: 30,
            display: 'flex',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              minHeight: '44px',
              display: 'flex',
              alignItems: 'center',
              padding: '0 16px',
              borderRadius: '12px',
              background: '#162660',
              color: '#FFFFFF',
              fontSize: '14px',
              boxShadow: '0 12px 28px rgba(12,20,50,.28)',
            }}
          >
            {toastText}
          </span>
        </div>
      )}
    </div>
  );
}
