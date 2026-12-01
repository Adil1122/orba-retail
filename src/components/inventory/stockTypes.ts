'use client';

export interface StockBarcodeItem {
  id?: string;
  barcode: string;
  barcodeType?: string;
  isPrimary?: boolean;
}

export interface StockVariant {
  id: string;
  productId: string;
  sku: string | null;
  variantName: string;
  colourName: string | null;
  sizeName: string;
  costPrice: number;
  sellingPrice: number;
  salePrice: number | null;
  reorderLevel: number;
  onHand: number;
  reserved: number;
  quarantined: number;
  inTransit: number;
  available: number;
  pendingLabels: number;
  barcode: string | null;
  barcodes: StockBarcodeItem[];
  isLow: boolean;
  isOut: boolean;
  metadata?: Record<string, any>;
}

export interface StockProduct {
  id: string;
  sku: string;
  name: string;
  brand: string | null;
  description: string | null;
  productType: 'shoe' | 'bag' | 'shoe_care';
  department: string;
  categoryId: string | null;
  subcategoryId: string | null;
  categoryPath: string;
  unitOfMeasure: string;
  sizeSystem: string | null;
  sizeRun: string[];
  coreSizes: string[];
  costPrice: number;
  sellingPrice: number;
  salePrice: number | null;
  hasOffer: boolean;
  imageUrl: string | null;
  retailProfile: Record<string, any>;
  isActive: boolean;
  archivedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
  colors: string[];
  sizes: string[];
  variantCount: number;
  totalOnHand: number;
  totalReserved: number;
  totalQuarantined: number;
  totalInTransit: number;
  totalAvailable: number;
  totalPendingLabels: number;
  lowVariantCount: number;
  outVariantCount: number;
  isLow: boolean;
  isOut: boolean;
  variants: StockVariant[];
}

