// @ts-nocheck
'use client';

import React from 'react';
import { dcStyle, dcStr, dcLinkClick, dcHref } from '@/lib/dcRuntime';
import {
  ICONS,
  SET,
  STATUS,
  SW,
  TINT,
  artFor,
  beep,
  chip,
  discAmount,
  initials,
  n,
  navigateSection,
  phoneFmt,
} from '@/lib/common';
import {
  sellApi,
  SellBootstrapResponse,
  SellCategory,
  SellCustomer,
  SellHeldBill,
  SellProduct,
  SellVariant,
  CompletedSaleRecord,
} from '@/lib/sellApi';
import {
  printBillInvoiceDirect,
  downloadBillInvoice,
} from '@/lib/sellReceiptPrint';
import { loadRuntimePrintConfig, printersApi } from '@/lib/printersApi';
import { isActivePageId } from '@/lib/activeModules';
import Complete from '@/components/pos/Complete';
import Customer from '@/components/pos/Customer';
import Discount from '@/components/pos/Discount';
import HeldBills from '@/components/pos/HeldBills';
import LineEdit from '@/components/pos/LineEdit';
import Login from '@/features/auth/Login';
import OpenShift from '@/components/pos/OpenShift';
import Returns from '@/components/pos/Returns';
import Shift from '@/components/pos/Shift';
import Tender from '@/components/pos/Tender';

const __G: any = typeof window !== 'undefined' ? window : globalThis;

const DEFAULT_PROPS: Record<string, any> = {
  planned: 'show',
  layout: 'desk',
  w: 0,
  h: 0,
  keyboard: false,
  start: 'register',
  state: 'none',
  offline: false,
  loading: false,
  fbr: 'auto',
};

const LAYOUTS: Record<string, any> = {
  desk: { W: 1280, H: 800, rail: 84, railBtn: 72, railH: 58, bill: 392, cols: 4, head: 76, searchH: 52, imgH: 112, tileH: 206, artS: 100, pad: 20, billHead: 76, compact: false, portrait: false, side: true, showShop: true, scanLabel: 'Scanner ready' },
  laptop: { W: 1366, H: 768, rail: 84, railBtn: 72, railH: 58, bill: 400, cols: 4, head: 72, searchH: 48, imgH: 106, tileH: 198, artS: 94, pad: 20, billHead: 70, compact: true, portrait: false, side: true, showShop: true, scanLabel: 'Scanner ready' },
  tablet: { W: 1024, H: 600, rail: 72, railBtn: 64, railH: 54, bill: 344, cols: 3, head: 64, searchH: 48, imgH: 88, tileH: 178, artS: 78, pad: 16, billHead: 66, compact: true, portrait: false, side: true, showShop: false, scanLabel: 'Ready' },
  portrait: { W: 768, H: 1024, rail: 0, railBtn: 0, railH: 0, bill: 0, cols: 4, head: 72, searchH: 48, imgH: 100, tileH: 194, artS: 90, pad: 16, billHead: 72, compact: false, portrait: true, side: false, showShop: false, scanLabel: 'Ready' },
};

const RAIL = [
  { id: 'home', label: 'Home', d: ICONS.home, href: 'AppCashier.dc.html' },
  { id: 'sell', label: 'Sell', d: ICONS.bag },
  { id: 'bills', label: 'Bills', d: ICONS.bills, href: 'AppBills.dc.html' },
  { id: 'khata', label: 'Khata', d: ICONS.khata },
  { id: 'stock', label: 'Stock', d: ICONS.stock },
  { id: 'orders', label: 'Orders', d: ICONS.orders },
  { id: 'cash', label: 'Cash', d: ICONS.cash },
  { id: 'more', label: 'More', d: ICONS.more },
];

const SHOE_CHART: Record<string, string> = {
  '35': '22.3', '36': '23.0', '37': '23.6', '38': '24.3', '39': '24.6',
  '40': '25.3', '41': '26.0', '42': '26.6', '43': '27.3', '44': '28.0',
  '45': '28.6', '46': '29.3', '6': '24.6', '7': '25.3', '8': '26.0',
  '9': '26.6', '10': '27.3', '11': '28.0', '12': '28.6',
};

interface CartLine {
  key: string;
  variantId: string;
  productId: string;
  productType: string;
  name: string;
  variant: string;
  sku: string;
  price: number;
  qty: number;
  avail: number;
  disc: number;
  note: string;
  imageUrl: string | null;
  colourName: string | null;
}

function makeClientSyncId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'pos-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function tintForProduct(productType?: string) {
  if (productType === 'bag') return TINT.acc || { bg: '#EFE7DA' };
  if (productType === 'shoe_care') return TINT.women || { bg: '#EFECE6' };
  return TINT.foot || { bg: '#EEF2FA' };
}

function artForProduct(productType?: string, colourName?: string | null) {
  const kind = productType === 'bag' ? 'bag' : productType === 'shoe_care' ? 'care' : 'shoe';
  const dummy = {
    kind,
    cat: productType === 'bag' ? 'acc' : productType === 'shoe_care' ? 'women' : 'foot',
    colours: [colourName || 'Navy'],
  };
  return artFor(dummy, 0);
}

function formatVariantLabel(v: SellVariant, productType?: string): string {
  const parts: string[] = [];
  if (v.colourName) parts.push(v.colourName);
  const sz = (v.sizeName || '').trim();
  if (sz && !(productType === 'shoe_care' && /^one size$|^standard$/i.test(sz))) {
    parts.push(sz);
  }
  if (parts.length > 0) return parts.join(' · ');
  return v.variantName || v.sku || 'Standard';
}

function stockBadge(totalAvailable: number) {
  if (totalAvailable <= 0) return { text: 'Sold out', dot: '#B42318', fg: '#B42318' };
  if (totalAvailable <= 3) return { text: 'Low · ' + totalAvailable, dot: '#B54708', fg: '#6B4E00' };
  return { text: totalAvailable + ' left', dot: '#15803D', fg: '#5B6585' };
}

function calcLineTotal(l: CartLine) {
  return Math.max(0, Math.round(l.price * l.qty) - Math.round(l.disc || 0));
}

function isMeaningfulSizeList(product: SellProduct): boolean {
  if (product.productType === 'shoe_care') return false;
  const distinctSizes = Array.from(
    new Set(
      (product.variants || [])
        .map((v) => (v.sizeName || '').trim())
        .filter((s) => s.length > 0)
    )
  );
  if (product.productType === 'shoe') return distinctSizes.length > 0;
  // For bags, only show size picker if there are multiple sizes or non-generic sizes
  if (distinctSizes.length <= 1 && (!distinctSizes[0] || /^(one size|standard|default|os)$/i.test(distinctSizes[0]))) {
    return false;
  }
  return distinctSizes.length > 1;
}

class MainBase extends React.Component<any, any> {
  static defaultProps = DEFAULT_PROPS;
  timers: Record<string, any> = {};
  _mounted = false;
  _searchTimer: any = null;
  _keyHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor(props: any) {
    super(props);
    this.state = {
      screen: 'register',
      loadingData: true,
      loadError: '',
      bootstrap: null as SellBootstrapResponse | null,
      categories: [] as SellCategory[],
      totalSellableProducts: 0,
      products: [] as SellProduct[],
      heldBills: [] as SellHeldBill[],
      cat: 'all',
      query: '',
      billNo: 1001,
      customer: null as SellCustomer | null,
      discount: null as { mode: 'pct' | 'rs'; value: number; reason: string } | null,
      billNote: '',
      noteOpen: false,
      lines: [] as CartLine[],
      activeHeldBillId: null as string | null,
      clientSyncId: null as string | null,
      overlay: null as string | null,
      sheetProductId: null as string | null,
      selColour: null as string | null,
      selVariantId: null as string | null,
      qty: 1,
      chartOpen: false,
      editKey: null as string | null,
      confirmKey: null as string | null,
      unknownCode: '',
      oosInfo: null as { name: string; variant: string; sku: string; avail: number; have: number; productType: string; colourName: string | null; imageUrl: string | null } | null,
      flash: null as { key: string; n: number } | null,
      pulse: null as { key: string; n: number } | null,
      toast: null as { kind: string; text: string; action?: string | null } | null,
      undo: null as { lines: CartLine[]; customer: SellCustomer | null; discount: any } | null,
      sound: true,
      billSheet: false,
      sale: null as CompletedSaleRecord | null,
      lastSale: null as CompletedSaleRecord | null,
      lastSaleHidden: false,
      lastPrintStatus: '',
      favMode: false,
      favIds: [] as string[],
      densityRev: 0,
    };
  }

  componentDidMount() {
    this._mounted = true;
    this.loadInitialData();

    this._keyHandler = (e: KeyboardEvent) => {
      if (this.state.screen !== 'register') return;
      if (e.key === 'Escape' && this.state.overlay) {
        e.preventDefault();
        this.setState({ overlay: null, sheetProductId: null, editKey: null, oosInfo: null });
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        document.getElementById('pos-search')?.focus();
      } else if (e.key === 'F4') {
        e.preventDefault();
        this.setState({ overlay: 'customer' });
      } else if (e.key === 'F6') {
        e.preventDefault();
        if (this.state.lines.length > 0) this.setState({ overlay: 'discount' });
      } else if (e.key === 'F8') {
        e.preventDefault();
        this.handleHoldBill();
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (this.state.lines.length > 0) this.handleCharge();
      }
    };
    window.addEventListener('keydown', this._keyHandler);
  }

  componentWillUnmount() {
    this._mounted = false;
    Object.keys(this.timers).forEach((k) => clearTimeout(this.timers[k]));
    if (this._searchTimer) clearTimeout(this._searchTimer);
    if (this._keyHandler) window.removeEventListener('keydown', this._keyHandler);
  }

  later(name: string, fn: () => void, ms: number) {
    if (this.timers[name]) clearTimeout(this.timers[name]);
    this.timers[name] = setTimeout(fn, ms);
  }

  showToast(kind: string, text: string, action?: string | null, ms?: number) {
    this.setState({ toast: { kind, text, action: action || null } });
    this.later(
      'toast',
      () => {
        if (this._mounted) {
          this.setState((prev: any) => ({
            toast: null,
            undo: action === 'undo' ? null : prev.undo,
          }));
        }
      },
      ms || 2500
    );
  }

  playSound(kind: string) {
    if (this.state.sound) {
      try {
        beep(kind);
      } catch {
        // ignore audio errors
      }
    }
  }

  loadFavs(businessId?: string) {
    if (!businessId || typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('zyro_pos_favs_' + businessId);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  saveFavs(businessId: string | undefined, ids: string[]) {
    if (!businessId || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('zyro_pos_favs_' + businessId, JSON.stringify(ids));
    } catch {
      // ignore storage errors
    }
  }

  async loadInitialData() {
    this.setState({ loadingData: true, loadError: '' });
    try {
      void loadRuntimePrintConfig();
      const [boot, catRes, prodRes, heldRes] = await Promise.all([
        sellApi.getBootstrap(),
        sellApi.listCategories(),
        sellApi.listProducts({ limit: 250 }),
        sellApi.listHeldBills(),
      ]);
      if (!this._mounted) return;
      const favIds = this.loadFavs(boot?.shop?.businessId);
      this.setState({
        loadingData: false,
        bootstrap: boot,
        billNo: boot?.nextBillNumber || 1001,
        categories: catRes?.categories || [],
        totalSellableProducts: catRes?.totalSellableProducts ?? (prodRes?.products?.length || 0),
        products: prodRes?.products || [],
        heldBills: heldRes?.heldBills || [],
        favIds,
      });
    } catch (err: any) {
      if (!this._mounted) return;
      this.setState({
        loadingData: false,
        loadError: err?.message || 'Could not load POS catalogue.',
      });
      this.showToast('err', err?.message || 'Could not load POS catalogue', null, 4000);
    }
  }

  async refreshCatalogAndMeta() {
    try {
      const [boot, catRes, prodRes, heldRes] = await Promise.all([
        sellApi.getBootstrap(),
        sellApi.listCategories(),
        sellApi.listProducts({ limit: 250 }),
        sellApi.listHeldBills(),
      ]);
      if (!this._mounted) return;
      const products = prodRes?.products || [];
      const variantMap = new Map<string, SellVariant>();
      products.forEach((p) => (p.variants || []).forEach((v) => variantMap.set(v.id, v)));

      this.setState((prev: any) => {
        // Also sync live availability into any current cart lines
        const updatedLines = (prev.lines || []).map((l: CartLine) => {
          const v = variantMap.get(l.variantId);
          return v ? { ...l, avail: v.available, price: v.effectivePrice } : l;
        });
        return {
          bootstrap: boot,
          billNo: boot?.nextBillNumber || prev.billNo,
          categories: catRes?.categories || prev.categories,
          totalSellableProducts: catRes?.totalSellableProducts ?? products.length,
          products,
          heldBills: heldRes?.heldBills || [],
          lines: updatedLines,
        };
      });
    } catch {
      // silent background refresh error
    }
  }

  findProductById(productId: string | null): SellProduct | null {
    if (!productId) return null;
    return (this.state.products || []).find((p: SellProduct) => p.id === productId) || null;
  }

  qtyInCart(variantId: string): number {
    const line = (this.state.lines || []).find((l: CartLine) => l.variantId === variantId);
    return line ? line.qty : 0;
  }

  addVariantToCart(product: SellProduct, variant: SellVariant, qtyToAdd = 1) {
    const existingQty = this.qtyInCart(variant.id);
    const available = Number(variant.available || 0);
    if (available <= 0 || existingQty + qtyToAdd > available) {
      this.playSound('err');
      this.setState({
        overlay: 'oos',
        sheetProductId: null,
        oosInfo: {
          name: product.name,
          variant: formatVariantLabel(variant, product.productType),
          sku: variant.sku,
          avail: available,
          have: existingQty,
          productType: product.productType,
          colourName: variant.colourName,
          imageUrl: product.imageUrl,
        },
      });
      return;
    }

    const label = formatVariantLabel(variant, product.productType);
    const lines: CartLine[] = (this.state.lines || []).slice();
    const ix = lines.findIndex((l) => l.variantId === variant.id);
    const nextFlashN = (this.state.flash ? this.state.flash.n : 0) + 1;

    if (ix >= 0) {
      lines[ix] = {
        ...lines[ix],
        qty: lines[ix].qty + qtyToAdd,
        avail: available,
        price: variant.effectivePrice,
      };
      this.setState({
        lines,
        pulse: { key: variant.id, n: nextFlashN },
        flash: { key: variant.id, n: nextFlashN },
        overlay: null,
        sheetProductId: null,
        oosInfo: null,
        confirmKey: null,
      });
      this.showToast('ok', product.name + (label ? ' · ' + label : '') + ' · ×' + lines[ix].qty);
    } else {
      lines.unshift({
        key: variant.id,
        variantId: variant.id,
        productId: product.id,
        productType: product.productType,
        name: product.name,
        variant: label,
        sku: variant.sku,
        price: variant.effectivePrice,
        qty: qtyToAdd,
        avail: available,
        disc: 0,
        note: '',
        imageUrl: product.imageUrl,
        colourName: variant.colourName,
      });
      this.setState({
        lines,
        flash: { key: variant.id, n: nextFlashN },
        overlay: null,
        sheetProductId: null,
        oosInfo: null,
        confirmKey: null,
      });
      this.showToast('ok', 'Added · ' + product.name + (label ? ' · ' + label : ''));
    }

    this.playSound('ok');
    this.later('flash', () => {
      if (this._mounted) this.setState({ flash: null, pulse: null });
    }, 700);
  }

  pickProduct(product: SellProduct) {
    const variants = product.variants || [];
    if (variants.length === 0) {
      this.playSound('err');
      this.showToast('warn', product.name + ' has no active variants in Stock');
      return;
    }

    if (product.totalAvailable <= 0) {
      this.playSound('err');
      const v0 = variants[0];
      this.setState({
        overlay: 'oos',
        oosInfo: {
          name: product.name,
          variant: formatVariantLabel(v0, product.productType),
          sku: product.sku,
          avail: 0,
          have: 0,
          productType: product.productType,
          colourName: v0.colourName,
          imageUrl: product.imageUrl,
        },
      });
      return;
    }

    // Shoe care & single-variant bags add immediately without forcing shoe sizes
    if (variants.length === 1 && product.productType !== 'shoe') {
      this.addVariantToCart(product, variants[0], 1);
      return;
    }

    // Multi-variant or shoe: open variant selector pre-selecting first in-stock colour
    const colours = Array.from(
      new Set(variants.map((v) => v.colourName || 'Standard'))
    );
    const firstInStockVariant = variants.find((v) => v.available > 0) || variants[0];
    const defaultColour = firstInStockVariant.colourName || colours[0] || 'Standard';
    const hasSizes = isMeaningfulSizeList(product);
    const matchingForColour = variants.filter((v) => (v.colourName || 'Standard') === defaultColour);
    const autoVariantId = !hasSizes
      ? (matchingForColour.find((v) => v.available > 0) || matchingForColour[0])?.id || null
      : null;

    this.setState({
      overlay: 'size',
      sheetProductId: product.id,
      selColour: defaultColour,
      selVariantId: autoVariantId,
      qty: 1,
      chartOpen: false,
    });
  }

  async handleScanOrEnter(rawQuery: string) {
    const text = (rawQuery || '').trim();
    if (!text) return;

    // 1. Check exact local barcode or variant SKU match first for instant feedback
    const lower = text.toLowerCase();
    for (const prod of this.state.products || []) {
      for (const v of prod.variants || []) {
        const skuMatch = v.sku && v.sku.toLowerCase() === lower;
        const barcodeMatch =
          (v.barcode && v.barcode.toLowerCase() === lower) ||
          (v.barcodes || []).some((b) => b.barcode.toLowerCase() === lower);
        if (skuMatch || barcodeMatch) {
          this.setState({ query: '' });
          this.addVariantToCart(prod, v, 1);
          return;
        }
      }
    }

    // 2. Call live backend barcode lookup endpoint
    try {
      const found = await sellApi.lookupBarcode(text);
      if (found?.product && found?.variant) {
        this.setState({ query: '' });
        this.addVariantToCart(found.product, found.variant, 1);
        return;
      }
    } catch {
      // 404 or not a barcode — fall through to name match
    }

    // 3. If it looks like a numeric barcode and wasn't found, open Unknown Barcode dialog
    if (/^\d{4,}$/.test(text) || /^290/.test(text)) {
      this.playSound('err');
      this.setState({ overlay: 'unknown', unknownCode: text, query: '' });
      return;
    }

    // 4. Single product name/SKU match
    const matches = (this.state.products || []).filter(
      (p: SellProduct) =>
        p.name.toLowerCase().includes(lower) ||
        (p.sku && p.sku.toLowerCase().includes(lower)) ||
        (p.brand && p.brand.toLowerCase().includes(lower))
    );
    if (matches.length === 1) {
      this.setState({ query: '' });
      this.pickProduct(matches[0]);
    } else if (matches.length === 0) {
      this.playSound('err');
      this.setState({ overlay: 'unknown', unknownCode: text });
    }
  }

  async handleHoldBill(closeOverlayAfter = false) {
    const s = this.state;
    if (!s.lines.length) {
      this.setState({ overlay: 'held' });
      return;
    }

    try {
      const res = await sellApi.holdBill({
        customerId: s.customer?.id || null,
        items: s.lines.map((l: CartLine) => ({
          variantId: l.variantId,
          productId: l.productId,
          name: l.name,
          variantLabel: l.variant,
          sku: l.sku,
          unitPrice: l.price,
          quantity: l.qty,
          lineDiscount: l.disc || 0,
          note: l.note || '',
        })),
        discount: s.discount || null,
        note: s.billNote || '',
      });

      const heldRes = await sellApi.listHeldBills();
      if (!this._mounted) return;
      this.setState({
        heldBills: heldRes?.heldBills || [],
        lines: [],
        customer: null,
        discount: null,
        billNote: '',
        noteOpen: false,
        activeHeldBillId: null,
        confirmKey: null,
        overlay: closeOverlayAfter ? null : this.state.overlay,
      });
      this.showToast('ok', 'Bill held (#H-' + (res?.heldBill?.holdNumber || '') + ') · recall it from Hold');
    } catch (err: any) {
      this.showToast('err', err?.message || 'Could not hold bill', null, 4000);
    }
  }

  async handleRecallHeld(ix: number) {
    const target: SellHeldBill | undefined = this.state.heldBills[ix];
    if (!target) return;

    try {
      // If current cart has items, hold it first in DB
      let heldNowNum: number | null = null;
      if (this.state.lines.length > 0) {
        const heldNow = await sellApi.holdBill({
          customerId: this.state.customer?.id || null,
          items: this.state.lines.map((l: CartLine) => ({
            variantId: l.variantId,
            productId: l.productId,
            name: l.name,
            variantLabel: l.variant,
            sku: l.sku,
            unitPrice: l.price,
            quantity: l.qty,
            lineDiscount: l.disc || 0,
            note: l.note || '',
          })),
          discount: this.state.discount || null,
          note: this.state.billNote || '',
        });
        heldNowNum = heldNow?.heldBill?.holdNumber || null;
      }

      const res = await sellApi.restoreHeldBill(target.id);
      const heldRes = await sellApi.listHeldBills();
      if (!this._mounted) return;

      const prodMap = new Map<string, SellProduct>();
      (this.state.products || []).forEach((p: SellProduct) => prodMap.set(p.id, p));

      const restoredLines: CartLine[] = (res?.restored?.items || []).map((item) => {
        const prod = prodMap.get(item.productId);
        const variant = prod?.variants?.find((v) => v.id === item.variantId);
        return {
          key: item.variantId,
          variantId: item.variantId,
          productId: item.productId,
          productType: item.productType || prod?.productType || 'shoe',
          name: item.name,
          variant: item.variantLabel || '',
          sku: item.sku || '',
          price: Number(item.unitPrice || 0),
          qty: Number(item.quantity || 1),
          avail: Number(item.availableStock ?? variant?.available ?? item.quantity),
          disc: Number(item.lineDiscount || 0),
          note: item.note || '',
          imageUrl: prod?.imageUrl || null,
          colourName: variant?.colourName || null,
        };
      });

      this.setState({
        heldBills: heldRes?.heldBills || [],
        lines: restoredLines,
        customer: res?.restored?.customer || null,
        discount: res?.restored?.discount || null,
        billNote: res?.restored?.note || '',
        noteOpen: Boolean(res?.restored?.note),
        activeHeldBillId: target.id,
        overlay: null,
        confirmKey: null,
      });

      const warnText = res?.warnings?.length ? ' · ' + res.warnings[0] : '';
      this.showToast(
        res?.warnings?.length ? 'warn' : 'ok',
        (heldNowNum ? 'Current bill held · ' : '') + 'Bill #' + target.holdNumber + ' recalled' + warnText,
        null,
        res?.warnings?.length ? 5000 : 2500
      );
    } catch (err: any) {
      this.showToast('err', err?.message || 'Could not recall held bill', null, 4000);
    }
  }

  async handleDiscardHeld(ix: number) {
    const target: SellHeldBill | undefined = this.state.heldBills[ix];
    if (!target) return;
    try {
      await sellApi.discardHeldBill(target.id);
      const heldRes = await sellApi.listHeldBills();
      if (!this._mounted) return;
      this.setState({ heldBills: heldRes?.heldBills || [] });
      this.showToast('info', 'Held bill #' + target.holdNumber + ' discarded');
    } catch (err: any) {
      this.showToast('err', err?.message || 'Could not discard held bill', null, 3500);
    }
  }

  handleCharge() {
    const s = this.state;
    if (!s.lines.length) {
      this.showToast('warn', 'Add at least one item to charge');
      return;
    }
    const overStock = s.lines.find((l: CartLine) => l.qty > l.avail || l.avail <= 0);
    if (overStock) {
      this.playSound('err');
      this.showToast('warn', overStock.name + ' exceeds available stock (' + overStock.avail + ' left)', null, 4500);
      return;
    }
    this.setState({
      screen: 'tender',
      overlay: null,
      billSheet: false,
      clientSyncId: s.clientSyncId || makeClientSyncId(),
    });
  }

  async handleCompleteSale(pay: any) {
    const s = this.state;
    const syncId = s.clientSyncId || makeClientSyncId();
    const rawPaper = Number(SET.pr?.paper || 80);
    const paper: 58 | 80 | 210 = rawPaper === 58 ? 58 : rawPaper === 210 ? 210 : 80;

    try {
      const res = await sellApi.completeSale({
        clientSyncId: syncId,
        customerId: s.customer?.id || null,
        heldBillId: s.activeHeldBillId || null,
        notes: s.billNote ? s.billNote.trim() : null,
        renderFormat: paper === 58 ? 'thermal_58mm' : paper === 210 ? 'a4' : 'thermal_80mm',
        billDiscount: s.discount
          ? {
              mode: s.discount.mode,
              value: s.discount.value,
              reason: s.discount.reason,
            }
          : null,
        items: s.lines.map((l: CartLine) => ({
          variantId: l.variantId,
          quantity: l.qty,
          lineDiscount: l.disc || 0,
          note: l.note || '',
        })),
        payments: (pay?.payments || []).map((pm: any) => ({
          methodCode: pm.methodCode || 'cash',
          amount: Number(pm.amount || 0),
          tenderedAmount: pm.tenderedAmount != null ? Number(pm.tenderedAmount) : null,
          referenceNo: pm.referenceNo || null,
        })),
      });

      const completedSale = res.sale;
      if (!this._mounted) return { ok: true };

      const quickNext = Boolean(__G.__orbaQuickMode) && SET.pr?.quickNext !== false;
      let printStatus = 'Receipt ready';
      if (SET.pr?.auto) {
        try {
          printBillInvoiceDirect(completedSale, paper, false);
          printStatus = 'Print dialog opened';
          void printersApi.logPrintJob({
            printerId: SET.pr?.defaultReceiptPrinterId || null,
            documentType: paper === 210 ? 'invoice' : 'receipt',
            referenceLabel: `Bill #${completedSale.billNo}`,
            mediaSize: paper === 210 ? 'A4' : `${paper}mm`,
            copies: Number(SET.pr?.copiesCount || (SET.pr?.copies ? 2 : 1)),
            saleId: completedSale.id || null,
            status: 'dialog_opened',
          });
        } catch {
          printStatus = 'Auto print blocked · use Print button';
        }
      }

      if (quickNext) {
        this.setState({
          screen: 'register',
          lines: [],
          customer: null,
          discount: null,
          billNote: '',
          noteOpen: false,
          activeHeldBillId: null,
          clientSyncId: null,
          sale: completedSale,
          lastSale: completedSale,
          lastSaleHidden: false,
          lastPrintStatus: printStatus,
          billNo: (completedSale.billNo || s.billNo) + 1,
          query: '',
          overlay: null,
          billSheet: false,
          confirmKey: null,
          undo: null,
        });
        setTimeout(() => document.getElementById('pos-search')?.focus(), 50);
      } else {
        this.setState({
          screen: 'done',
          lines: [],
          customer: null,
          discount: null,
          billNote: '',
          noteOpen: false,
          activeHeldBillId: null,
          clientSyncId: null,
          sale: completedSale,
          lastSale: completedSale,
          lastSaleHidden: false,
          lastPrintStatus: printStatus,
          billNo: (completedSale.billNo || s.billNo) + 1,
          query: '',
          overlay: null,
          billSheet: false,
          confirmKey: null,
          undo: null,
        });
      }

      this.playSound('ok');
      // Refresh stock quantities, categories, held bills, and next bill number from DB
      this.refreshCatalogAndMeta();
      return { ok: true };
    } catch (err: any) {
      // Refresh live stock in case another cashier sold the last item
      this.refreshCatalogAndMeta();
      return { ok: false, error: err?.message || 'Could not complete sale. Please try again.' };
    }
  }

  renderVals() {
    const self = this;
    const s = this.state;
    const p = this.props || {};
    const L = Object.assign({}, LAYOUTS[p.layout] || LAYOUTS.desk);
    if (+p.w) L.W = +p.w;
    if (+p.h) L.H = +p.h;
    if (__G.__orbaQuickMode) {
      L.rail = 0;
      L.tileH += L.W < 600 ? 35 : 22;
    }
    if (L.side && L.H < 700) {
      L.railH = Math.max(48, L.railH - 8);
    }
    const mainW = L.W - (L.side ? L.rail + L.bill : 0);
    if (L.side && mainW < 860) L.showShop = false;
    if (L.side && mainW < 760) L.scanLabel = 'Ready';
    if (__G.__orbaQuickMode) L.scanLabel = 'Scan';
    const gridW = L.W - (L.side ? L.rail + L.bill : 0) - 2 * L.pad;
    L.cols = Math.max(2, Math.min(6, Math.floor((gridW + 12) / 186)));

    const offline = !!p.offline;
    const keyboard = !!p.keyboard && !L.portrait;
    const AH = L.H - (offline ? 40 : 0);

    const boot = s.bootstrap as SellBootstrapResponse | null;
    const authUser = p.authUser || null;
    const staffName = boot?.staff?.name || authUser?.fullName || 'Cashier';
    const staffRole = boot?.staff?.roleDisplay || boot?.staff?.role || authUser?.role || 'Staff';
    const canHighDiscount = Boolean(
      boot?.staff?.canHighDiscount ||
      ['owner', 'manager', 'admin', 'super_admin'].includes(String(boot?.staff?.role || authUser?.role || '').toLowerCase())
    );
    const staff = {
      id: boot?.staff?.memberId || 'staff',
      name: staffName,
      short: staffName.split(/\s+/)[0] || 'Cashier',
      ini: initials(staffName),
      role: staffRole,
      bg: '#162660',
      fg: '#FFFFFF',
    };
    const shopName = boot?.shop?.name || authUser?.businessName || SET.shop?.name || 'ZYRO Retail';
    const branchLabel = boot?.shop?.branchName || 'Counter 1';

    const q = (s.query || '').trim().toLowerCase();
    const ov: Record<string, boolean> = {
      size: false,
      unknown: false,
      oos: false,
      clear: false,
      blocked: false,
      customer: false,
      discount: false,
      line: false,
      held: false,
      menu: false,
    };
    if (s.overlay) ov[s.overlay] = true;

    const rail = RAIL.map((r) => {
      const on = r.id === 'sell';
      const active = isActivePageId(r.id);
      return {
        label: r.label,
        d: r.d,
        href: '',
        isLink: false,
        isBtn: true,
        disabled: !active,
        current: on ? 'page' : false,
        fg: on ? '#162660' : active ? '#5B6585' : '#9AA3B5',
        weight: on ? 700 : 500,
        ring: on ? '#162660' : '#F6F0E7',
        stroke: on ? '#FFFFFF' : active ? '#162660' : '#9AA3B5',
        go: () => {
          if (r.id === 'sell' || !active) return;
          if (typeof p.onNavigate === 'function') p.onNavigate(r.id);
          else navigateSection(r.id);
        },
      };
    });

    // Dynamic categories from DB (filtered to business's assigned categories)
    const allProducts: SellProduct[] = s.products || [];
    const favIds: string[] = s.favIds || [];
    const favMode = Boolean(s.favMode);

    const visibleForCounts = favMode ? allProducts.filter((pr) => favIds.includes(pr.id)) : allProducts;
    const rawCategories: SellCategory[] = s.categories || [];
    const childIdsByParent = new Map<string, string[]>();
    rawCategories.forEach((c) => {
      if (c.parentId) {
        const arr = childIdsByParent.get(c.parentId) || [];
        arr.push(c.id);
        childIdsByParent.set(c.parentId, arr);
      }
    });
    const getCategorySubtree = (rootId: string): Set<string> => {
      const set = new Set<string>([rootId]);
      const queue = [rootId];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const kid of childIdsByParent.get(cur) || []) {
          if (!set.has(kid)) {
            set.add(kid);
            queue.push(kid);
          }
        }
      }
      return set;
    };
    const subtreeByCatId = new Map<string, Set<string>>(
      rawCategories.map((c) => [c.id, getCategorySubtree(c.id)])
    );

    const categoryPills = [
      {
        id: 'all',
        label: 'All',
        count: visibleForCounts.length,
      },
      ...rawCategories.map((c: SellCategory) => {
        const tree = subtreeByCatId.get(c.id) || new Set([c.id]);
        const cnt = visibleForCounts.filter(
          (pr) => (pr.categoryId && tree.has(pr.categoryId)) || (pr.subcategoryId && tree.has(pr.subcategoryId))
        ).length;
        return {
          id: c.id,
          label: c.name,
          count: cnt,
        };
      }),
    ];

    const cats = categoryPills.map((c) => {
      const on = s.cat === c.id;
      return {
        label: c.label,
        count: c.count,
        pressed: on ? 'true' : 'false',
        bg: on ? '#162660' : '#ffffff',
        fg: on ? '#ffffff' : '#162660',
        bd: on ? '#162660' : '#D9CFC0',
        countFg: on ? '#D0E6FD' : '#5B6585',
        pick: () => self.setState({ cat: c.id }),
      };
    });

    // Filter products by favorites, selected category (including child subcategories), and live search query
    const selectedTree = s.cat !== 'all' ? (subtreeByCatId.get(s.cat) || new Set([s.cat])) : null;
    const filteredProducts = allProducts.filter((pr) => {
      if (favMode && !favIds.includes(pr.id)) return false;
      if (selectedTree) {
        const matchCat = pr.categoryId && selectedTree.has(pr.categoryId);
        const matchSub = pr.subcategoryId && selectedTree.has(pr.subcategoryId);
        if (!matchCat && !matchSub) return false;
      }
      if (!q) return true;
      if (pr.name.toLowerCase().includes(q)) return true;
      if (pr.sku && pr.sku.toLowerCase().includes(q)) return true;
      if (pr.brand && pr.brand.toLowerCase().includes(q)) return true;
      if (pr.categoryPath && pr.categoryPath.toLowerCase().includes(q)) return true;
      return (pr.variants || []).some(
        (v) =>
          (v.sku && v.sku.toLowerCase().includes(q)) ||
          (v.barcode && v.barcode.toLowerCase().includes(q)) ||
          (v.colourName && v.colourName.toLowerCase().includes(q)) ||
          (v.sizeName && v.sizeName.toLowerCase().includes(q))
      );
    });

    const tiles = filteredProducts.map((pr) => {
      const si = stockBadge(pr.totalAvailable);
      const dots = (pr.colors || []).slice(0, 5).map((col) => ({
        name: col,
        c: SW[col] || '#64748B',
      }));
      return {
        id: pr.id,
        name: pr.name,
        sku: pr.sku || '',
        priceN: n(pr.effectivePrice),
        unit: pr.unitOfMeasure && pr.unitOfMeasure !== 'pair' && pr.unitOfMeasure !== 'piece' ? ' / ' + pr.unitOfMeasure : '',
        stock: si,
        bg: tintForProduct(pr.productType).bg,
        imageUrl: pr.imageUrl || null,
        art: artForProduct(pr.productType, pr.colors?.[0] || null),
        dots,
        hasDots: dots.length > 0,
        locked: false,
        aria: pr.name + ', Rs ' + n(pr.effectivePrice) + ', ' + si.text,
        pick: () => self.pickProduct(pr),
      };
    });

    // Bill lines
    const lines = (s.lines || []).map((l: CartLine) => {
      const flashOn = s.flash && s.flash.key === l.key;
      const pulseOn = s.pulse && s.pulse.key === l.key;
      const confirming = s.confirmKey === l.key;
      return {
        key: l.key,
        name: l.name,
        variant: l.variant,
        sku: l.sku,
        qty: l.qty,
        eachN: n(l.price),
        totalN: n(calcLineTotal(l)),
        bg: tintForProduct(l.productType).bg,
        imageUrl: l.imageUrl || null,
        art: artForProduct(l.productType, l.colourName),
        anim: flashOn ? (s.flash.n % 2 ? 'zflashA' : 'zflashB') + ' .6s ease-out' : 'none',
        qtyAnim: pulseOn ? (s.pulse.n % 2 ? 'zpulseA' : 'zpulseB') + ' .3s ease-out' : 'none',
        normal: !confirming,
        confirming,
        hasDisc: (l.disc || 0) > 0,
        discN: 'Rs ' + n(l.disc || 0),
        hasNote: !!l.note,
        note: l.note,
        decAria: l.qty === 1 ? 'Remove from bill' : 'One fewer',
        edit: () => self.setState({ overlay: 'line', editKey: l.key, confirmKey: null }),
        inc: () => {
          if (l.qty + 1 > l.avail) {
            self.playSound('err');
            self.showToast('warn', 'Only ' + l.avail + ' in stock for ' + l.name + (l.variant ? ' · ' + l.variant : ''));
            return;
          }
          const ls = self.state.lines.map((x: CartLine) => (x.key === l.key ? { ...x, qty: x.qty + 1 } : x));
          const nn = (self.state.pulse ? self.state.pulse.n : 0) + 1;
          self.setState({ lines: ls, pulse: { key: l.key, n: nn } });
        },
        dec: () => {
          if (l.qty <= 1) {
            self.setState({ confirmKey: l.key });
            return;
          }
          const ls = self.state.lines.map((x: CartLine) => (x.key === l.key ? { ...x, qty: x.qty - 1 } : x));
          self.setState({ lines: ls });
        },
        keep: () => self.setState({ confirmKey: null }),
        remove: () => {
          self.setState({
            lines: self.state.lines.filter((x: CartLine) => x.key !== l.key),
            confirmKey: null,
          });
          self.showToast('info', l.name + ' removed');
        },
      };
    });

    const subtotal = (s.lines || []).reduce((acc: number, l: CartLine) => acc + calcLineTotal(l), 0);
    const dAmt = s.discount ? Math.min(subtotal, discAmount(s.discount, subtotal)) : 0;
    const grand = Math.max(0, Math.round(subtotal - dAmt));
    const count = (s.lines || []).reduce((acc: number, l: CartLine) => acc + l.qty, 0);
    const empty = s.lines.length === 0;

    const c: SellCustomer | null = s.customer || null;
    const cust = c
      ? {
          name: c.name || c.fullName,
          ini: initials(c.name || c.fullName),
          phone: phoneFmt(c.phone || ''),
          chip: Number(c.khata || 0) > 0 ? chip('warn', 'Owes Rs ' + n(c.khata)) : chip('neutral', 'Khata clear'),
        }
      : { name: '', ini: '', phone: '', chip: chip('neutral', '') };

    const sync = s.loadingData
      ? { bg: STATUS.neutral.bg, fg: STATUS.neutral.fg, d: ICONS.cloud, text: 'Syncing…', aria: 'Loading live catalogue' }
      : s.loadError
        ? { bg: STATUS.warn.bg, fg: STATUS.warn.fg, d: ICONS.wifiOff, text: 'Retry sync', aria: 'Catalogue sync error' }
        : { bg: STATUS.ok.bg, fg: STATUS.ok.fg, d: ICONS.cloud, text: 'Live stock', aria: 'Connected to live inventory' };

    const fbr = { bg: STATUS.neutral.bg, fg: STATUS.neutral.fg, text: 'Non-tax bill', aria: 'Standard retail bill' };

    // Variant picker modal (product-type aware: shoe vs bag vs shoe_care)
    let sh: any = {
      name: '',
      priceN: '',
      skuCount: '',
      bg: '#ffffff',
      imageUrl: null,
      art: artForProduct('shoe', 'Navy'),
      colours: [],
      sizes: [],
      hasSizes: false,
      sizeLabel: 'Size',
      chart: false,
      chartOpen: false,
      chartOpenStr: 'false',
      chartLabel: 'Size chart',
      chartRows: [],
      chartCols: 1,
      chartMeasure: 'Foot length · cm',
      soldOut: false,
      notSoldOut: true,
      soldOutTitle: '',
      inStockSel: false,
      selSku: '',
      stockLine: '',
      qty: 1,
      cantAdd: true,
      chosen: false,
      addPre: 'Add to bill',
      addN: '',
      why: 'Pick an option first',
      add: () => {},
      order: () => {},
      incQty: () => {},
      decQty: () => {},
      toggleChart: () => {},
    };

    if (s.overlay === 'size' && s.sheetProductId) {
      const prod = this.findProductById(s.sheetProductId);
      if (prod) {
        const variants = prod.variants || [];
        const hasSizes = isMeaningfulSizeList(prod);
        const colourNames = Array.from(new Set(variants.map((v) => v.colourName || 'Standard')));
        const activeColour = s.selColour && colourNames.includes(s.selColour) ? s.selColour : colourNames[0] || 'Standard';
        const colourVariants = variants.filter((v) => (v.colourName || 'Standard') === activeColour);

        const colours = colourNames.map((cn) => {
          const leftForColour = variants
            .filter((v) => (v.colourName || 'Standard') === cn)
            .reduce((acc, v) => acc + Math.max(0, v.available), 0);
          const sel = activeColour === cn;
          return {
            label: cn,
            swatch: SW[cn] || '#64748B',
            left: leftForColour === 0 ? 'Sold out' : leftForColour + ' left',
            leftFg: leftForColour === 0 ? '#B42318' : '#5B6585',
            selected: sel ? 'true' : 'false',
            border: sel ? '2px solid #2E46A0' : '1px solid #D9CFC0',
            bgc: sel ? '#EEF5FE' : '#ffffff',
            pick: () => {
              const matching = variants.filter((v) => (v.colourName || 'Standard') === cn);
              const nextVar = !hasSizes ? (matching.find((v) => v.available > 0) || matching[0])?.id || null : null;
              self.setState({ selColour: cn, selVariantId: nextVar, qty: 1 });
            },
          };
        });

        const selectedVariant =
          (s.selVariantId ? variants.find((v) => v.id === s.selVariantId) : null) ||
          (!hasSizes ? colourVariants[0] || null : null);

        const sz = hasSizes
          ? colourVariants.map((v) => {
              const a = Math.max(0, v.available);
              const sel = selectedVariant?.id === v.id;
              const out = a === 0;
              return {
                label: v.sizeName || 'Std',
                out,
                left: out ? 'Sold out' : a + ' left',
                aria: 'Size ' + (v.sizeName || '') + (out ? ', sold out' : ', ' + a + ' left'),
                selected: sel ? 'true' : 'false',
                border: sel ? '2px solid #2E46A0' : out ? '1px dashed #D9CFC0' : '1px solid #D9CFC0',
                bgc: sel ? '#EEF5FE' : out ? '#F8F2E9' : '#ffffff',
                fg: out ? '#8A8276' : '#162660',
                subFg: out ? '#B42318' : a <= 2 ? '#6B4E00' : '#5B6585',
                pick: () => self.setState({ selVariantId: v.id, qty: 1 }),
              };
            })
          : [];

        const chosen = Boolean(selectedVariant);
        const av = selectedVariant ? Math.max(0, selectedVariant.available) : 0;
        const rv = selectedVariant ? Math.max(0, selectedVariant.reserved) : 0;
        const onHand = selectedVariant ? Math.max(0, selectedVariant.onHand) : 0;
        const alreadyInCart = selectedVariant ? this.qtyInCart(selectedVariant.id) : 0;
        const remainingAllowed = Math.max(0, av - alreadyInCart);
        const soldOut = chosen && (av === 0 || remainingAllowed === 0);
        const unitPrice = selectedVariant ? selectedVariant.effectivePrice : prod.effectivePrice;
        const showChart = prod.productType === 'shoe' && sz.length > 0;
        const chartRows = sz.map((x) => ({ size: x.label, v: SHOE_CHART[x.label] || '—' }));

        sh = {
          name: prod.name,
          priceN: n(unitPrice),
          skuCount:
            variants.length +
            (variants.length === 1 ? ' variant' : ' variants') +
            (prod.categoryPath ? ' · ' + prod.categoryPath : ''),
          bg: tintForProduct(prod.productType).bg,
          imageUrl: prod.imageUrl || null,
          art: artForProduct(prod.productType, activeColour),
          colours,
          sizes: sz,
          hasSizes,
          sizeLabel: prod.productType === 'shoe' ? (prod.sizeSystem ? prod.sizeSystem + ' Size' : 'Shoe size') : 'Option / Size',
          chart: showChart,
          chartOpen: !!s.chartOpen && showChart,
          chartOpenStr: s.chartOpen ? 'true' : 'false',
          chartLabel: s.chartOpen ? 'Hide size chart' : 'Size chart',
          chartRows,
          chartCols: Math.max(1, chartRows.length),
          chartMeasure: 'Foot length · cm',
          soldOut,
          notSoldOut: !soldOut,
          soldOutTitle:
            av === 0
              ? (selectedVariant ? formatVariantLabel(selectedVariant, prod.productType) : activeColour) + ' is out of stock.'
              : 'All ' + av + ' available units are already on this bill.',
          inStockSel: !soldOut && chosen,
          selSku: selectedVariant ? selectedVariant.sku : 'Pick a size',
          stockLine: selectedVariant
            ? 'On hand ' + onHand + ' · Reserved ' + rv + ' · Available ' + av + (alreadyInCart ? ' (' + alreadyInCart + ' on bill)' : '')
            : 'Stock shows after you pick a size',
          qty: Math.min(s.qty, Math.max(1, remainingAllowed)),
          chosen,
          cantAdd: !chosen || soldOut || remainingAllowed <= 0,
          addPre: 'Add to bill',
          addN: chosen ? n(unitPrice * Math.min(s.qty, Math.max(1, remainingAllowed))) : '',
          why: !chosen ? 'Pick a size first' : 'Out of stock',
          add: () => {
            if (selectedVariant && !soldOut && remainingAllowed > 0) {
              self.addVariantToCart(prod, selectedVariant, Math.min(s.qty, remainingAllowed));
            }
          },
          order: () => {
            self.setState({ overlay: null, sheetProductId: null });
            self.showToast('info', 'Restock needed · receive more units in Stock');
          },
          incQty: () => self.setState({ qty: Math.min(Math.max(remainingAllowed, 1), s.qty + 1) }),
          decQty: () => self.setState({ qty: Math.max(1, s.qty - 1) }),
          toggleChart: () => self.setState({ chartOpen: !s.chartOpen }),
        };
      }
    }

    // Out-of-stock notice dialog (strict stock protection, no client-side PIN bypass)
    const oos = s.oosInfo
      ? {
          name: s.oosInfo.name,
          variant: s.oosInfo.variant + (s.oosInfo.sku ? ' · ' + s.oosInfo.sku : ''),
          availText: s.oosInfo.avail + ' available' + (s.oosInfo.have ? ' · ' + s.oosInfo.have + ' already on bill' : ''),
          bg: tintForProduct(s.oosInfo.productType).bg,
          imageUrl: s.oosInfo.imageUrl || null,
          art: artForProduct(s.oosInfo.productType, s.oosInfo.colourName),
        }
      : { name: '', variant: '', availText: '', bg: '#ffffff', imageUrl: null, art: artForProduct('shoe', 'Navy') };

    // Line edit dialog
    let edit: any = null;
    if (s.editKey) {
      const el: CartLine | undefined = (s.lines || []).find((x: CartLine) => x.key === s.editKey);
      if (el) {
        edit = {
          ...el,
          art: artForProduct(el.productType, el.colourName),
          bg: tintForProduct(el.productType).bg,
        };
      }
    }

    // Toast
    const toast: any = {
      show: false,
      text: '',
      d: ICONS.checkCircle,
      iconFg: '#7FD6A4',
      hasAction: false,
      actionLabel: '',
      action: () => {},
      left: L.side ? L.rail : 0,
      right: L.side ? L.bill : 0,
      bottom: L.portrait ? 112 : keyboard ? 60 : 24,
    };
    if (s.toast) {
      const tk = s.toast.kind;
      toast.show = true;
      toast.text = s.toast.text;
      toast.d = tk === 'err' ? ICONS.err : tk === 'info' ? ICONS.info : tk === 'warn' ? ICONS.warn : ICONS.checkCircle;
      toast.iconFg = tk === 'err' ? '#F7A59B' : tk === 'info' ? '#A9C6FF' : tk === 'warn' ? '#F2D06B' : '#7FD6A4';
      if (s.toast.action === 'undo') {
        toast.hasAction = true;
        toast.actionLabel = 'Undo';
        toast.action = () => {
          const u = self.state.undo;
          if (!u) return;
          self.setState({ lines: u.lines, customer: u.customer, discount: u.discount, undo: null, toast: null });
        };
      }
    }

    const portrait = L.portrait;
    const sheetOpen = portrait && s.billSheet;
    const A = portrait
      ? {
          w: '100%',
          h: sheetOpen ? Math.round(AH * 0.8) + 'px' : '96px',
          pos: 'absolute',
          bl: '0',
          bt: '1px solid #E9E1D5',
          radius: sheetOpen ? '22px 22px 0 0' : '0',
          shadow: sheetOpen ? '0 -12px 32px rgba(12,20,50,.18)' : '0 -4px 16px rgba(12,20,50,.06)',
          z: sheetOpen ? 30 : 10,
          body: sheetOpen,
          barCharge: !sheetOpen,
          chevRot: sheetOpen ? 0 : 180,
          verb: sheetOpen ? 'tap to close' : 'tap to open',
        }
      : {
          w: L.bill + 'px',
          h: '100%',
          pos: 'relative',
          bl: '1px solid #E9E1D5',
          bt: '0',
          radius: '0',
          shadow: 'none',
          z: 1,
          body: true,
          barCharge: false,
          chevRot: 0,
          verb: '',
        };

    const menuPos = portrait
      ? { left: 'auto', right: '16px', top: '76px', bottom: 'auto' }
      : { left: L.rail + 8 + 'px', right: 'auto', top: 'auto', bottom: '12px' };

    const discLabel = s.discount ? (s.discount.mode === 'pct' ? s.discount.value + '% · ' : '') + s.discount.reason : '';
    const plannedMode = (p && p.planned) || 'show';
    const livePlus = plannedMode !== 'hide';
    const lastSale: CompletedSaleRecord | null = s.lastSale || null;

    return {
      plannedMode,
      livePlus,
      footCols: livePlus ? 2 : 1,
      canHighDiscount,
      reviewShopName: shopName,
      branchLabel,
      ic: ICONS,
      W: L.W,
      H: L.H,
      AH,
      L,
      A,
      offline,
      waiting: 0,
      keyboard,
      keyStrip: keyboard,
      railPadT: L.H < 700 ? 8 : 14,
      railPadB: L.H < 700 ? 6 : 12,
      keys: [
        { k: 'F2', label: 'Search' },
        { k: 'F4', label: 'Customer' },
        { k: 'F6', label: 'Discount' },
        { k: 'F8', label: 'Hold' },
        { k: 'F9', label: 'Charge' },
      ].filter((x) => L.W - (L.side ? L.rail + L.bill : 0) >= 620 || x.k === 'F2' || x.k === 'F9' || x.k === 'F4'),
      shiftNote: L.W - (L.side ? L.rail + L.bill : 0) >= 700,
      quickLastOn: Boolean(lastSale && !s.lastSaleHidden && s.screen === 'register'),
      quickLastTitle: lastSale ? 'Bill ' + lastSale.billNo + ' saved · Rs ' + n(lastSale.total) : '',
      quickLastStatus: lastSale ? (s.lastPrintStatus || 'Receipt saved · ready to print') : '',
      quickChangeOn: Boolean(lastSale && lastSale.change > 0),
      quickChange: lastSale ? 'Give change: Rs ' + n(lastSale.change) : '',
      quickPrintLast: () => {
        if (!lastSale) return;
        const rawPaper = Number(SET.pr?.paper || 80);
        const paper: 58 | 80 | 210 = rawPaper === 58 ? 58 : rawPaper === 210 ? 210 : 80;
        try {
          const msg = printBillInvoiceDirect(lastSale, paper, false);
          self.setState({ lastPrintStatus: msg });
          void printersApi.logPrintJob({
            printerId: SET.pr?.defaultReceiptPrinterId || null,
            documentType: paper === 210 ? 'invoice' : 'receipt',
            referenceLabel: `Bill #${lastSale.billNo}`,
            mediaSize: paper === 210 ? 'A4' : `${paper}mm`,
            copies: Number(SET.pr?.copiesCount || (SET.pr?.copies ? 2 : 1)),
            saleId: lastSale.id || null,
            status: 'dialog_opened',
          });
        } catch {
          self.setState({ lastPrintStatus: 'Print blocked by browser' });
        }
      },
      quickDownloadLast: () => {
        if (!lastSale) return;
        const rawPaper = Number(SET.pr?.paper || 80);
        const paper: 58 | 80 | 210 = rawPaper === 58 ? 58 : rawPaper === 210 ? 210 : 80;
        downloadBillInvoice(lastSale, paper, false);
        self.showToast('ok', 'Receipt #' + lastSale.billNo + ' downloaded');
        void printersApi.logPrintJob({
          printerId: SET.pr?.defaultReceiptPrinterId || null,
          documentType: paper === 210 ? 'invoice' : 'receipt',
          referenceLabel: `Bill #${lastSale.billNo}`,
          mediaSize: paper === 210 ? 'A4' : `${paper}mm`,
          copies: Number(SET.pr?.copiesCount || (SET.pr?.copies ? 2 : 1)),
          saleId: lastSale.id || null,
          status: 'downloaded',
        });
      },
      quickViewBill: () => {
        if (!lastSale) return;
        self.setState({ screen: 'done', sale: lastSale });
      },
      quickHideLast: () => self.setState({ lastSaleHidden: true }),
      isRegister: s.screen === 'register',
      isLogin: s.screen === 'login',
      isOpen: s.screen === 'open',
      isTender: s.screen === 'tender',
      isDone: s.screen === 'done',
      isReturns: s.screen === 'returns',
      isClose: s.screen === 'close',
      staff,
      rail,
      sync,
      fbr,
      quickHeaderStatus: !__G.__orbaQuickMode || L.W >= 600,
      quickScanText: !__G.__orbaQuickMode || L.W >= 600,
      scanTitle: 'Focus barcode scanner input',
      fbrOn: false,
      fbrMode: 'notRequired',
      shiftOpen: true,
      v30SearchPlaceholder: L.W < 360 ? 'Search' : 'Search or scan',
      query: s.query,
      onQuery: (e: any) => self.setState({ query: e.target.value }),
      onSearchKey: (e: any) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          self.handleScanOrEnter(e.target.value);
        }
      },
      clearQuery: () => self.setState({ query: '', cat: 'all', favMode: false }),
      scanDemo: () => {
        const val = (self.state.query || '').trim();
        if (val) self.handleScanOrEnter(val);
        else document.getElementById('pos-search')?.focus();
      },
      favAll: String(!favMode),
      favOnly: String(favMode),
      favCount: favIds.filter((id) => allProducts.some((pr) => pr.id === id)).length,
      showAll: () => self.setState({ favMode: false, cat: 'all' }),
      showFav: () => self.setState({ favMode: true, cat: 'all' }),
      manageFav: () => {
        const favCatalog = allProducts.map((pr) => ({ key: pr.id, name: pr.name, sku: pr.sku }));
        if (typeof __G.orbaEditFavorites === 'function') {
          __G.orbaEditFavorites(favCatalog, favIds, (next: string[]) => {
            self.saveFavs(boot?.shop?.businessId, next);
            self.setState({ favIds: next });
          });
        } else {
          self.showToast('info', 'Pin quick products from the Manage favorites tool');
        }
      },
      favEmpty: favMode && tiles.length === 0,
      regularEmpty: !favMode && tiles.length === 0,
      hasSearchQuery: Boolean(q),
      v31Quick: true,
      v31CardsAria: String((typeof document !== 'undefined' ? document.documentElement.dataset.orbaDensity : '') !== 'compact'),
      v31CompactAria: String((typeof document !== 'undefined' ? document.documentElement.dataset.orbaDensity : '') === 'compact'),
      v31ItemLabel: tiles.length === 1 ? 'item' : 'items',
      v31Count: tiles.length,
      cats,
      tiles,
      loading: s.loadingData || !!p.loading,
      skel: [{ w: '78%' }, { w: '64%' }, { w: '82%' }, { w: '58%' }, { w: '72%' }, { w: '66%' }, { w: '80%' }, { w: '60%' }],
      showGrid: !(s.loadingData || !!p.loading) && tiles.length > 0,
      noResults: !(s.loadingData || !!p.loading) && tiles.length === 0,
      gridPadB: portrait ? 112 : 16,
      billNo: s.billNo,
      lines,
      empty,
      count,
      countText: count + (count === 1 ? ' item' : ' items'),
      subtotal,
      subtotalN: n(subtotal),
      total: grand,
      totalN: n(grand),
      fbrTax: false,
      noTax: true,
      preTaxN: n(grand),
      taxN: '0',
      feeN: '0',
      taxLabel: 'Sales tax',
      hasRound: false,
      rndN: '0',
      hasDiscount: dAmt > 0,
      discountN: n(dAmt),
      saveN: n(dAmt),
      discLabel,
      discount: s.discount,
      discBtn: s.discount ? 'Edit discount' : 'Discount',
      compactLine: count + (count === 1 ? ' item' : ' items') + ' · Subtotal Rs ' + n(subtotal) + (dAmt > 0 ? ' · Discount −Rs ' + n(dAmt) : ''),
      fullFooter: !L.compact,
      compactFooter: L.compact,
      clearOpacity: empty ? 0.45 : 1,
      noteOpen: s.noteOpen,
      noteOpenStr: s.noteOpen ? 'true' : 'false',
      billNote: s.billNote,
      noteBtn: s.billNote ? 'Edit note' : 'Add note',
      toggleNote: () => self.setState({ noteOpen: !self.state.noteOpen }),
      onBillNote: (e: any) => self.setState({ billNote: e.target.value }),
      hasCustomer: !!c,
      noCustomer: !c,
      cust,
      custId: c?.id || null,
      customer: c,
      custLine: c ? c.name : 'Walk-in',
      openCustomer: () => self.setState({ overlay: 'customer' }),
      needCustomer: () => self.setState({ screen: 'register', overlay: 'customer' }),
      removeCustomer: () => {
        self.setState({ customer: null });
        self.showToast('info', 'Customer removed · walk-in bill');
      },
      pickCustomer: (cu: SellCustomer) => {
        self.setState({ customer: cu, overlay: null });
        self.showToast('ok', (cu.name || cu.fullName) + ' added to Bill ' + self.state.billNo);
      },
      discountQuote: (d: any) => {
        const off = d ? Math.min(subtotal, discAmount(d, subtotal)) : 0;
        return Math.max(0, Math.round(subtotal - off));
      },
      openDiscount: () => {
        if (self.state.lines.length) self.setState({ overlay: 'discount' });
      },
      applyDiscount: (d: any) => {
        self.setState({ discount: d, overlay: null });
        self.showToast('ok', 'Discount applied · ' + d.reason);
      },
      removeDiscount: () => {
        self.setState({ discount: null, overlay: null });
        self.showToast('info', 'Discount removed');
      },
      editLine: edit,
      saveLine: (ch: any) => {
        const k = self.state.editKey;
        const ls = self.state.lines
          .map((x: CartLine) => {
            if (x.key !== k) return x;
            const cappedQty = Math.min(Math.max(1, ch.qty), Math.max(1, x.avail));
            return { ...x, qty: cappedQty, disc: ch.disc || 0, note: ch.note || '' };
          })
          .filter((x: CartLine) => x.qty > 0);
        self.setState({ lines: ls, overlay: null, editKey: null });
        self.showToast('ok', 'Line updated');
      },
      removeEditLine: () => {
        const k = self.state.editKey;
        const nm = (self.state.lines.find((x: CartLine) => x.key === k) || {}).name;
        self.setState({
          lines: self.state.lines.filter((x: CartLine) => x.key !== k),
          overlay: null,
          editKey: null,
        });
        self.showToast('info', (nm || 'Item') + ' removed');
      },
      heldList: s.heldBills || [],
      heldCount: (s.heldBills || []).length,
      hasHeld: (s.heldBills || []).length > 0,
      holdAria: empty ? 'Held bills (' + (s.heldBills || []).length + ')' : 'Hold this bill',
      currentSummary: { billNo: s.billNo, count, total: grand, empty },
      holdBill: () => self.handleHoldBill(false),
      holdFromDrawer: () => self.handleHoldBill(true),
      openHeld: () => self.setState({ overlay: 'held' }),
      recallHeld: (ix: number) => self.handleRecallHeld(ix),
      discardHeld: (ix: number) => self.handleDiscardHeld(ix),
      askClear: () => {
        if (self.state.lines.length) self.setState({ overlay: 'clear' });
      },
      confirmClear: () => {
        const st = self.state;
        self.setState({
          undo: { lines: st.lines, customer: st.customer, discount: st.discount },
          lines: [],
          customer: null,
          discount: null,
          billNote: '',
          noteOpen: false,
          activeHeldBillId: null,
          overlay: null,
          confirmKey: null,
        });
        self.showToast('info', 'Bill ' + st.billNo + ' cleared', 'undo', 5000);
      },
      openReturns: () => {
        self.setState({ overlay: null });
        if (typeof p.onNavigate === 'function') p.onNavigate('bills');
        else navigateSection('bills');
      },
      charge: () => self.handleCharge(),
      ov,
      sh,
      oos,
      unknownCode: s.unknownCode,
      notManager: !canHighDiscount,
      addItemIcon: canHighDiscount ? ICONS.plus : ICONS.lock,
      searchByName: () => {
        self.setState({ overlay: null });
        setTimeout(() => document.getElementById('pos-search')?.focus(), 50);
      },
      addNewItem: () => {
        self.setState({ overlay: null });
        if (typeof p.onNavigate === 'function') p.onNavigate('additem');
        else navigateSection('additem');
      },
      closeOverlay: () => self.setState({ overlay: null, sheetProductId: null, editKey: null, oosInfo: null }),
      menuOpenStr: s.overlay === 'menu' ? 'true' : 'false',
      menuPos,
      toggleMenu: () => self.setState({ overlay: self.state.overlay === 'menu' ? null : 'menu' }),
      soundStr: s.sound ? 'true' : 'false',
      soundIcon: s.sound ? ICONS.sound : ICONS.mute,
      soundTrack: s.sound ? '#2E46A0' : '#C8BCAA',
      soundKnob: s.sound ? 21 : 3,
      toggleSound: () => self.setState({ sound: !self.state.sound }),
      langRoman: () => {
        self.setState({ overlay: null });
        self.showToast('info', 'Language preferences are available in Settings');
      },
      switchStaff: () => {
        self.setState({ overlay: null });
        self.showToast('info', 'Staff management is coming soon');
      },
      goClose: () => {
        self.setState({ overlay: null });
        self.showToast('info', 'Cash shift management is coming soon');
      },
      toast,
      billSheetStr: sheetOpen ? 'true' : 'false',
      sheetScrim: sheetOpen,
      toggleBillSheet: () => self.setState({ billSheet: !self.state.billSheet }),
      goRegister: () => self.setState({ screen: 'register', overlay: null }),
      onPaid: (pay: any) => self.handleCompleteSale(pay),
      newSale: () => {
        self.setState({
          screen: 'register',
          lines: [],
          customer: null,
          discount: null,
          billNote: '',
          noteOpen: false,
          activeHeldBillId: null,
          clientSyncId: null,
          sale: null,
          query: '',
          overlay: null,
        });
        self.refreshCatalogAndMeta();
      },
      scanNext: () => {
        self.setState({
          screen: 'register',
          lines: [],
          customer: null,
          discount: null,
          billNote: '',
          noteOpen: false,
          activeHeldBillId: null,
          clientSyncId: null,
          sale: null,
          query: '',
          overlay: null,
        });
        self.refreshCatalogAndMeta();
        setTimeout(() => document.getElementById('pos-search')?.focus(), 40);
      },
      sale: s.sale,
      onLogin: () => self.setState({ screen: 'register' }),
      toLogin: () => self.setState({ screen: 'register' }),
      onOpenShift: () => self.setState({ screen: 'register' }),
      onRefund: () => self.setState({ screen: 'register' }),
      onShiftClosed: () => self.setState({ screen: 'register' }),
    };
  }
}