export interface StockCategoryItem {
  id: string;
  parentId: string | null;
  name: string;
  categoryType: string;
  department?: string;
  sortOrder?: number;
  archived?: boolean;
  productCount?: number;
  path?: string;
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

export interface BranchItem {
  id: string;
  name: string;
  code?: string;
  isMain?: boolean;
}

export interface SavedProductNotice {
  productId?: string;
  name: string;
  sku: string;
  total: number;
  unit: string;
  kind: string;
  hasPendingLabels: boolean;
  receiptNumber?: string | null;
}

export const SWATCH_HEX: Record<string, string> = {
  Black: '#1C1D22',
  Brown: '#6B4226',
  Tan: '#C68B59',
  Coffee: '#4B2E1E',
  Camel: '#C19A6B',
  Maroon: '#6E1E2B',
  Navy: '#1D2F5F',
  Grey: '#8A8F99',
  Gray: '#8A8F99',
  White: '#F7F7F5',
  Cream: '#F2E7D3',
  Beige: '#DECDB4',
  Mustard: '#C9962B',
  Gold: '#CFA443',
  Silver: '#C2C7CF',
  Red: '#B92B27',
  Rose: '#D67C8C',
  Pink: '#DF8CA1',
  Olive: '#5E6B3C',
  Green: '#2E6F4E',
  Blue: '#2E5EA8',
  Teal: '#1E6B7B',
  Purple: '#5D3D88',
  Yellow: '#D9A720',
  Orange: '#D46B27',
  Multi: '#8C918E',
};

export function swatchFor(color?: string | null): string {
  if (!color) return '#8C918E';
  const exact = SWATCH_HEX[color];
  if (exact) return exact;
  const key = Object.keys(SWATCH_HEX).find((k) => k.toLowerCase() === color.trim().toLowerCase());
  return key ? SWATCH_HEX[key] : '#8C918E';
}

export function formatRs(amount: number, currency = 'PKR'): string {
  const num = Number(amount || 0);
  const prefix = currency === 'PKR' ? 'Rs ' : `${currency} `;
  return `${prefix}${num.toLocaleString('en-PK')}`;
}

export function productUnitPlural(productType: string): 'pairs' | 'pieces' {
  return productType === 'shoe' ? 'pairs' : 'pieces';
}

export function productCatKey(p: Pick<StockProduct, 'productType' | 'department'>): string {
  if (p.productType === 'bag' || p.department === 'bags') return 'bags';
  if (p.productType === 'shoe_care' || p.department === 'shoe_care') return 'acc';
  if (p.department === 'women' || p.department === 'ladies') return 'women';
  if (p.department === 'kids') return 'kids';
  return 'men';
}

export function deptLabelFor(p: Pick<StockProduct, 'productType' | 'department'>): string {
  const k = productCatKey(p);
  if (k === 'women') return 'Ladies';
  if (k === 'men') return 'Men';
  if (k === 'kids') return 'Kids';
  if (k === 'bags') return 'Bags';
  if (k === 'acc') return 'Shoe care';
  return p.department || 'Men';
}

export function m11FieldsFor(catKey: string): Array<[string, string, string[] | null]> {
  const common: Array<[string, string, string[] | null]> = [
    ['origin', 'Origin', ['Local', 'Imported']],
    ['brand', 'Brand / maker', null],
    ['material', 'Material', null],
    ['season', 'Season', ['All season', 'Summer', 'Winter', 'Eid / Festive', 'Back to school']],
  ];
  if (catKey === 'bags') {
    return [
      ...common,
      ['bagStyle', 'Bag style', ['Handbag', 'Crossbody', 'Tote', 'Clutch', 'Backpack', 'Wallet']],
      ['dimensions', 'Dimensions / capacity', null],
    ];
  }
  if (catKey === 'acc') {
    return [
      ...common,
      ['careType', 'Care type', ['Polish', 'Brush', 'Cleaner', 'Protector spray', 'Insole', 'Laces']],
      ['packagingLabel', 'Pack / volume', null],
    ];
  }
  return [
    ...common,
    ['style', 'Footwear style', ['Formal', 'Loafer', 'Sneaker / Jogger', 'Sandal', 'Chappal', 'Khussa', 'Heel / Pump', 'School', 'Slipper / Slide']],
    ['soleType', 'Sole type', ['TPR', 'PU', 'Rubber', 'Leather', 'EVA', 'PVC']],
  ];
}

export function m11ProfileSummary(profile?: Record<string, any> | null): string {
  if (!profile || typeof profile !== 'object') return 'Optional style, origin, brand & material details';
  const vals = Object.entries(profile)
    .filter(([k, v]) => k !== 'imageUrl' && v !== null && v !== undefined && String(v).trim() !== '')
    .map(([, v]) => String(v).trim());
  return vals.length > 0 ? vals.join(' · ') : 'Optional style, origin, brand & material details';
}

export function buildCategoryPaths(categories: StockCategoryItem[]): Array<StockCategoryItem & { fullPath: string }> {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return categories.map((c) => {
    const parts: string[] = [c.name];
    let cur = c.parentId ? byId.get(c.parentId) : undefined;
    let guard = 0;
    while (cur && guard < 8) {
      parts.unshift(cur.name);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
      guard++;
    }
    return { ...c, fullPath: parts.join(' / ') };
  });
}

export function getProductSizeGaps(p: StockProduct): Array<{ colour: string; size: string }> {
  if (p.productType !== 'shoe' || !p.variants.length) return [];
  const gaps: Array<{ colour: string; size: string }> = [];
  const byColour = new Map<string, StockVariant[]>();
  for (const v of p.variants) {
    const c = v.colourName || 'Default';
    const arr = byColour.get(c) || [];
    arr.push(v);
    byColour.set(c, arr);
  }
  for (const [colour, vars] of byColour.entries()) {
    const colourTotal = vars.reduce((s, v) => s + v.available, 0);
    if (colourTotal <= 0) continue;
    for (const v of vars) {
      if (v.available <= 0) {
        gaps.push({ colour, size: v.sizeName });
      }
    }
  }
  return gaps;
}

export function hasLastUnitVariant(p: StockProduct): boolean {
  return p.variants.some((v) => v.available === 1);
}