export default class Main extends MainBase {
  static defaultProps = DEFAULT_PROPS;

  constructor(props: any) {
    super(props);
    if (!this.state) this.state = {};
  }

  render() {
    const v: any = this.renderVals ? this.renderVals() : {};
    return (
      <>
        <div style={dcStyle(((this.props?.preview ? ("width:" + dcStr(v?.W) + "px;height:" + dcStr(v?.H) + "px;") : "width:100%;height:100%;") + "position:relative;overflow:hidden;display:flex;flex-direction:column;background:#F1E4D1;color:#162660;font-family:Outfit,'Segoe UI',Roboto,system-ui,sans-serif;font-size:15px"))}>{Boolean(v?.offline) ? (<><div role="status" style={dcStyle("height:40px;flex:none;display:flex;align-items:center;gap:10px;padding:0 20px;background:#FFF3C4;color:#6B4E00;font-size:13px;font-weight:600;border-bottom:1px solid #EBD892;white-space:nowrap;overflow:hidden")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.wifiOff) == null || (v?.ic?.wifiOff) === false ? undefined : (v?.ic?.wifiOff) === true ? '' : String(v?.ic?.wifiOff)}></path></svg><span>{("Offline · " + dcStr(v?.waiting) + " sales waiting to sync")}</span><span style={dcStyle("flex:1;min-width:0;font-weight:500;overflow:hidden;text-overflow:ellipsis")}>{"Keep selling. Receipts show “Saved on this device” until the internet is back."}</span><a href={dcHref("SyncCheck.dc.html")} className="hit" style={dcStyle("flex:none;color:#6B4E00;font-weight:700;text-decoration:underline")} onClick={dcLinkClick("SyncCheck.dc.html", undefined)}>{"Check sales"}</a></div></>) : null}<div style={dcStyle("flex:1;min-height:0;position:relative")}>{Boolean(v?.isRegister) ? (<><div style={dcStyle("position:absolute;inset:0;display:flex")}>{Boolean(v?.L?.side) ? (<><nav aria-label="Main" style={dcStyle(("width:" + dcStr(v?.L?.rail) + "px;flex:none;background:#FFFFFF;border-inline-end:1px solid #E9E1D5;display:flex;flex-direction:column;align-items:center;gap:2px;padding:" + dcStr(v?.railPadT) + "px 0 " + dcStr(v?.railPadB) + "px;overflow-y:auto;overflow-x:hidden;scrollbar-width:none"))}><svg role="img" aria-label="Orba Retail" width="44" height="44" viewBox="0 0 64 64" style={dcStyle("flex:none;display:block;margin-bottom:10px")}><rect width="64" height="64" rx="15" fill="#162660"></rect><circle cx="30" cy="35" r="16" fill="none" stroke="#FFFFFF" strokeWidth="9.5" strokeLinecap="round" strokeDasharray="76 24.5" transform="rotate(8 30 35)"></circle><circle cx="44.5" cy="21" r="6.6" fill="#D0E6FD" stroke="#162660" strokeWidth="1.6"></circle></svg>{(v?.rail || []).map((r: any, $index: number) => (<React.Fragment key={$index}>{Boolean(r?.isLink) ? (<><a className="rail" href={dcHref(dcStr(r?.href))} style={dcStyle(("text-decoration:none;width:" + dcStr(v?.L?.railBtn) + "px;height:" + dcStr(v?.L?.railH) + "px;flex:none;border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;color:" + dcStr(r?.fg) + ";font-size:13px;font-weight:" + dcStr(r?.weight)))} onClick={dcLinkClick(dcStr(r?.href), undefined)}><span style={dcStyle(("width:34px;height:34px;border-radius:999px;background:" + dcStr(r?.ring) + ";display:flex;align-items:center;justify-content:center"))}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={(r?.stroke) == null || (r?.stroke) === false ? undefined : (r?.stroke) === true ? '' : String(r?.stroke)} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(r?.d) == null || (r?.d) === false ? undefined : (r?.d) === true ? '' : String(r?.d)}></path></svg></span><span>{dcStr(r?.label)}</span></a></>) : null}{Boolean(r?.isBtn) ? (<><button className="rail" onClick={(typeof (r?.go) === 'function' ? (r?.go) : undefined) as any} aria-current={(r?.current) == null || (r?.current) === false ? undefined : (r?.current) === true ? '' : String(r?.current)} style={dcStyle(("width:" + dcStr(v?.L?.railBtn) + "px;height:" + dcStr(v?.L?.railH) + "px;flex:none;border:0;border-radius:12px;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;color:" + dcStr(r?.fg) + ";font-size:13px;font-weight:" + dcStr(r?.weight)))}><span style={dcStyle(("width:34px;height:34px;border-radius:999px;background:" + dcStr(r?.ring) + ";display:flex;align-items:center;justify-content:center"))}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={(r?.stroke) == null || (r?.stroke) === false ? undefined : (r?.stroke) === true ? '' : String(r?.stroke)} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(r?.d) == null || (r?.d) === false ? undefined : (r?.d) === true ? '' : String(r?.d)}></path></svg></span><span>{dcStr(r?.label)}</span></button></>) : null}</React.Fragment>))}<div style={dcStyle("flex:1")}></div><button className="rail" onClick={(typeof (v?.toggleMenu) === 'function' ? (v?.toggleMenu) : undefined) as any} aria-haspopup="dialog" aria-expanded={(v?.menuOpenStr) == null || (v?.menuOpenStr) === false ? undefined : (v?.menuOpenStr) === true ? '' : String(v?.menuOpenStr)} aria-label={("Staff menu · " + dcStr(v?.staff?.name))} style={dcStyle(("width:" + dcStr(v?.L?.railBtn) + "px;flex:none;border:0;border-radius:12px;background:transparent;padding:8px 0;display:flex;flex-direction:column;align-items:center;gap:5px;color:#454F70;font-size:13px;font-weight:600"))}><span style={dcStyle(("width:40px;height:40px;border-radius:999px;background:" + dcStr(v?.staff?.bg) + ";color:" + dcStr(v?.staff?.fg) + ";display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700"))}>{dcStr(v?.staff?.ini)}</span><span>{dcStr(v?.staff?.short)}</span></button></nav></>) : null}<main style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;position:relative")}><header style={dcStyle(("height:" + dcStr(v?.L?.head) + "px;flex:none;display:flex;align-items:center;gap:12px;padding:0 " + dcStr(v?.L?.pad) + "px"))}>{Boolean(v?.L?.portrait) ? (<><svg role="img" aria-label="Orba Retail" width="40" height="40" viewBox="0 0 64 64" style={dcStyle("flex:none;display:block;")}><rect width="64" height="64" rx="15" fill="#162660"></rect><circle cx="30" cy="35" r="16" fill="none" stroke="#FFFFFF" strokeWidth="9.5" strokeLinecap="round" strokeDasharray="76 24.5" transform="rotate(8 30 35)"></circle><circle cx="44.5" cy="21" r="6.6" fill="#D0E6FD" stroke="#162660" strokeWidth="1.6"></circle></svg></>) : null}{Boolean(v?.L?.showShop) ? (<><div style={dcStyle("flex:none;width:150px;display:flex;flex-direction:column;gap:2px;min-width:0")}><span style={dcStyle("font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(v?.reviewShopName)}</span><span style={dcStyle("font-size:13px;color:#5B6585;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{(dcStr(v?.branchLabel) + " · " + dcStr(v?.staff?.short))}</span></div></>) : null}<div style={dcStyle("flex:1;min-width:0")}><label htmlFor="pos-search" className="sr">{"Scan a barcode or search items"}</label><div className="field" style={dcStyle(("height:" + dcStr(v?.L?.searchH) + "px;display:flex;align-items:center;gap:8px;background:#ffffff;border:1px solid #D9CFC0;border-radius:14px;padding:0 6px 0 14px"))}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5B6585" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.search) == null || (v?.ic?.search) === false ? undefined : (v?.ic?.search) === true ? '' : String(v?.ic?.search)}></path></svg><input id="pos-search" type="search" autoComplete="off" value={dcStr(v?.query)} onChange={(typeof (v?.onQuery) === 'function' ? (v?.onQuery) : undefined) as any} onKeyDown={(typeof (v?.onSearchKey) === 'function' ? (v?.onSearchKey) : undefined) as any} placeholder={(v?.v30SearchPlaceholder) == null || (v?.v30SearchPlaceholder) === false ? undefined : (v?.v30SearchPlaceholder) === true ? '' : String(v?.v30SearchPlaceholder)} style={dcStyle("flex:1;min-width:0;height:44px;border:0;outline:0;background:transparent;font-size:16px")} />{Boolean(v?.keyboard) ? (<><kbd style={dcStyle("min-width:28px;height:24px;flex:none;padding:0 6px;display:inline-flex;align-items:center;justify-content:center;border:1px solid #D9CFC0;border-bottom-width:2px;border-radius:6px;background:#ffffff;color:#454F70;font:600 13px Outfit,sans-serif")}>{"F2"}</kbd></>) : null}<button className="orba-scan-focus" onClick={(typeof (v?.scanDemo) === 'function' ? (v?.scanDemo) : undefined) as any} title={(v?.scanTitle) == null || (v?.scanTitle) === false ? undefined : (v?.scanTitle) === true ? '' : String(v?.scanTitle)} aria-label={(v?.scanTitle) == null || (v?.scanTitle) === false ? undefined : (v?.scanTitle) === true ? '' : String(v?.scanTitle)} style={dcStyle("height:36px;flex:none;display:inline-flex;align-items:center;gap:6px;padding:0 10px;border:0;border-radius:10px;background:#E8F6EE;color:#14532D;font-size:13px;font-weight:600;white-space:nowrap")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.scan) == null || (v?.ic?.scan) === false ? undefined : (v?.ic?.scan) === true ? '' : String(v?.ic?.scan)}></path></svg>{Boolean(v?.quickScanText) ? (<><span>{dcStr(v?.L?.scanLabel)}</span></>) : null}</button></div></div>{Boolean(v?.quickHeaderStatus) ? (<><span role="status" aria-label={(v?.sync?.aria) == null || (v?.sync?.aria) === false ? undefined : (v?.sync?.aria) === true ? '' : String(v?.sync?.aria)} style={dcStyle(("height:32px;flex:none;display:inline-flex;align-items:center;gap:6px;padding:0 10px;border-radius:999px;background:" + dcStr(v?.sync?.bg) + ";color:" + dcStr(v?.sync?.fg) + ";font-size:13px;font-weight:600;white-space:nowrap"))}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.sync?.d) == null || (v?.sync?.d) === false ? undefined : (v?.sync?.d) === true ? '' : String(v?.sync?.d)}></path></svg>{(dcStr(v?.sync?.text) + " ")}</span></>) : null}{Boolean(v?.fbrOn) ? (<><span role="status" aria-label={(v?.fbr?.aria) == null || (v?.fbr?.aria) === false ? undefined : (v?.fbr?.aria) === true ? '' : String(v?.fbr?.aria)} style={dcStyle(("height:32px;flex:none;display:inline-flex;align-items:center;gap:6px;padding:0 10px;border-radius:999px;background:" + dcStr(v?.fbr?.bg) + ";color:" + dcStr(v?.fbr?.fg) + ";font-size:13px;font-weight:600;white-space:nowrap"))}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.shield) == null || (v?.ic?.shield) === false ? undefined : (v?.ic?.shield) === true ? '' : String(v?.ic?.shield)}></path></svg>{(dcStr(v?.fbr?.text) + " ")}</span></>) : null}{Boolean(v?.L?.portrait) ? (<><button onClick={(typeof (v?.toggleMenu) === 'function' ? (v?.toggleMenu) : undefined) as any} aria-haspopup="dialog" aria-expanded={(v?.menuOpenStr) == null || (v?.menuOpenStr) === false ? undefined : (v?.menuOpenStr) === true ? '' : String(v?.menuOpenStr)} aria-label={("Staff menu · " + dcStr(v?.staff?.name))} style={dcStyle(("width:44px;height:44px;flex:none;border:0;border-radius:999px;background:" + dcStr(v?.staff?.bg) + ";color:" + dcStr(v?.staff?.fg) + ";font-size:14px;font-weight:700"))}>{dcStr(v?.staff?.ini)}</button></>) : null}</header>{Boolean(v?.quickLastOn) ? (<><section aria-label="Last sale" style={dcStyle(("margin:0 " + dcStr(v?.L?.pad) + "px 10px;padding:10px 12px;border:1px solid #C9DECF;background:#fff;border-radius:12px;display:flex;align-items:center;flex-wrap:wrap;gap:8px;flex:none"))}><span style={dcStyle("flex:1 1 170px;min-width:0;display:flex;flex-direction:column;gap:3px")}><b style={dcStyle("font-size:14px;color:#162660")}>{dcStr(v?.quickLastTitle)}</b><span style={dcStyle("font-size:12px;color:#5B6585")}>{dcStr(v?.quickLastStatus)}</span>{Boolean(v?.quickChangeOn) ? (<><b style={dcStyle("color:#14532D;font-size:16px")}>{dcStr(v?.quickChange)}</b></>) : null}</span><button onClick={(typeof (v?.quickPrintLast) === 'function' ? (v?.quickPrintLast) : undefined) as any} style={dcStyle("min-height:40px;border:0;border-radius:9px;background:#162660;color:white;padding:0 12px;font-weight:700")}>{"Print last bill"}</button><button onClick={(typeof (v?.quickDownloadLast) === 'function' ? (v?.quickDownloadLast) : undefined) as any} style={dcStyle("min-height:40px;border:1px solid #D9CFC0;border-radius:9px;background:white;color:#162660;padding:0 10px;font-weight:600")}>{"Download"}</button><button onClick={(typeof (v?.quickViewBill) === 'function' ? (v?.quickViewBill) : undefined) as any} style={dcStyle("min-height:40px;border:1px solid #D9CFC0;border-radius:9px;background:white;color:#162660;padding:0 10px;font-weight:600")}>{"View bill"}</button><button onClick={(typeof (v?.quickHideLast) === 'function' ? (v?.quickHideLast) : undefined) as any} aria-label="Dismiss last sale" style={dcStyle("min-height:40px;min-width:36px;border:0;background:transparent;color:#162660;font-size:20px")}>{"×"}</button></section></>) : null}{Boolean(v?.v31Quick) ? (<><div className="orba-catalogue-toolbar"><span className="orba-products-count"><b>{"Products"}</b><span className="orba-result-count" role="status">{(" · " + dcStr(v?.v31Count) + " " + dcStr(v?.v31ItemLabel))}</span></span><div className="orba-density" role="group" aria-label="Product display"><button type="button" data-orba-density="cards" aria-label="Product cards" aria-pressed={(v?.v31CardsAria) == null || (v?.v31CardsAria) === false ? undefined : (v?.v31CardsAria) === true ? '' : String(v?.v31CardsAria)} title="Product cards"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"></rect><rect x="14" y="3" width="7" height="7" rx="1"></rect><rect x="3" y="14" width="7" height="7" rx="1"></rect><rect x="14" y="14" width="7" height="7" rx="1"></rect></svg><span>{"Cards"}</span></button><button type="button" data-orba-density="compact" aria-label="Compact products" aria-pressed={(v?.v31CompactAria) == null || (v?.v31CompactAria) === false ? undefined : (v?.v31CompactAria) === true ? '' : String(v?.v31CompactAria)} title="Compact products"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1"></path></svg><span>{"Compact"}</span></button><button type="button" id="orba-shortcuts" title="Keyboard shortcuts" aria-label="Keyboard shortcuts"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"></rect><path d="M6 9h1m3 0h1m3 0h1m3 0h1M6 13h1m3 0h1m3 0h1m3 0h1M8 16h8"></path></svg></button></div><div className="orba-favbar" role="group" aria-label="Quick products"><button type="button" aria-pressed={(v?.favAll) == null || (v?.favAll) === false ? undefined : (v?.favAll) === true ? '' : String(v?.favAll)} onClick={(typeof (v?.showAll) === 'function' ? (v?.showAll) : undefined) as any}>{"All products"}</button><button type="button" aria-pressed={(v?.favOnly) == null || (v?.favOnly) === false ? undefined : (v?.favOnly) === true ? '' : String(v?.favOnly)} onClick={(typeof (v?.showFav) === 'function' ? (v?.showFav) : undefined) as any}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"></path></svg>{(" Favorites · " + dcStr(v?.favCount))}</button><button type="button" className="orba-favmanage" onClick={(typeof (v?.manageFav) === 'function' ? (v?.manageFav) : undefined) as any}>{"Manage"}</button></div></div></>) : null}<div className="orba-category-bar" role="group" aria-label="Categories" style={dcStyle(("flex:none;display:flex;gap:8px;padding:0 " + dcStr(v?.L?.pad) + "px 14px;overflow-x:auto"))}>{(v?.cats || []).map((c: any, $index: number) => (<React.Fragment key={$index}><button onClick={(typeof (c?.pick) === 'function' ? (c?.pick) : undefined) as any} aria-pressed={(c?.pressed) == null || (c?.pressed) === false ? undefined : (c?.pressed) === true ? '' : String(c?.pressed)} style={dcStyle(("height:44px;flex:none;padding:0 16px;border-radius:999px;border:1px solid " + dcStr(c?.bd) + ";background:" + dcStr(c?.bg) + ";color:" + dcStr(c?.fg) + ";font-size:15px;font-weight:600;display:flex;align-items:center;gap:8px;white-space:nowrap;transition:background-color .15s ease-out"))}>{(" " + dcStr(c?.label))}<span className="num" style={dcStyle(("font-size:13px;font-weight:600;color:" + dcStr(c?.countFg)))}>{dcStr(c?.count)}</span></button></React.Fragment>))}</div><div className="orba-product-scroll" style={dcStyle(("flex:1;min-height:0;overflow:auto;padding:2px " + dcStr(v?.L?.pad) + "px " + dcStr(v?.gridPadB) + "px"))}>{Boolean(v?.loading) ? (<><div aria-label="Loading items" style={dcStyle(("display:grid;grid-template-columns:repeat(" + dcStr(v?.L?.cols) + ",minmax(0,1fr));gap:12px"))}>{(v?.skel || []).map((k: any, $index: number) => (<React.Fragment key={$index}><div style={dcStyle(("height:" + dcStr(v?.L?.tileH) + "px;border-radius:16px;border:1px solid #E9E1D5;background:#ffffff;overflow:hidden;display:flex;flex-direction:column"))}><div className="skel" style={dcStyle(("height:" + dcStr(v?.L?.imgH) + "px;flex:none"))}></div><div style={dcStyle("padding:12px;display:flex;flex-direction:column;gap:10px")}><div className="skel" style={dcStyle(("height:14px;width:" + dcStr(k?.w) + ";border-radius:6px"))}></div><div className="skel" style={dcStyle("height:14px;width:46%;border-radius:6px")}></div></div></div></React.Fragment>))}</div></>) : null}{Boolean(v?.noResults) ? (<><div style={dcStyle("height:280px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;color:#454F70")}><span style={dcStyle("width:72px;height:72px;border-radius:999px;background:#ECE4D8;display:flex;align-items:center;justify-content:center;color:#5B6585;margin-bottom:6px")}><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.search) == null || (v?.ic?.search) === false ? undefined : (v?.ic?.search) === true ? '' : String(v?.ic?.search)}></path></svg></span><div style={dcStyle("font-size:17px;font-weight:600;color:#162660")}>{Boolean(v?.regularEmpty) ? (<>{v?.hasSearchQuery ? ("No item matches “" + dcStr(v?.query) + "”") : "No products in stock yet"}</>) : null}{Boolean(v?.favEmpty) ? (<>{"No matching favorites"}</>) : null}</div><div style={dcStyle("font-size:15px")}>{Boolean(v?.regularEmpty) ? (<>{v?.hasSearchQuery ? "Check the code on the tag, or search by part of the name." : "Add products in Stock or switch categories to start selling."}</>) : null}{Boolean(v?.favEmpty) ? (<>{"Manage favorites to pin products, or clear filters."}</>) : null}</div><button className="bt" onClick={(typeof (v?.clearQuery) === 'function' ? (v?.clearQuery) : undefined) as any} style={dcStyle("height:44px;padding:0 8px;border:0;background:transparent;color:#2E46A0;font-size:15px;font-weight:600")}>{"Clear search"}</button></div></>) : null}{Boolean(v?.showGrid) ? (<><div className="orba-product-grid" style={dcStyle(("display:grid;grid-template-columns:repeat(" + dcStr(v?.L?.cols) + ",minmax(0,1fr));gap:12px"))}>{(v?.tiles || []).map((t: any, $index: number) => (<React.Fragment key={$index}><button className="tile" onClick={(typeof (t?.pick) === 'function' ? (t?.pick) : undefined) as any} aria-label={(t?.aria) == null || (t?.aria) === false ? undefined : (t?.aria) === true ? '' : String(t?.aria)} style={dcStyle(("height:" + dcStr(v?.L?.tileH) + "px;display:flex;flex-direction:column;padding:0;border:1px solid #E9E1D5;border-radius:16px;background:#ffffff;overflow:hidden;text-align:left"))}><span className="orba-product-art" style={dcStyle(("height:" + dcStr(v?.L?.imgH) + "px;width:100%;flex:none;position:relative;display:flex;align-items:center;justify-content:center;background:" + dcStr(t?.bg)))}>{t?.imageUrl ? (<img src={t.imageUrl} alt={dcStr(t?.name)} referrerPolicy="no-referrer" style={dcStyle("width:100%;height:100%;object-fit:cover;display:block")} />) : (<svg width={(v?.L?.artS) == null || (v?.L?.artS) === false ? undefined : (v?.L?.artS) === true ? '' : String(v?.L?.artS)} height={(v?.L?.artS) == null || (v?.L?.artS) === false ? undefined : (v?.L?.artS) === true ? '' : String(v?.L?.artS)} viewBox="0 0 120 120" aria-hidden="true"><ellipse cx="60" cy="111" rx="36" ry="4" fill="rgba(22,38,96,.10)"></ellipse><path d={(t?.art?.body) == null || (t?.art?.body) === false ? undefined : (t?.art?.body) === true ? '' : String(t?.art?.body)} fill={(t?.art?.fill) == null || (t?.art?.fill) === false ? undefined : (t?.art?.fill) === true ? '' : String(t?.art?.fill)} stroke="rgba(22,38,96,.22)" strokeWidth="1.2" strokeLinejoin="round"></path><path d={(t?.art?.shade) == null || (t?.art?.shade) === false ? undefined : (t?.art?.shade) === true ? '' : String(t?.art?.shade)} fill={(t?.art?.shadeCol) == null || (t?.art?.shadeCol) === false ? undefined : (t?.art?.shadeCol) === true ? '' : String(t?.art?.shadeCol)}></path><path d={(t?.art?.line) == null || (t?.art?.line) === false ? undefined : (t?.art?.line) === true ? '' : String(t?.art?.line)} fill="none" stroke={(t?.art?.lineCol) == null || (t?.art?.lineCol) === false ? undefined : (t?.art?.lineCol) === true ? '' : String(t?.art?.lineCol)} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"></path></svg>)}{Boolean(t?.locked) ? (<><span style={dcStyle("position:absolute;top:8px;left:8px;height:26px;padding:0 9px;border-radius:999px;background:#FFF3C4;color:#6B4E00;font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:5px")}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.lock) == null || (v?.ic?.lock) === false ? undefined : (v?.ic?.lock) === true ? '' : String(v?.ic?.lock)}></path></svg>{"By metre"}</span></>) : null}{Boolean(t?.hasDots) ? (<><span style={dcStyle("position:absolute;left:10px;bottom:8px;display:flex;gap:4px")}>{(t?.dots || []).map((d: any, $index: number) => (<React.Fragment key={$index}><span title={(d?.name) == null || (d?.name) === false ? undefined : (d?.name) === true ? '' : String(d?.name)} style={dcStyle(("width:12px;height:12px;border-radius:999px;background:" + dcStr(d?.c) + ";box-shadow:0 0 0 2px #ffffff,0 0 0 3px rgba(22,38,96,.18)"))}></span></React.Fragment>))}</span></>) : null}</span><span className="orba-product-info" style={dcStyle("flex:1;min-height:0;width:100%;display:flex;flex-direction:column;gap:8px;padding:10px 12px 12px")}><span className="orba-product-name" style={dcStyle("font-size:15px;font-weight:600;line-height:1.3;max-height:39px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical")}>{dcStr(t?.name)}</span><span className="orba-tile-sku">{dcStr(t?.sku)}</span><span className="orba-tile-price" style={dcStyle("margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:6px")}><span className="num" style={dcStyle("font-size:15px;font-weight:700;white-space:nowrap")}><span className="rs">{"Rs"}</span>{dcStr(t?.priceN)}<span style={dcStyle("font-size:13px;font-weight:500;color:#5B6585")}>{dcStr(t?.unit)}</span></span><span className="orba-product-availability" style={dcStyle(("display:flex;align-items:center;gap:5px;font-size:13px;font-weight:500;white-space:nowrap;color:" + dcStr(t?.stock?.fg)))}><span style={dcStyle(("width:7px;height:7px;border-radius:999px;background:" + dcStr(t?.stock?.dot)))}></span>{dcStr(t?.stock?.text)}</span></span></span></button></React.Fragment>))}</div></>) : null}</div>{Boolean(v?.keyStrip) ? (<><div style={dcStyle(("flex:none;height:44px;display:flex;align-items:center;gap:18px;padding:0 " + dcStr(v?.L?.pad) + "px;border-top:1px solid #E9E1D5;color:#5B6585;font-size:13px;white-space:nowrap;overflow:hidden"))}>{(v?.keys || []).map((k: any, $index: number) => (<React.Fragment key={$index}><span style={dcStyle("display:flex;align-items:center;gap:6px")}><kbd style={dcStyle("min-width:28px;height:22px;padding:0 5px;display:inline-flex;align-items:center;justify-content:center;border:1px solid #D9CFC0;border-bottom-width:2px;border-radius:6px;background:#ffffff;color:#454F70;font:600 13px Outfit,sans-serif")}>{dcStr(k?.k)}</kbd>{dcStr(k?.label)}</span></React.Fragment>))}{Boolean(v?.shiftNote) ? (<><span style={dcStyle("margin-left:auto")}>{(dcStr(v?.branchLabel) + " · " + dcStr(v?.staff?.short))}</span></>) : null}</div></>) : null}</main>{Boolean(v?.sheetScrim) ? (<><button aria-label="Close bill" tabIndex={-1} onClick={(typeof (v?.toggleBillSheet) === 'function' ? (v?.toggleBillSheet) : undefined) as any} style={dcStyle("position:absolute;inset:0;z-index:20;border:0;background:rgba(12,20,50,.45);animation:zfade .2s ease-out")}></button></>) : null}<aside aria-label="Current bill" style={dcStyle(("flex:none;display:flex;flex-direction:column;background:#ffffff;width:" + dcStr(v?.A?.w) + ";height:" + dcStr(v?.A?.h) + ";position:" + dcStr(v?.A?.pos) + ";left:0;right:0;bottom:0;border-left:" + dcStr(v?.A?.bl) + ";border-top:" + dcStr(v?.A?.bt) + ";border-radius:" + dcStr(v?.A?.radius) + ";box-shadow:" + dcStr(v?.A?.shadow) + ";z-index:" + dcStr(v?.A?.z) + ";overflow:hidden;transition:height .25s ease-out"))}>{Boolean(v?.L?.portrait) ? (<><div style={dcStyle("flex:none;height:96px;display:flex;align-items:center;gap:12px;padding:0 16px;border-bottom:1px solid #F6F0E7")}><button onClick={(typeof (v?.toggleBillSheet) === 'function' ? (v?.toggleBillSheet) : undefined) as any} aria-expanded={(v?.billSheetStr) == null || (v?.billSheetStr) === false ? undefined : (v?.billSheetStr) === true ? '' : String(v?.billSheetStr)} style={dcStyle("flex:1;min-width:0;height:64px;border:0;background:transparent;display:flex;align-items:center;gap:12px;text-align:left;padding:0")}><span style={dcStyle("width:44px;height:44px;flex:none;border-radius:999px;background:#F6F0E7;display:flex;align-items:center;justify-content:center;color:#454F70")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={dcStyle(("transform:rotate(" + dcStr(v?.A?.chevRot) + "deg);transition:transform .2s ease-out"))}><path d={(v?.ic?.down) == null || (v?.ic?.down) === false ? undefined : (v?.ic?.down) === true ? '' : String(v?.ic?.down)}></path></svg></span><span style={dcStyle("min-width:0;display:flex;flex-direction:column;gap:2px")}><span className="num" style={dcStyle("font-size:17px;font-weight:700;white-space:nowrap")}>{("Bill " + dcStr(v?.billNo) + " · " + dcStr(v?.countText))}</span><span style={dcStyle("font-size:13px;color:#5B6585;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{(dcStr(v?.custLine) + " · " + dcStr(v?.A?.verb))}</span></span></button>{Boolean(v?.A?.barCharge) ? (<><button className="bp" data-orba-key="F9" onClick={(typeof (v?.charge) === 'function' ? (v?.charge) : undefined) as any} disabled={Boolean(v?.empty)} style={dcStyle("height:64px;flex:none;padding:0 24px;border:0;border-radius:16px;background:#162660;color:#FFFFFF;font-size:18px;font-weight:700;box-shadow:inset 0 -1px 0 #2E46A0")}><span className="num">{"Charge "}<span className="rs">{"Rs"}</span>{dcStr(v?.totalN)}</span></button></>) : null}</div></>) : null}{Boolean(v?.A?.body) ? (<><div style={dcStyle("flex:1;min-height:0;display:flex;flex-direction:column")}><div style={dcStyle(("height:" + dcStr(v?.L?.billHead) + "px;flex:none;display:flex;align-items:center;gap:2px;padding:0 8px 0 18px;border-bottom:1px solid #F6F0E7"))}><div style={dcStyle("flex:1;min-width:0;display:flex;align-items:center;gap:8px")}><h1 className="num" style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:20px;font-weight:700;letter-spacing:-0.01em;white-space:nowrap")}>{("Bill " + dcStr(v?.billNo))}</h1><span style={dcStyle("height:24px;padding:0 9px;border-radius:999px;background:#F6F0E7;color:#454F70;font-size:13px;font-weight:600;display:inline-flex;align-items:center")}>{"Draft"}</span></div>{Boolean(v?.livePlus) ? (<><button className="bi" data-orba-key="F8" onClick={(typeof (v?.holdBill) === 'function' ? (v?.holdBill) : undefined) as any} aria-label={(v?.holdAria) == null || (v?.holdAria) === false ? undefined : (v?.holdAria) === true ? '' : String(v?.holdAria)} style={dcStyle("width:58px;height:60px;flex:none;position:relative;border:0;border-radius:12px;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;color:#454F70;font-size:13px;font-weight:600")}><span className="ring" style={dcStyle("width:34px;height:34px;border-radius:999px;background:#F6F0E7;display:flex;align-items:center;justify-content:center")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.hold) == null || (v?.ic?.hold) === false ? undefined : (v?.ic?.hold) === true ? '' : String(v?.ic?.hold)}></path></svg></span>{"Hold "}{Boolean(v?.hasHeld) ? (<><span className="num" aria-hidden="true" style={dcStyle("position:absolute;top:2px;right:6px;min-width:22px;height:22px;padding:0 6px;border-radius:999px;background:#162660;color:#ffffff;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 2px #ffffff")}>{dcStr(v?.heldCount)}</span></>) : null}</button></>) : null}<button className="bi" onClick={(typeof (v?.openReturns) === 'function' ? (v?.openReturns) : undefined) as any} aria-label="Return or exchange" style={dcStyle("width:58px;height:60px;flex:none;border:0;border-radius:12px;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;color:#454F70;font-size:13px;font-weight:600")}><span className="ring" style={dcStyle("width:34px;height:34px;border-radius:999px;background:#F6F0E7;display:flex;align-items:center;justify-content:center")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.ret) == null || (v?.ic?.ret) === false ? undefined : (v?.ic?.ret) === true ? '' : String(v?.ic?.ret)}></path></svg></span>{"Return "}</button><button className="bi" onClick={(typeof (v?.askClear) === 'function' ? (v?.askClear) : undefined) as any} disabled={Boolean(v?.empty)} aria-label="Clear bill" style={dcStyle(("width:58px;height:60px;flex:none;border:0;border-radius:12px;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;color:#454F70;font-size:13px;font-weight:600;opacity:" + dcStr(v?.clearOpacity)))}><span className="ring" style={dcStyle("width:34px;height:34px;border-radius:999px;background:#F6F0E7;display:flex;align-items:center;justify-content:center")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.clear) == null || (v?.ic?.clear) === false ? undefined : (v?.ic?.clear) === true ? '' : String(v?.ic?.clear)}></path></svg></span>{"Clear "}</button></div><div style={dcStyle("flex:none;padding:12px 16px 4px")}>{Boolean(v?.noCustomer) ? (<><button className="bs" data-orba-key="F4" onClick={(typeof (v?.openCustomer) === 'function' ? (v?.openCustomer) : undefined) as any} style={dcStyle("width:100%;height:56px;display:flex;align-items:center;gap:12px;padding:0 12px;border:1px dashed #D9CFC0;border-radius:14px;background:#ffffff;text-align:left")}><span style={dcStyle("width:36px;height:36px;flex:none;border-radius:999px;background:#F6F0E7;display:flex;align-items:center;justify-content:center;color:#454F70")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.userPlus) == null || (v?.ic?.userPlus) === false ? undefined : (v?.ic?.userPlus) === true ? '' : String(v?.ic?.userPlus)}></path></svg></span><span style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;gap:1px")}><span style={dcStyle("font-size:15px;font-weight:600")}>{"Add customer"}</span><span style={dcStyle("font-size:13px;color:#5B6585;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{"Walk-in · optional customer details"}</span></span>{Boolean(v?.keyboard) ? (<><kbd style={dcStyle("min-width:28px;height:24px;padding:0 6px;display:inline-flex;align-items:center;justify-content:center;border:1px solid #D9CFC0;border-bottom-width:2px;border-radius:6px;background:#ffffff;color:#454F70;font:600 13px Outfit,sans-serif")}>{"F4"}</kbd></>) : null}<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5B6585" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.right) == null || (v?.ic?.right) === false ? undefined : (v?.ic?.right) === true ? '' : String(v?.ic?.right)}></path></svg></button></>) : null}{Boolean(v?.hasCustomer) ? (<><div style={dcStyle("height:60px;display:flex;align-items:center;gap:4px;padding:0 4px 0 0;border:1px solid #E9E1D5;border-radius:14px;background:#F8F2E9")}><button className="row" data-orba-key="F4" onClick={(typeof (v?.openCustomer) === 'function' ? (v?.openCustomer) : undefined) as any} aria-label={("Change customer · " + dcStr(v?.cust?.name))} style={dcStyle("flex:1;min-width:0;height:56px;display:flex;align-items:center;gap:10px;padding:0 6px 0 10px;border:0;border-radius:12px;background:transparent;text-align:left")}><span style={dcStyle("width:36px;height:36px;flex:none;border-radius:999px;background:#162660;color:#ffffff;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700")}>{dcStr(v?.cust?.ini)}</span><span style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;gap:2px")}><span style={dcStyle("font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(v?.cust?.name)}</span><span style={dcStyle("display:flex;align-items:center;gap:6px;font-size:13px;color:#5B6585;white-space:nowrap;min-width:0")}><span className="num">{dcStr(v?.cust?.phone)}</span><span className="num" style={dcStyle(("height:20px;padding:0 7px;border-radius:999px;background:" + dcStr(v?.cust?.chip?.bg) + ";color:" + dcStr(v?.cust?.chip?.fg) + ";font-weight:600;display:inline-flex;align-items:center"))}>{dcStr(v?.cust?.chip?.text)}</span></span></span></button><button onClick={(typeof (v?.removeCustomer) === 'function' ? (v?.removeCustomer) : undefined) as any} aria-label="Remove customer from bill" style={dcStyle("width:44px;height:44px;flex:none;border:0;border-radius:999px;background:transparent;color:#5B6585;display:flex;align-items:center;justify-content:center")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.x) == null || (v?.ic?.x) === false ? undefined : (v?.ic?.x) === true ? '' : String(v?.ic?.x)}></path></svg></button></div></>) : null}</div><div style={dcStyle("flex:1;min-height:0;overflow:auto;padding:0 16px")}>{Boolean(v?.empty) ? (<><div style={dcStyle("height:100%;min-height:200px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;text-align:center;padding:16px")}><span style={dcStyle("width:72px;height:72px;border-radius:999px;background:#F6F0E7;display:flex;align-items:center;justify-content:center;color:#5B6585;margin-bottom:8px")}><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.scan) == null || (v?.ic?.scan) === false ? undefined : (v?.ic?.scan) === true ? '' : String(v?.ic?.scan)}></path></svg></span><div style={dcStyle("font-size:17px;font-weight:600")}>{"Bill is empty"}</div><div style={dcStyle("font-size:15px;color:#454F70;line-height:1.5")}>{"Scan a barcode or select a product."}</div>{Boolean(v?.hasHeld) ? (<><button className="bt" onClick={(typeof (v?.openHeld) === 'function' ? (v?.openHeld) : undefined) as any} style={dcStyle("height:44px;padding:0 8px;border:0;background:transparent;color:#2E46A0;font-size:15px;font-weight:600")}><span className="num">{("Recall a held bill (" + dcStr(v?.heldCount) + ")")}</span></button></>) : null}</div></>) : null}{(v?.lines || []).map((l: any, $index: number) => (<React.Fragment key={$index}><div style={dcStyle(("border-bottom:1px solid #F6F0E7;border-radius:10px;animation:" + dcStr(l?.anim)))}>{Boolean(l?.normal) ? (<><div style={dcStyle("padding:10px 0 10px;display:flex;flex-direction:column;gap:8px")}><button className="row" onClick={(typeof (l?.edit) === 'function' ? (l?.edit) : undefined) as any} aria-label={("Edit line · " + dcStr(l?.name) + " · " + dcStr(l?.variant))} style={dcStyle("width:100%;display:flex;gap:12px;align-items:center;padding:4px;border:0;border-radius:10px;background:transparent;text-align:left")}><span style={dcStyle(("width:40px;height:40px;flex:none;border-radius:10px;background:" + dcStr(l?.bg) + ";display:flex;align-items:center;justify-content:center;overflow:hidden"))}>{l?.imageUrl ? (<img src={l.imageUrl} alt={dcStr(l?.name)} referrerPolicy="no-referrer" style={dcStyle("width:100%;height:100%;object-fit:cover;display:block")} />) : (<svg width="36" height="36" viewBox="0 0 120 120" aria-hidden="true"><path d={(l?.art?.body) == null || (l?.art?.body) === false ? undefined : (l?.art?.body) === true ? '' : String(l?.art?.body)} fill={(l?.art?.fill) == null || (l?.art?.fill) === false ? undefined : (l?.art?.fill) === true ? '' : String(l?.art?.fill)} stroke="rgba(22,38,96,.25)" strokeWidth="2"></path><path d={(l?.art?.shade) == null || (l?.art?.shade) === false ? undefined : (l?.art?.shade) === true ? '' : String(l?.art?.shade)} fill={(l?.art?.shadeCol) == null || (l?.art?.shadeCol) === false ? undefined : (l?.art?.shadeCol) === true ? '' : String(l?.art?.shadeCol)}></path><path d={(l?.art?.line) == null || (l?.art?.line) === false ? undefined : (l?.art?.line) === true ? '' : String(l?.art?.line)} fill="none" stroke={(l?.art?.lineCol) == null || (l?.art?.lineCol) === false ? undefined : (l?.art?.lineCol) === true ? '' : String(l?.art?.lineCol)} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"></path></svg>)}</span><span style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;gap:2px")}><span style={dcStyle("font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(l?.name)}</span><span style={dcStyle("font-size:13px;color:#5B6585;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{(dcStr(l?.variant) + " · ")}<span className="mono">{dcStr(l?.sku)}</span></span></span><span className="num" style={dcStyle("font-size:15px;font-weight:700;white-space:nowrap")}><span className="rs">{"Rs"}</span>{dcStr(l?.totalN)}</span></button><div style={dcStyle("display:flex;align-items:center;gap:10px;padding-left:56px")}><div role="group" aria-label="Quantity" style={dcStyle("display:flex;align-items:center;border:1px solid #D9CFC0;border-radius:12px;overflow:hidden;flex:none")}><button onClick={(typeof (l?.dec) === 'function' ? (l?.dec) : undefined) as any} aria-label={(l?.decAria) == null || (l?.decAria) === false ? undefined : (l?.decAria) === true ? '' : String(l?.decAria)} style={dcStyle("width:44px;height:44px;border:0;background:#ffffff;display:flex;align-items:center;justify-content:center")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={(v?.ic?.minus) == null || (v?.ic?.minus) === false ? undefined : (v?.ic?.minus) === true ? '' : String(v?.ic?.minus)}></path></svg></button><span className="num" aria-live="polite" style={dcStyle(("min-width:32px;text-align:center;font-size:15px;font-weight:700;display:inline-block;animation:" + dcStr(l?.qtyAnim)))}>{dcStr(l?.qty)}</span><button onClick={(typeof (l?.inc) === 'function' ? (l?.inc) : undefined) as any} aria-label="Add one more" style={dcStyle("width:44px;height:44px;border:0;background:#ffffff;display:flex;align-items:center;justify-content:center")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={(v?.ic?.plus) == null || (v?.ic?.plus) === false ? undefined : (v?.ic?.plus) === true ? '' : String(v?.ic?.plus)}></path></svg></button></div><span className="num" style={dcStyle("font-size:13px;color:#5B6585;white-space:nowrap")}><span className="rs">{"Rs"}</span>{(dcStr(l?.eachN) + " each")}</span>{Boolean(l?.hasDisc) ? (<><span className="num" style={dcStyle("height:22px;padding:0 7px;border-radius:999px;background:#E8F6EE;color:#14532D;font-size:13px;font-weight:600;display:inline-flex;align-items:center;white-space:nowrap")}>{("−" + dcStr(l?.discN))}</span></>) : null}{Boolean(l?.hasNote) ? (<><span title={(l?.note) == null || (l?.note) === false ? undefined : (l?.note) === true ? '' : String(l?.note)} style={dcStyle("height:22px;padding:0 7px;border-radius:999px;background:#EAF2FD;color:#24398A;font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:4px")}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.note) == null || (v?.ic?.note) === false ? undefined : (v?.ic?.note) === true ? '' : String(v?.ic?.note)}></path></svg>{"Note"}</span></>) : null}</div></div></>) : null}{Boolean(l?.confirming) ? (<><div role="alert" style={dcStyle("margin:8px 0;padding:10px 10px 10px 14px;display:flex;align-items:center;gap:8px;background:#FDF0EF;border-radius:12px;animation:zfade .15s ease-out")}><span style={dcStyle("flex:1;min-width:0;font-size:15px;font-weight:600;color:#B42318;line-height:1.3")}>{("Remove " + dcStr(l?.name) + "?")}</span><button className="bs" onClick={(typeof (l?.keep) === 'function' ? (l?.keep) : undefined) as any} style={dcStyle("height:44px;padding:0 14px;border:1px solid #D9CFC0;border-radius:12px;background:#ffffff;font-size:15px;font-weight:600")}>{"Keep"}</button><button className="bd" onClick={(typeof (l?.remove) === 'function' ? (l?.remove) : undefined) as any} style={dcStyle("height:44px;padding:0 14px;border:0;border-radius:12px;background:#B42318;color:#ffffff;font-size:15px;font-weight:600")}>{"Remove"}</button></div></>) : null}</div></React.Fragment>))}</div>{Boolean(v?.fullFooter) ? (<><div style={dcStyle("flex:none;padding:12px 16px 16px;border-top:1px solid #E9E1D5;display:flex;flex-direction:column;gap:10px")}><div style={dcStyle(("display:grid;grid-template-columns:repeat(" + dcStr(v?.footCols) + ",minmax(0,1fr));gap:8px"))}>{Boolean(v?.livePlus) ? (<><button className="bs" data-orba-key="F6" onClick={(typeof (v?.openDiscount) === 'function' ? (v?.openDiscount) : undefined) as any} disabled={Boolean(v?.empty)} style={dcStyle("height:48px;border:1px solid #D9CFC0;border-radius:12px;background:#ffffff;font-size:15px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:8px")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.percent) == null || (v?.ic?.percent) === false ? undefined : (v?.ic?.percent) === true ? '' : String(v?.ic?.percent)}></path></svg>{dcStr(v?.discBtn)}</button></>) : null}<button className="bs" onClick={(typeof (v?.toggleNote) === 'function' ? (v?.toggleNote) : undefined) as any} disabled={Boolean(v?.empty)} aria-expanded={(v?.noteOpenStr) == null || (v?.noteOpenStr) === false ? undefined : (v?.noteOpenStr) === true ? '' : String(v?.noteOpenStr)} style={dcStyle("height:48px;border:1px solid #D9CFC0;border-radius:12px;background:#ffffff;font-size:15px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:8px")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.note) == null || (v?.ic?.note) === false ? undefined : (v?.ic?.note) === true ? '' : String(v?.ic?.note)}></path></svg>{dcStr(v?.noteBtn)}</button></div>{Boolean(v?.noteOpen) ? (<><div><label htmlFor="bill-note" className="sr">{"Bill note"}</label><div className="field" style={dcStyle("height:48px;display:flex;align-items:center;border:1px solid #D9CFC0;border-radius:12px;padding:0 12px")}><input id="bill-note" value={dcStr(v?.billNote)} onChange={(typeof (v?.onBillNote) === 'function' ? (v?.onBillNote) : undefined) as any} placeholder="Note on this bill, e.g. Pick up on Saturday" style={dcStyle("flex:1;min-width:0;border:0;outline:0;background:transparent;font-size:16px")} /></div></div></>) : null}<div style={dcStyle("display:flex;flex-direction:column;gap:6px;font-size:15px;color:#454F70")}><div style={dcStyle("display:flex;justify-content:space-between;gap:8px")}><span className="num">{("Subtotal · " + dcStr(v?.countText))}</span><span className="num"><span className="rs">{"Rs"}</span>{dcStr(v?.subtotalN)}</span></div>{Boolean(v?.hasDiscount) ? (<><div style={dcStyle("display:flex;justify-content:space-between;gap:8px")}><span>{("Discount · " + dcStr(v?.discLabel))}</span><span className="num" style={dcStyle("color:#14532D;font-weight:600")}>{"−"}<span className="rs">{"Rs"}</span>{dcStr(v?.discountN)}</span></div></>) : null}{Boolean(v?.fbrTax) ? (<><div style={dcStyle("display:flex;justify-content:space-between;gap:8px")}><span>{"Value before sales tax"}</span><span className="num"><span className="rs">{"Rs"}</span>{dcStr(v?.preTaxN)}</span></div><div style={dcStyle("display:flex;justify-content:space-between;gap:8px")}><span>{dcStr(v?.taxLabel)}</span><span className="num"><span className="rs">{"Rs"}</span>{dcStr(v?.taxN)}</span></div><div style={dcStyle("display:flex;justify-content:space-between;gap:8px")}><span>{"FBR POS fee"}</span><span className="num"><span className="rs">{"Rs"}</span>{dcStr(v?.feeN)}</span></div></>) : null}{Boolean(v?.noTax) ? (<><div style={dcStyle("display:flex;justify-content:space-between;gap:8px")}><span>{"Sales tax"}</span><span>{"Not applied · non-tax bill"}</span></div></>) : null}{Boolean(v?.hasRound) ? (<><div style={dcStyle("display:flex;justify-content:space-between;gap:8px")}><span>{"Rounding"}</span><span className="num">{dcStr(v?.rndN)}</span></div></>) : null}</div><div style={dcStyle("display:flex;justify-content:space-between;align-items:flex-end;gap:8px")}><span style={dcStyle("display:flex;flex-direction:column;gap:6px")}><span style={dcStyle("font-size:17px;font-weight:600")}>{"Total"}</span>{Boolean(v?.hasDiscount) ? (<><span className="num" style={dcStyle("height:24px;padding:0 9px;border-radius:999px;background:#E8F6EE;color:#14532D;font-size:13px;font-weight:600;display:inline-flex;align-items:center")}>{("You save Rs " + dcStr(v?.saveN))}</span></>) : null}</span><span className="num" style={dcStyle("font-family:Outfit,sans-serif;font-size:34px;font-weight:700;letter-spacing:-0.02em;line-height:1")}><span className="rs">{"Rs"}</span>{dcStr(v?.totalN)}</span></div><button className="bp" data-orba-key="F9" onClick={(typeof (v?.charge) === 'function' ? (v?.charge) : undefined) as any} disabled={Boolean(v?.empty)} style={dcStyle("height:64px;border:0;border-radius:16px;background:#162660;color:#FFFFFF;font-size:20px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:12px;box-shadow:inset 0 -1px 0 #2E46A0")}><span className="num">{"Charge "}<span className="rs">{"Rs"}</span>{dcStr(v?.totalN)}</span>{Boolean(v?.keyboard) ? (<><kbd style={dcStyle("min-width:30px;height:24px;padding:0 6px;display:inline-flex;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.5);border-bottom-width:2px;border-radius:6px;background:rgba(255,255,255,.14);color:#FFFFFF;font:600 13px Outfit,sans-serif")}>{"F9"}</kbd></>) : null}</button>{Boolean(v?.empty) ? (<><div style={dcStyle("margin-top:-4px;font-size:13px;color:#5B6585;text-align:center")}>{"Add an item to charge"}</div></>) : null}</div></>) : null}{Boolean(v?.compactFooter) ? (<><div style={dcStyle("flex:none;padding:6px 14px 14px;border-top:1px solid #E9E1D5;display:flex;flex-direction:column;gap:6px")}><div style={dcStyle("display:flex;align-items:center;gap:2px;font-size:13px;color:#454F70")}><span className="num" style={dcStyle("flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(v?.compactLine)}</span>{Boolean(v?.livePlus) ? (<><button className="bt" data-orba-key="F6" onClick={(typeof (v?.openDiscount) === 'function' ? (v?.openDiscount) : undefined) as any} disabled={Boolean(v?.empty)} style={dcStyle("height:44px;flex:none;padding:0 6px;border:0;background:transparent;color:#2E46A0;font-size:13px;font-weight:600;display:flex;align-items:center;gap:4px")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.percent) == null || (v?.ic?.percent) === false ? undefined : (v?.ic?.percent) === true ? '' : String(v?.ic?.percent)}></path></svg>{"Discount"}</button></>) : null}<button className="bt" onClick={(typeof (v?.toggleNote) === 'function' ? (v?.toggleNote) : undefined) as any} disabled={Boolean(v?.empty)} style={dcStyle("height:44px;flex:none;padding:0 6px;border:0;background:transparent;color:#2E46A0;font-size:13px;font-weight:600;display:flex;align-items:center;gap:4px")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.note) == null || (v?.ic?.note) === false ? undefined : (v?.ic?.note) === true ? '' : String(v?.ic?.note)}></path></svg>{"Note"}</button></div>{Boolean(v?.noteOpen) ? (<><div className="field" style={dcStyle("height:44px;display:flex;align-items:center;border:1px solid #D9CFC0;border-radius:12px;padding:0 12px")}><input aria-label="Bill note" value={dcStr(v?.billNote)} onChange={(typeof (v?.onBillNote) === 'function' ? (v?.onBillNote) : undefined) as any} placeholder="Note on this bill" style={dcStyle("flex:1;min-width:0;border:0;outline:0;background:transparent;font-size:16px")} /></div></>) : null}<button className="bp" data-orba-key="F9" onClick={(typeof (v?.charge) === 'function' ? (v?.charge) : undefined) as any} disabled={Boolean(v?.empty)} style={dcStyle("height:56px;border:0;border-radius:14px;background:#162660;color:#FFFFFF;font-size:18px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:12px;box-shadow:inset 0 -1px 0 #2E46A0")}><span className="num">{"Charge "}<span className="rs">{"Rs"}</span>{dcStr(v?.totalN)}</span>{Boolean(v?.keyboard) ? (<><kbd style={dcStyle("min-width:30px;height:24px;padding:0 6px;display:inline-flex;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.5);border-bottom-width:2px;border-radius:6px;background:rgba(255,255,255,.14);color:#FFFFFF;font:600 13px Outfit,sans-serif")}>{"F9"}</kbd></>) : null}</button>{Boolean(v?.empty) ? (<><div style={dcStyle("font-size:13px;color:#5B6585;text-align:center")}>{"Add an item to charge"}</div></>) : null}</div></>) : null}</div></>) : null}</aside></div>{Boolean(v?.ov?.size) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:50;background:rgba(12,20,50,.5);display:flex;align-items:center;justify-content:center;padding:16px;animation:zfade .2s ease-out")}><div role="dialog" aria-modal="true" aria-labelledby="size-title" style={dcStyle("width:680px;max-width:100%;max-height:100%;overflow:auto;background:#ffffff;border-radius:22px;box-shadow:0 24px 64px rgba(12,20,50,.3);display:flex;flex-direction:column;animation:zsheet .25s ease-out")}><div style={dcStyle("display:flex;gap:16px;padding:18px 18px 14px 20px;align-items:center")}><span style={dcStyle(("width:88px;height:88px;flex:none;border-radius:16px;background:" + dcStr(v?.sh?.bg) + ";display:flex;align-items:center;justify-content:center;overflow:hidden"))}>{v?.sh?.imageUrl ? (<img src={v.sh.imageUrl} alt={dcStr(v?.sh?.name)} referrerPolicy="no-referrer" style={dcStyle("width:100%;height:100%;object-fit:cover;display:block")} />) : (<svg width="78" height="78" viewBox="0 0 120 120" aria-hidden="true"><path d={(v?.sh?.art?.body) == null || (v?.sh?.art?.body) === false ? undefined : (v?.sh?.art?.body) === true ? '' : String(v?.sh?.art?.body)} fill={(v?.sh?.art?.fill) == null || (v?.sh?.art?.fill) === false ? undefined : (v?.sh?.art?.fill) === true ? '' : String(v?.sh?.art?.fill)} stroke="rgba(22,38,96,.22)" strokeWidth="1.4" strokeLinejoin="round"></path><path d={(v?.sh?.art?.shade) == null || (v?.sh?.art?.shade) === false ? undefined : (v?.sh?.art?.shade) === true ? '' : String(v?.sh?.art?.shade)} fill={(v?.sh?.art?.shadeCol) == null || (v?.sh?.art?.shadeCol) === false ? undefined : (v?.sh?.art?.shadeCol) === true ? '' : String(v?.sh?.art?.shadeCol)}></path><path d={(v?.sh?.art?.line) == null || (v?.sh?.art?.line) === false ? undefined : (v?.sh?.art?.line) === true ? '' : String(v?.sh?.art?.line)} fill="none" stroke={(v?.sh?.art?.lineCol) == null || (v?.sh?.art?.lineCol) === false ? undefined : (v?.sh?.art?.lineCol) === true ? '' : String(v?.sh?.art?.lineCol)} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"></path></svg>)}</span><div style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;gap:4px")}><h2 id="size-title" style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:20px;font-weight:700;letter-spacing:-0.01em")}>{dcStr(v?.sh?.name)}</h2><div className="num" style={dcStyle("font-size:15px;color:#454F70")}><span className="rs">{"Rs"}</span>{(dcStr(v?.sh?.priceN) + " · " + dcStr(v?.sh?.skuCount))}</div>{Boolean(v?.sh?.chart) ? (<><button className="bt" onClick={(typeof (v?.sh?.toggleChart) === 'function' ? (v?.sh?.toggleChart) : undefined) as any} aria-expanded={(v?.sh?.chartOpenStr) == null || (v?.sh?.chartOpenStr) === false ? undefined : (v?.sh?.chartOpenStr) === true ? '' : String(v?.sh?.chartOpenStr)} style={dcStyle("align-self:flex-start;height:36px;margin-left:-4px;padding:0 4px;border:0;background:transparent;color:#2E46A0;font-size:15px;font-weight:600;display:flex;align-items:center;gap:6px")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.ruler) == null || (v?.ic?.ruler) === false ? undefined : (v?.ic?.ruler) === true ? '' : String(v?.ic?.ruler)}></path></svg>{dcStr(v?.sh?.chartLabel)}</button></>) : null}</div><button onClick={(typeof (v?.closeOverlay) === 'function' ? (v?.closeOverlay) : undefined) as any} aria-label="Close" style={dcStyle("width:44px;height:44px;flex:none;align-self:flex-start;border:0;border-radius:999px;background:#F6F0E7;display:flex;align-items:center;justify-content:center")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={(v?.ic?.x) == null || (v?.ic?.x) === false ? undefined : (v?.ic?.x) === true ? '' : String(v?.ic?.x)}></path></svg></button></div>{Boolean(v?.sh?.chartOpen) ? (<><div style={dcStyle("margin:0 24px 12px;border:1px solid #E9E1D5;border-radius:14px;overflow:hidden;animation:zfade .15s ease-out")}><div style={dcStyle(("display:grid;grid-template-columns:150px repeat(" + dcStr(v?.sh?.chartCols) + ",minmax(0,1fr));font-size:13px"))}><div style={dcStyle("padding:8px 12px;background:#F1E4D1;font-weight:600;color:#454F70")}>{"Size"}</div>{(v?.sh?.chartRows || []).map((c: any, $index: number) => (<React.Fragment key={$index}><div className="num" style={dcStyle("padding:8px 6px;background:#F1E4D1;font-weight:700;text-align:center")}>{dcStr(c?.size)}</div></React.Fragment>))}<div style={dcStyle("padding:8px 12px;color:#454F70")}>{dcStr(v?.sh?.chartMeasure)}</div>{(v?.sh?.chartRows || []).map((c: any, $index: number) => (<React.Fragment key={$index}><div className="num" style={dcStyle("padding:8px 6px;text-align:center")}>{dcStr(c?.v)}</div></React.Fragment>))}</div></div></>) : null}<div style={dcStyle("padding:2px 24px 18px;display:flex;flex-direction:column;gap:16px")}><div><div style={dcStyle("font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#5B6585")}>{"Colour"}</div><div style={dcStyle("display:flex;flex-wrap:wrap;gap:8px;margin-top:8px")}>{(v?.sh?.colours || []).map((c: any, $index: number) => (<React.Fragment key={$index}><button className="opt" onClick={(typeof (c?.pick) === 'function' ? (c?.pick) : undefined) as any} aria-pressed={(c?.selected) == null || (c?.selected) === false ? undefined : (c?.selected) === true ? '' : String(c?.selected)} style={dcStyle(("height:48px;padding:0 14px;border-radius:12px;border:" + dcStr(c?.border) + ";background:" + dcStr(c?.bgc) + ";display:flex;align-items:center;gap:10px;font-size:15px;font-weight:600"))}><span style={dcStyle(("width:18px;height:18px;border-radius:999px;background:" + dcStr(c?.swatch) + ";box-shadow:inset 0 0 0 1px rgba(22,30,60,.2)"))}></span>{dcStr(c?.label)}<span className="num" style={dcStyle(("font-size:13px;font-weight:500;color:" + dcStr(c?.leftFg)))}>{dcStr(c?.left)}</span></button></React.Fragment>))}</div></div>{Boolean(v?.sh?.hasSizes) ? (<><div><div style={dcStyle("font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#5B6585")}>{dcStr(v?.sh?.sizeLabel)}</div><div style={dcStyle("display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin-top:8px")}>{(v?.sh?.sizes || []).map((z: any, $index: number) => (<React.Fragment key={$index}><button className="opt" onClick={(typeof (z?.pick) === 'function' ? (z?.pick) : undefined) as any} aria-pressed={(z?.selected) == null || (z?.selected) === false ? undefined : (z?.selected) === true ? '' : String(z?.selected)} aria-label={(z?.aria) == null || (z?.aria) === false ? undefined : (z?.aria) === true ? '' : String(z?.aria)} style={dcStyle(("height:64px;border-radius:12px;border:" + dcStr(z?.border) + ";background:" + dcStr(z?.bgc) + ";display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px"))}><span className="num" style={dcStyle(("font-size:17px;font-weight:700;color:" + dcStr(z?.fg)))}>{dcStr(z?.label)}</span><span className="num" style={dcStyle(("font-size:13px;font-weight:500;color:" + dcStr(z?.subFg) + ";display:flex;align-items:center;gap:3px"))}>{Boolean(z?.out) ? (<><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.bag) == null || (v?.ic?.bag) === false ? undefined : (v?.ic?.bag) === true ? '' : String(v?.ic?.bag)}></path></svg></>) : null}{dcStr(z?.left)}</span></button></React.Fragment>))}</div></div></>) : null}{Boolean(v?.sh?.soldOut) ? (<><div style={dcStyle("display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:14px;background:#FFF3C4;color:#6B4E00;font-size:15px;line-height:1.45")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={dcStyle("flex:none;margin-top:1px")}><path d={(v?.ic?.warn) == null || (v?.ic?.warn) === false ? undefined : (v?.ic?.warn) === true ? '' : String(v?.ic?.warn)}></path></svg><span><strong style={dcStyle("font-weight:600")}>{dcStr(v?.sh?.soldOutTitle)}</strong>{" Take the customer’s number and we’ll keep it in Orders as a draft request."}</span></div></>) : null}{Boolean(v?.sh?.inStockSel) ? (<><div style={dcStyle("display:flex;align-items:center;gap:16px;padding:12px 12px 12px 16px;border-radius:14px;background:#F1E4D1")}><div style={dcStyle("flex:1;min-width:0")}><div className="mono" style={dcStyle("font-size:15px")}>{dcStr(v?.sh?.selSku)}</div><div className="num" style={dcStyle("font-size:13px;color:#454F70;margin-top:3px")}>{dcStr(v?.sh?.stockLine)}</div></div><div role="group" aria-label="Quantity" style={dcStyle("display:flex;align-items:center;border:1px solid #D9CFC0;border-radius:12px;overflow:hidden;background:#ffffff")}><button onClick={(typeof (v?.sh?.decQty) === 'function' ? (v?.sh?.decQty) : undefined) as any} aria-label="One fewer" style={dcStyle("width:44px;height:44px;border:0;background:#ffffff;display:flex;align-items:center;justify-content:center")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={(v?.ic?.minus) == null || (v?.ic?.minus) === false ? undefined : (v?.ic?.minus) === true ? '' : String(v?.ic?.minus)}></path></svg></button><span className="num" style={dcStyle("min-width:34px;text-align:center;font-size:15px;font-weight:700")}>{dcStr(v?.sh?.qty)}</span><button onClick={(typeof (v?.sh?.incQty) === 'function' ? (v?.sh?.incQty) : undefined) as any} aria-label="One more" style={dcStyle("width:44px;height:44px;border:0;background:#ffffff;display:flex;align-items:center;justify-content:center")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={(v?.ic?.plus) == null || (v?.ic?.plus) === false ? undefined : (v?.ic?.plus) === true ? '' : String(v?.ic?.plus)}></path></svg></button></div></div></>) : null}</div><div style={dcStyle("display:flex;gap:10px;padding:14px 24px 22px;border-top:1px solid #F6F0E7")}><button className="bs" onClick={(typeof (v?.closeOverlay) === 'function' ? (v?.closeOverlay) : undefined) as any} style={dcStyle("height:56px;padding:0 24px;border:1px solid #D9CFC0;border-radius:14px;background:#ffffff;font-size:16px;font-weight:600")}>{"Cancel"}</button>{Boolean(v?.sh?.soldOut) ? (<><button className="bs" onClick={(typeof (v?.sh?.order) === 'function' ? (v?.sh?.order) : undefined) as any} style={dcStyle("flex:1;height:56px;border:1px solid #D9CFC0;border-radius:14px;background:#ffffff;font-size:17px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:8px")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.bag) == null || (v?.ic?.bag) === false ? undefined : (v?.ic?.bag) === true ? '' : String(v?.ic?.bag)}></path></svg>{"Order for customer"}</button></>) : null}{Boolean(v?.sh?.notSoldOut) ? (<><div style={dcStyle("flex:1;display:flex;flex-direction:column;gap:4px")}><button className="bp" onClick={(typeof (v?.sh?.add) === 'function' ? (v?.sh?.add) : undefined) as any} disabled={Boolean(v?.sh?.cantAdd)} style={dcStyle("height:56px;border:0;border-radius:14px;background:#162660;color:#FFFFFF;font-size:17px;font-weight:700;box-shadow:inset 0 -1px 0 #2E46A0")}><span className="num">{dcStr(v?.sh?.addPre)}{Boolean(v?.sh?.chosen) ? (<>{" · "}<span className="rs">{"Rs"}</span>{dcStr(v?.sh?.addN)}</>) : null}</span></button>{Boolean(v?.sh?.cantAdd) ? (<><span style={dcStyle("font-size:13px;color:#5B6585;text-align:center")}>{dcStr(v?.sh?.why)}</span></>) : null}</div></>) : null}</div></div></div></>) : null}{Boolean(v?.ov?.unknown) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:50;background:rgba(12,20,50,.5);display:flex;align-items:center;justify-content:center;padding:16px;animation:zfade .2s ease-out")}><div role="alertdialog" aria-modal="true" aria-labelledby="unk-title" style={dcStyle("width:520px;max-width:100%;background:#ffffff;border-radius:22px;box-shadow:0 24px 64px rgba(12,20,50,.3);padding:24px;display:flex;flex-direction:column;gap:16px;animation:zsheet .25s ease-out")}><div style={dcStyle("display:flex;align-items:flex-start;gap:14px")}><span style={dcStyle("width:52px;height:52px;flex:none;border-radius:999px;background:#FDF0EF;color:#B42318;display:flex;align-items:center;justify-content:center")}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.scan) == null || (v?.ic?.scan) === false ? undefined : (v?.ic?.scan) === true ? '' : String(v?.ic?.scan)}></path></svg></span><div style={dcStyle("flex:1;min-width:0")}><h2 id="unk-title" style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:20px;font-weight:700")}>{"Barcode not found"}</h2><div className="mono" style={dcStyle("margin-top:6px;font-size:17px;letter-spacing:.04em")}>{dcStr(v?.unknownCode)}</div></div><button onClick={(typeof (v?.closeOverlay) === 'function' ? (v?.closeOverlay) : undefined) as any} aria-label="Close" style={dcStyle("width:44px;height:44px;flex:none;border:0;border-radius:999px;background:#F6F0E7;display:flex;align-items:center;justify-content:center")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={(v?.ic?.x) == null || (v?.ic?.x) === false ? undefined : (v?.ic?.x) === true ? '' : String(v?.ic?.x)}></path></svg></button></div><p style={dcStyle("margin:0;font-size:15px;line-height:1.55;color:#454F70")}>{"This barcode isn’t linked to any item yet. Check the tag, find the item by name, or ask a manager to add it. Nothing was added to the bill."}</p><div style={dcStyle("display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px")}><button className="bs" onClick={(typeof (v?.searchByName) === 'function' ? (v?.searchByName) : undefined) as any} style={dcStyle("height:56px;border:1px solid #D9CFC0;border-radius:14px;background:#ffffff;font-size:16px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:8px")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.search) == null || (v?.ic?.search) === false ? undefined : (v?.ic?.search) === true ? '' : String(v?.ic?.search)}></path></svg>{"Search by name"}</button><button className="bs" onClick={(typeof (v?.addNewItem) === 'function' ? (v?.addNewItem) : undefined) as any} disabled={Boolean(v?.notManager)} style={dcStyle("height:56px;border:1px solid #D9CFC0;border-radius:14px;background:#ffffff;font-size:16px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:8px")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.addItemIcon) == null || (v?.addItemIcon) === false ? undefined : (v?.addItemIcon) === true ? '' : String(v?.addItemIcon)}></path></svg>{"Add as new item"}</button></div>{Boolean(v?.notManager) ? (<><div style={dcStyle("margin-top:-6px;font-size:13px;color:#5B6585;text-align:right")}>{"Managers or owners only"}</div></>) : null}</div></div></>) : null}{Boolean(v?.ov?.oos) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:50;background:rgba(12,20,50,.5);display:flex;align-items:center;justify-content:center;padding:16px;animation:zfade .2s ease-out")}><div role="alertdialog" aria-modal="true" aria-labelledby="oos-title" style={dcStyle("width:540px;max-width:100%;background:#ffffff;border-radius:22px;box-shadow:0 24px 64px rgba(12,20,50,.3);padding:24px;display:flex;flex-direction:column;gap:16px;animation:zsheet .25s ease-out")}><div style={dcStyle("display:flex;align-items:flex-start;gap:14px")}><span style={dcStyle(("width:52px;height:52px;flex:none;border-radius:16px;background:" + dcStr(v?.oos?.bg) + ";display:flex;align-items:center;justify-content:center"))}><svg width="46" height="46" viewBox="0 0 120 120" aria-hidden="true"><path d={(v?.oos?.art?.body) == null || (v?.oos?.art?.body) === false ? undefined : (v?.oos?.art?.body) === true ? '' : String(v?.oos?.art?.body)} fill={(v?.oos?.art?.fill) == null || (v?.oos?.art?.fill) === false ? undefined : (v?.oos?.art?.fill) === true ? '' : String(v?.oos?.art?.fill)} stroke="rgba(22,38,96,.22)" strokeWidth="2"></path><path d={(v?.oos?.art?.shade) == null || (v?.oos?.art?.shade) === false ? undefined : (v?.oos?.art?.shade) === true ? '' : String(v?.oos?.art?.shade)} fill={(v?.oos?.art?.shadeCol) == null || (v?.oos?.art?.shadeCol) === false ? undefined : (v?.oos?.art?.shadeCol) === true ? '' : String(v?.oos?.art?.shadeCol)}></path><path d={(v?.oos?.art?.line) == null || (v?.oos?.art?.line) === false ? undefined : (v?.oos?.art?.line) === true ? '' : String(v?.oos?.art?.line)} fill="none" stroke={(v?.oos?.art?.lineCol) == null || (v?.oos?.art?.lineCol) === false ? undefined : (v?.oos?.art?.lineCol) === true ? '' : String(v?.oos?.art?.lineCol)} strokeWidth="2.2" strokeLinecap="round"></path></svg></span><div style={dcStyle("flex:1;min-width:0")}><h2 id="oos-title" style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:20px;font-weight:700")}>{(dcStr(v?.oos?.name) + " is out of stock")}</h2><div style={dcStyle("margin-top:6px;display:flex;align-items:center;gap:8px;flex-wrap:wrap")}><span style={dcStyle("font-size:15px;color:#454F70")}>{dcStr(v?.oos?.variant)}</span><span style={dcStyle("height:24px;padding:0 9px;border-radius:999px;background:#FDF0EF;color:#B42318;font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:5px")}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.err) == null || (v?.ic?.err) === false ? undefined : (v?.ic?.err) === true ? '' : String(v?.ic?.err)}></path></svg>{dcStr(v?.oos?.availText)}</span></div></div></div><p style={dcStyle("margin:0;font-size:15px;line-height:1.55;color:#454F70")}>{"This item cannot be added because there is not enough available stock. Receive more units in Stock before selling."}</p><div style={dcStyle("display:flex;gap:10px")}><button className="bp" onClick={(typeof (v?.closeOverlay) === 'function' ? (v?.closeOverlay) : undefined) as any} style={dcStyle("flex:1;height:56px;border:0;border-radius:14px;background:#162660;color:#FFFFFF;font-size:16px;font-weight:700")}>{"OK, back to bill"}</button></div></div></div></>) : null}{Boolean(v?.ov?.clear) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:50;background:rgba(12,20,50,.5);display:flex;align-items:center;justify-content:center;padding:16px;animation:zfade .2s ease-out")}><div role="alertdialog" aria-modal="true" aria-labelledby="clr-title" style={dcStyle("width:460px;max-width:100%;background:#ffffff;border-radius:22px;box-shadow:0 24px 64px rgba(12,20,50,.3);padding:24px;display:flex;flex-direction:column;gap:14px;animation:zsheet .25s ease-out")}><span style={dcStyle("width:52px;height:52px;border-radius:999px;background:#FDF0EF;color:#B42318;display:flex;align-items:center;justify-content:center")}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.clear) == null || (v?.ic?.clear) === false ? undefined : (v?.ic?.clear) === true ? '' : String(v?.ic?.clear)}></path></svg></span><h2 id="clr-title" className="num" style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:20px;font-weight:700")}>{("Clear Bill " + dcStr(v?.billNo) + "?")}</h2><p className="num" style={dcStyle("margin:0;font-size:15px;line-height:1.55;color:#454F70")}>{(dcStr(v?.countText) + " worth Rs " + dcStr(v?.totalN) + " come off this bill. You can undo for 5 seconds.")}</p><div style={dcStyle("display:flex;gap:10px;margin-top:4px")}><button className="bs" onClick={(typeof (v?.closeOverlay) === 'function' ? (v?.closeOverlay) : undefined) as any} style={dcStyle("flex:1;height:56px;border:1px solid #D9CFC0;border-radius:14px;background:#ffffff;font-size:16px;font-weight:600")}>{"Keep bill"}</button><button className="bd" onClick={(typeof (v?.confirmClear) === 'function' ? (v?.confirmClear) : undefined) as any} style={dcStyle("flex:1;height:56px;border:0;border-radius:14px;background:#B42318;color:#ffffff;font-size:16px;font-weight:700")}>{"Clear bill"}</button></div></div></div></>) : null}{Boolean(v?.ov?.blocked) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:50;background:rgba(12,20,50,.5);display:flex;align-items:center;justify-content:center;padding:16px;animation:zfade .2s ease-out")}><div role="dialog" aria-modal="true" aria-labelledby="blocked-title" style={dcStyle("width:540px;max-width:100%;background:#ffffff;border-radius:22px;box-shadow:0 24px 64px rgba(12,20,50,.3);padding:24px;display:flex;flex-direction:column;gap:16px;animation:zsheet .25s ease-out")}><span style={dcStyle("width:52px;height:52px;border-radius:999px;background:#FFF3C4;color:#6B4E00;display:flex;align-items:center;justify-content:center")}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.lock) == null || (v?.ic?.lock) === false ? undefined : (v?.ic?.lock) === true ? '' : String(v?.ic?.lock)}></path></svg></span><div><h2 id="blocked-title" style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:20px;font-weight:700")}>{"Fabric by the metre can’t be sold yet"}</h2><p style={dcStyle("margin:8px 0 0;font-size:15px;line-height:1.55;color:#454F70")}>{"Measured items stay locked until the measured-stock ledger (VR-003B) passes its tests. You can preview an amount, but no sale or stock change is recorded."}</p></div><div style={dcStyle("border:1px dashed #D9CFC0;border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:6px")}><span style={dcStyle("align-self:flex-start;height:24px;padding:0 9px;border-radius:999px;background:#FFF3C4;color:#6B4E00;font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:5px")}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.warn) == null || (v?.ic?.warn) === false ? undefined : (v?.ic?.warn) === true ? '' : String(v?.ic?.warn)}></path></svg>{"Preview only"}</span><div className="num" style={dcStyle("font-size:15px;color:#454F70")}>{"2.35 m × Rs 1,250 / m · 235 cm from the roll"}</div><div className="num" style={dcStyle("font-family:Outfit,sans-serif;font-size:26px;font-weight:700")}><span className="rs">{"Rs"}</span>{"2,937.50"}</div></div><button className="bs" onClick={(typeof (v?.closeOverlay) === 'function' ? (v?.closeOverlay) : undefined) as any} style={dcStyle("height:56px;border:1px solid #D9CFC0;border-radius:14px;background:#ffffff;font-size:16px;font-weight:600")}>{"OK, back to the bill"}</button></div></div></>) : null}{Boolean(v?.ov?.customer) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:50;background:rgba(12,20,50,.5);display:flex;align-items:center;justify-content:center;padding:16px;animation:zfade .2s ease-out")}><Customer currentId={v?.custId} onPick={v?.pickCustomer} onClose={v?.closeOverlay} /></div></>) : null}{Boolean(v?.ov?.discount) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:50;background:rgba(12,20,50,.5);display:flex;align-items:center;justify-content:center;padding:16px;animation:zfade .2s ease-out")}><Discount quotePreview={v?.discountQuote} subtotal={v?.subtotal} current={v?.discount} staffRole={v?.staff?.role} canHighDiscount={v?.canHighDiscount} onApply={v?.applyDiscount} onRemove={v?.removeDiscount} onClose={v?.closeOverlay} /></div></>) : null}{Boolean(v?.ov?.line) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:50;background:rgba(12,20,50,.5);display:flex;align-items:center;justify-content:center;padding:16px;animation:zfade .2s ease-out")}><LineEdit line={v?.editLine} staffRole={v?.staff?.role} canHighDiscount={v?.canHighDiscount} onSave={v?.saveLine} onRemove={v?.removeEditLine} onClose={v?.closeOverlay} /></div></>) : null}{Boolean(v?.ov?.held) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:50;display:flex;justify-content:flex-end;animation:zfade .2s ease-out")}><button aria-label="Close held bills" tabIndex={-1} onClick={(typeof (v?.closeOverlay) === 'function' ? (v?.closeOverlay) : undefined) as any} style={dcStyle("position:absolute;inset:0;border:0;background:rgba(12,20,50,.45)")}></button><div style={dcStyle("position:relative;height:100%;display:flex;animation:zdrawer .25s ease-out")}><HeldBills held={v?.heldList} current={v?.currentSummary} h={v?.AH} onRecall={v?.recallHeld} onDiscard={v?.discardHeld} onHold={v?.holdFromDrawer} onClose={v?.closeOverlay} /></div></div></>) : null}{Boolean(v?.ov?.menu) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:50")}><button aria-label="Close menu" tabIndex={-1} onClick={(typeof (v?.closeOverlay) === 'function' ? (v?.closeOverlay) : undefined) as any} style={dcStyle("position:absolute;inset:0;border:0;background:rgba(12,20,50,.12)")}></button><div role="dialog" aria-label="Staff menu" style={dcStyle(("position:absolute;left:" + dcStr(v?.menuPos?.left) + ";right:" + dcStr(v?.menuPos?.right) + ";top:" + dcStr(v?.menuPos?.top) + ";bottom:" + dcStr(v?.menuPos?.bottom) + ";width:320px;background:#ffffff;border:1px solid #E9E1D5;border-radius:18px;box-shadow:0 18px 48px rgba(12,20,50,.22);padding:8px;display:flex;flex-direction:column;animation:zup .2s ease-out"))}><div style={dcStyle("display:flex;align-items:center;gap:12px;padding:10px 10px 12px")}><span style={dcStyle(("width:44px;height:44px;flex:none;border-radius:999px;background:" + dcStr(v?.staff?.bg) + ";color:" + dcStr(v?.staff?.fg) + ";display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:700"))}>{dcStr(v?.staff?.ini)}</span><span style={dcStyle("display:flex;flex-direction:column;gap:2px;min-width:0")}><span style={dcStyle("font-size:15px;font-weight:700")}>{dcStr(v?.staff?.name)}</span><span style={dcStyle("font-size:13px;color:#5B6585")}>{(dcStr(v?.staff?.role) + " · " + dcStr(v?.branchLabel))}</span></span></div><div style={dcStyle("height:1px;background:#F6F0E7;margin:0 6px")}></div><div style={dcStyle("padding:12px 10px 8px;display:flex;flex-direction:column;gap:8px")}><span style={dcStyle("font-size:13px;font-weight:600;color:#454F70")}>{"Language"}</span><div role="group" aria-label="Language" style={dcStyle("display:flex;gap:2px;padding:3px;border-radius:12px;background:#ECE4D8")}><button aria-pressed="true" style={dcStyle("flex:1;height:40px;border:0;border-radius:9px;background:#ffffff;font-size:15px;font-weight:600;box-shadow:0 1px 2px rgba(22,30,60,.08)")}>{"English"}</button><button aria-pressed="false" onClick={(typeof (v?.langRoman) === 'function' ? (v?.langRoman) : undefined) as any} style={dcStyle("flex:1;height:40px;border:0;border-radius:9px;background:transparent;color:#454F70;font-size:15px;font-weight:500")}>{"Roman"}</button><a href={dcHref("RegisterUrdu.dc.html")} lang="ur" className="hit" style={dcStyle("flex:1;height:40px;border-radius:9px;display:flex;align-items:center;justify-content:center;color:#454F70;text-decoration:none;font-family:'Noto Naskh Arabic',serif;font-size:17px;font-weight:600")} onClick={dcLinkClick("RegisterUrdu.dc.html", undefined)}>{"اردو"}</a></div></div><button className="row" role="switch" aria-checked={(v?.soundStr) == null || (v?.soundStr) === false ? undefined : (v?.soundStr) === true ? '' : String(v?.soundStr)} onClick={(typeof (v?.toggleSound) === 'function' ? (v?.toggleSound) : undefined) as any} style={dcStyle("height:52px;display:flex;align-items:center;gap:12px;padding:0 10px;border:0;border-radius:12px;background:transparent;text-align:left;font-size:15px;font-weight:600")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#454F70" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.soundIcon) == null || (v?.soundIcon) === false ? undefined : (v?.soundIcon) === true ? '' : String(v?.soundIcon)}></path></svg><span style={dcStyle("flex:1")}>{"Scan sounds"}</span><span style={dcStyle(("width:44px;height:26px;border-radius:999px;background:" + dcStr(v?.soundTrack) + ";position:relative;transition:background-color .15s"))}><span style={dcStyle(("position:absolute;top:3px;left:" + dcStr(v?.soundKnob) + "px;width:20px;height:20px;border-radius:999px;background:#ffffff;box-shadow:0 1px 2px rgba(0,0,0,.2);transition:left .15s ease-out"))}></span></span></button><button className="row" onClick={(typeof (v?.switchStaff) === 'function' ? (v?.switchStaff) : undefined) as any} style={dcStyle("height:52px;display:flex;align-items:center;gap:12px;padding:0 10px;border:0;border-radius:12px;background:transparent;text-align:left;font-size:15px;font-weight:600")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#454F70" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.users) == null || (v?.ic?.users) === false ? undefined : (v?.ic?.users) === true ? '' : String(v?.ic?.users)}></path></svg><span style={dcStyle("flex:1")}>{"Switch staff"}</span></button><button className="row" onClick={(typeof (v?.goClose) === 'function' ? (v?.goClose) : undefined) as any} style={dcStyle("height:52px;display:flex;align-items:center;gap:12px;padding:0 10px;border:0;border-radius:12px;background:transparent;text-align:left;font-size:15px;font-weight:600")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#454F70" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.cash) == null || (v?.ic?.cash) === false ? undefined : (v?.ic?.cash) === true ? '' : String(v?.ic?.cash)}></path></svg><span style={dcStyle("flex:1")}>{"Close shift"}</span></button></div></div></>) : null}{Boolean(v?.toast?.show) ? (<><div style={dcStyle(("position:absolute;left:" + dcStr(v?.toast?.left) + "px;right:" + dcStr(v?.toast?.right) + "px;bottom:" + dcStr(v?.toast?.bottom) + "px;z-index:60;display:flex;justify-content:center;pointer-events:none"))}><div role="status" aria-live="polite" style={dcStyle("pointer-events:auto;min-height:48px;max-width:560px;display:flex;align-items:center;gap:10px;padding:6px 6px 6px 14px;border-radius:14px;background:#162660;color:#ffffff;font-size:15px;font-weight:500;box-shadow:0 12px 28px rgba(12,20,50,.28);animation:zup .2s ease-out")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={(v?.toast?.iconFg) == null || (v?.toast?.iconFg) === false ? undefined : (v?.toast?.iconFg) === true ? '' : String(v?.toast?.iconFg)} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={dcStyle("flex:none")}><path d={(v?.toast?.d) == null || (v?.toast?.d) === false ? undefined : (v?.toast?.d) === true ? '' : String(v?.toast?.d)}></path></svg><span className="num" style={dcStyle("padding:6px 8px 6px 0")}>{dcStr(v?.toast?.text)}</span>{Boolean(v?.toast?.hasAction) ? (<><button onClick={(typeof (v?.toast?.action) === 'function' ? (v?.toast?.action) : undefined) as any} style={dcStyle("height:36px;flex:none;padding:0 12px;border:0;border-radius:10px;background:rgba(255,255,255,.1);color:#D0E6FD;font-size:15px;font-weight:700")}><span className="num">{dcStr(v?.toast?.actionLabel)}</span></button></>) : null}</div></div></>) : null}</>) : null}{Boolean(v?.isLogin) ? (<><Login w={v?.W} h={v?.AH} shiftOpen={v?.shiftOpen} onDone={v?.onLogin} /></>) : null}{Boolean(v?.isOpen) ? (<><OpenShift staffId={v?.staff?.id} w={v?.W} h={v?.AH} onStart={v?.onOpenShift} onBack={v?.toLogin} /></>) : null}{Boolean(v?.isTender) ? (<><Tender planned={v?.plannedMode} total={v?.total} itemCount={v?.count} billNo={v?.billNo} customer={v?.customer} shopName={v?.reviewShopName} offline={v?.offline} w={v?.W} h={v?.AH} onBack={v?.goRegister} onPaid={v?.onPaid} onNeedCustomer={v?.needCustomer} attempt={v?.oi5Attempt} />{Boolean(v?.ov?.customer) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:50;background:rgba(12,20,50,.5);display:flex;align-items:center;justify-content:center;padding:16px")}><Customer currentId={v?.custId} onPick={v?.pickCustomer} onClose={v?.closeOverlay} /></div></>) : null}</>) : null}{Boolean(v?.isDone) ? (<><Complete sale={v?.sale} offline={v?.offline} fbr={v?.fbrMode} w={v?.W} h={v?.AH} onNewSale={v?.newSale} onScanNext={v?.scanNext} /></>) : null}{Boolean(v?.isReturns) ? (<><Returns staffId={v?.staff?.id} w={v?.W} h={v?.AH} onBack={v?.goRegister} onDone={v?.onRefund} /></>) : null}{Boolean(v?.isClose) ? (<><Shift staffId={v?.staff?.id} w={v?.W} h={v?.AH} onBack={v?.goRegister} onClosed={v?.onShiftClosed} /></>) : null}</div></div>
      </>
    );
  }
}
