import type { LabelMediaSize, LabelTemplateProfile } from './printersApi';

const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

export interface LabelStickerData {
  shopName: string;
  productName: string;
  sku: string;
  barcode: string;
  variantLabel?: string;
  colorName?: string | null;
  sizeName?: string | null;
  productType?: string;
  price: number;
  salePrice?: number | null;
  currency?: string;
  quantity?: number;
}

export interface LabelLayoutOptions {
  mediaSize: LabelMediaSize;
  labelWidthMm?: number;
  labelHeightMm?: number;
  dpi?: 203 | 300;
  marginsMm?: number;
  showShopName?: boolean;
  showSku?: boolean;
  showSize?: boolean;
  showColor?: boolean;
  showPrice?: boolean;
  showSalePrice?: boolean;
  showBarcodeText?: boolean;
}

function escXml(val: unknown): string {
  return String(val ?? '').replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return c;
    }
  });
}

function truncateText(text: string, maxChars: number): string {
  const s = String(text || '').trim();
  if (s.length <= maxChars) return s;
  return `${s.slice(0, Math.max(1, maxChars - 1))}…`;
}

export function getMediaMm(mediaSize: LabelMediaSize): { w: number; h: number } {
  switch (mediaSize) {
    case '38.1x25.4':
      return { w: 38.1, h: 25.4 };
    case '50x30':
      return { w: 50, h: 30 };
    case '50x25':
      return { w: 50, h: 25 };
    case 'A4':
      return { w: 63.5, h: 33.9 }; // 3x8 A4 label cell
    case '38x25':
    default:
      return { w: 38, h: 25 };
  }
}

/**
 * Encodes any printable ASCII string into valid, scannable Code-128 (uses Code 128C
 * for even-length pure-digit codes for tighter bars, and Code 128B for alphanumeric SKUs/codes).
 */
export function encodeCode128Values(rawCode: string): number[] {
  const clean = String(rawCode || '')
    .trim()
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 40) || '000000';

  const values: number[] = [];

  if (/^\d{4,}$/.test(clean) && clean.length % 2 === 0) {
    // Code 128C (compact numeric pairs)
    values.push(105);
    for (let i = 0; i < clean.length; i += 2) {
      values.push(Number.parseInt(clean.slice(i, i + 2), 10));
    }
  } else {
    // Code 128B (full printable ASCII 32..126)
    values.push(104);
    for (let i = 0; i < clean.length; i++) {
      const charCode = clean.charCodeAt(i);
      const val = Math.min(94, Math.max(0, charCode - 32));
      values.push(val);
    }
  }

  let checksum = values[0];
  for (let i = 1; i < values.length; i++) {
    checksum += values[i] * i;
  }
  values.push(checksum % 103);
  values.push(106); // STOP
  return values;
}

export function renderCode128BarsSvg(
  rawCode: string,
  barHeight = 36,
  maxWidthCss = '100%'
): string {
  const values = encodeCode128Values(rawCode);
  let x = 10; // quiet zone
  let rects = '';

  for (const v of values) {
    const pattern = CODE128_PATTERNS[v] || '';
    for (let idx = 0; idx < pattern.length; idx++) {
      const w = Number(pattern[idx]);
      if (idx % 2 === 0) {
        rects += `<rect x="${x}" y="0" width="${w}" height="${barHeight}" />`;
      }
      x += w;
    }
  }

  const totalWidth = x + 10;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${maxWidthCss}" viewBox="0 0 ${totalWidth} ${barHeight}" ` +
    `preserveAspectRatio="none" role="img" aria-label="Barcode ${escXml(rawCode)}">` +
    `<rect width="100%" height="100%" fill="#ffffff" />` +
    `<g fill="#000000">${rects}</g>` +
    `</svg>`
  );
}

/**
 * Formats variant attribute subtitle while cleanly hiding generic/irrelevant attributes
 * (such as "One Size" / "Standard" on shoe_care or single-variant bags).
 */
export function formatLabelAttributeLine(
  item: LabelStickerData,
  opts: { showColor?: boolean; showSize?: boolean; showSku?: boolean }
): string {
  const parts: string[] = [];
  const isCare = item.productType === 'shoe_care';
  const color = (item.colorName || '').trim();
  const size = (item.sizeName || '').trim();
  const genericSize = /^(one size|standard|default|os|n\/a)$/i.test(size);

  if (opts.showColor !== false && color && !/^default$/i.test(color)) {
    parts.push(color);
  }
  if (opts.showSize !== false && size && !(isCare && genericSize) && !genericSize) {
    parts.push(size);
  }

  // If neither parsed field was supplied, fall back to variantLabel if meaningful
  if (parts.length === 0 && item.variantLabel) {
    const cleaned = item.variantLabel
      .split('·')
      .map((p) => p.trim())
      .filter((p) => p && !/^(one size|standard|default)$/i.test(p));
    if (cleaned.length > 0 && (opts.showColor !== false || opts.showSize !== false)) {
      parts.push(...cleaned);
    }
  }

  if (opts.showSku !== false && item.sku) {
    parts.push(item.sku);
  }

  return parts.join(' · ');
}

/**
 * Renders a single retail price/barcode sticker as crisp HTML markup for both
 * live on-screen preview and thermal / A4 print sheets.
 */
export function renderStickerHtml(
  item: LabelStickerData,
  opts: LabelLayoutOptions
): string {
  const dims = getMediaMm(opts.mediaSize);
  const wMm = opts.mediaSize === 'A4' ? dims.w : opts.labelWidthMm || dims.w;
  const hMm = opts.mediaSize === 'A4' ? dims.h : opts.labelHeightMm || dims.h;
  const compact = wMm <= 40 || hMm <= 26;

  const code = (item.barcode || item.sku || '000000').trim();
  const attrLine = formatLabelAttributeLine(item, {
    showColor: opts.showColor,
    showSize: opts.showSize,
    showSku: opts.showSku,
  });

  const hasSale =
    opts.showSalePrice !== false &&
    item.salePrice != null &&
    Number(item.salePrice) > 0 &&
    Number(item.salePrice) < Number(item.price || 0);
  const displayPrice = hasSale ? Number(item.salePrice) : Number(item.price || 0);
  const curr = item.currency === 'PKR' || !item.currency ? 'Rs' : item.currency;

  const priceBlock =
    opts.showPrice !== false
      ? hasSale
        ? `<div class="lbl-price-row">` +
          `<span class="lbl-price-old">${escXml(curr)} ${Number(item.price || 0).toLocaleString()}</span>` +
          `<span class="lbl-price">${escXml(curr)} ${displayPrice.toLocaleString()}</span>` +
          `</div>`
        : `<div class="lbl-price-row"><span class="lbl-price">${escXml(curr)} ${displayPrice.toLocaleString()}</span></div>`
      : '';

  return (
    `<div class="zyro-sticker ${compact ? 'compact' : ''}">` +
    (opts.showShopName !== false
      ? `<div class="lbl-shop">${escXml(truncateText(item.shopName || 'ZYRO Shop', compact ? 22 : 30))}</div>`
      : '') +
    `<div class="lbl-name">${escXml(truncateText(item.productName || 'Product', compact ? 24 : 34))}</div>` +
    (attrLine
      ? `<div class="lbl-attr">${escXml(truncateText(attrLine, compact ? 28 : 38))}</div>`
      : '') +
    `<div class="lbl-bars">${renderCode128BarsSvg(code, compact ? 28 : 36)}</div>` +
    `<div class="lbl-foot">` +
    (opts.showBarcodeText !== false
      ? `<span class="lbl-code">${escXml(code)}</span>`
      : `<span></span>`) +
    priceBlock +
    `</div>` +
    `</div>`
  );
}

/**
 * Builds a complete, standalone printable HTML document for thermal label rolls
 * (exact 1 sticker per `@page`) or A4 multi-up sticker sheets (3 × 8 grid per A4 page).
 */
export function buildLabelSheetHtml(
  items: LabelStickerData[],
  template: Partial<LabelTemplateProfile> & { mediaSize: LabelMediaSize },
  batchTitle = 'Label Print Sheet'
): string {
  const mediaSize = template.mediaSize || '38x25';
  const isA4 = mediaSize === 'A4';
  const dims = getMediaMm(mediaSize);
  const wMm = isA4 ? 63.5 : template.labelWidthMm || dims.w;
  const hMm = isA4 ? 33.9 : template.labelHeightMm || dims.h;
  const marginMm = isA4 ? 8 : Math.min(4, Math.max(0, Number(template.marginsMm ?? 1)));

  const expanded: LabelStickerData[] = [];
  for (const item of items) {
    const qty = Math.min(200, Math.max(1, Math.round(Number(item.quantity || 1))));
    for (let i = 0; i < qty; i++) {
      expanded.push(item);
    }
  }

  const opts: LabelLayoutOptions = {
    mediaSize,
    labelWidthMm: wMm,
    labelHeightMm: hMm,
    dpi: template.dpi || 203,
    marginsMm: marginMm,
    showShopName: template.showShopName !== false,
    showSku: template.showSku !== false,
    showSize: template.showSize !== false,
    showColor: template.showColor !== false,
    showPrice: template.showPrice !== false,
    showSalePrice: template.showSalePrice !== false,
    showBarcodeText: template.showBarcodeText !== false,
  };

  const stickersMarkup = isA4
    ? `<div class="a4-grid">${expanded.map((it) => `<div class="a4-cell">${renderStickerHtml(it, opts)}</div>`).join('')}</div>`
    : expanded
        .map((it) => `<section class="thermal-page">${renderStickerHtml(it, opts)}</section>`)
        .join('');

  const pageCss = isA4
    ? `@page { size: A4 portrait; margin: 10mm 8mm; }`
    : `@page { size: ${wMm}mm ${hMm}mm; margin: 0; }`;

  return (
    `<!doctype html><html lang="en"><head>` +
    `<meta charset="utf-8" />` +
    `<meta name="viewport" content="width=device-width,initial-scale=1" />` +
    `<title>${escXml(batchTitle)}</title>` +
    `<style>` +
    `${pageCss}` +
    `* { box-sizing: border-box; }` +
    `html, body { margin: 0; padding: 0; color: #000000; font-family: Arial, Helvetica, sans-serif; background: #ffffff; }` +
    `header { padding: 12px 16px; background: #f3f0ea; border-bottom: 1px solid #d9cfc0; font-size: 13px; display: flex; align-items: center; justify-content: space-between; gap: 12px; }` +
    `header button { padding: 8px 14px; border-radius: 8px; border: 0; background: #162660; color: #fff; font-weight: 700; cursor: pointer; }` +
    `.thermal-page { width: ${wMm}mm; height: ${hMm}mm; padding: ${marginMm}mm; page-break-after: always; break-after: page; overflow: hidden; background: #ffffff; }` +
    `.thermal-page:last-child { page-break-after: auto; break-after: auto; }` +
    `.a4-grid { display: grid; grid-template-columns: repeat(3, 63.5mm); grid-auto-rows: 33.9mm; gap: 2.5mm; justify-content: center; }` +
    `.a4-cell { width: 63.5mm; height: 33.9mm; border: 0.2mm dashed #d0d0d0; padding: 1.5mm; overflow: hidden; break-inside: avoid; background: #ffffff; }` +
    `.zyro-sticker { width: 100%; height: 100%; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; }` +
    `.lbl-shop { font-size: 6.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; text-align: center; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }` +
    `.lbl-name { font-size: 7.8pt; font-weight: 700; text-align: center; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }` +
    `.lbl-attr { font-size: 6.5pt; color: #222; text-align: center; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }` +
    `.lbl-bars { flex: 1; min-height: 7mm; display: flex; align-items: center; padding: 0.6mm 1mm; }` +
    `.lbl-bars svg { width: 100%; height: 100%; max-height: 11mm; display: block; }` +
    `.lbl-foot { display: flex; align-items: baseline; justify-content: space-between; gap: 2mm; line-height: 1.05; }` +
    `.lbl-code { font-family: monospace; font-size: 6.5pt; font-weight: 700; letter-spacing: 0.03em; white-space: nowrap; }` +
    `.lbl-price-row { display: inline-flex; align-items: baseline; gap: 1.2mm; white-space: nowrap; }` +
    `.lbl-price-old { font-size: 6pt; text-decoration: line-through; color: #555; }` +
    `.lbl-price { font-size: 8.5pt; font-weight: 800; }` +
    `.zyro-sticker.compact .lbl-shop { font-size: 5.8pt; }` +
    `.zyro-sticker.compact .lbl-name { font-size: 7pt; }` +
    `.zyro-sticker.compact .lbl-attr { font-size: 5.8pt; }` +
    `.zyro-sticker.compact .lbl-code { font-size: 5.8pt; }` +
    `.zyro-sticker.compact .lbl-price { font-size: 7.8pt; }` +
    `@media screen { body { background: #ece8e0; padding-bottom: 24px; } .thermal-page { margin: 10px auto; border: 1px dashed #b7afa3; box-shadow: 0 2px 8px rgba(0,0,0,0.08); } .a4-grid { margin: 16px auto; } }` +
    `@media print { header { display: none !important; } .a4-cell { border: 0; } }` +
    `</style></head><body>` +
    `<header><span><strong>${escXml(batchTitle)}</strong> · ${expanded.length} label(s) · ${isA4 ? 'A4 24-up Sheet' : `${wMm} × ${hMm} mm (${opts.dpi} DPI)`}. Select your label printer and set Scale to 100%, Margins to None.</span>` +
    `<button onclick="window.print()">Print Labels</button></header>` +
    stickersMarkup +
    `</body></html>`
  );
}

/**
 * Opens the browser print dialog directly for the generated barcode stickers using
 * a hidden iframe (never window.open) so it works seamlessly inside sandboxed iframes.
 */
export function printLabelsDirect(
  items: LabelStickerData[],
  template: Partial<LabelTemplateProfile> & { mediaSize: LabelMediaSize },
  batchTitle = 'ZYRO Barcode Labels'
): string {
  if (typeof document === 'undefined') return 'Printing requires a browser.';
  if (!items || items.length === 0) throw new Error('Select at least one label to print.');

  const html = buildLabelSheetHtml(items, template, batchTitle);
  const existing = document.getElementById('zyro-label-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'zyro-label-print-frame';
  iframe.title = 'Print barcode labels';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText =
    'position:fixed;left:-9999px;top:0;width:800px;height:600px;border:0;visibility:hidden;pointer-events:none;';
  document.body.appendChild(iframe);

  let done = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let fallback: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (done) return;
    done = true;
    if (timer) clearTimeout(timer);
    if (fallback) clearTimeout(fallback);
    try {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    } catch {
      // ignore
    }
  };

  let triggered = false;
  const triggerPrint = () => {
    if (triggered || done) return;
    triggered = true;
    try {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        return;
      }
      win.addEventListener('afterprint', cleanup, { once: true });
      win.focus();
      win.print();
      fallback = setTimeout(cleanup, 60_000);
    } catch {
      cleanup();
    }
  };

  try {
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      cleanup();
      throw new Error('Could not initialize label print frame.');
    }
    doc.open();
    doc.write(html);
    doc.close();
    iframe.addEventListener(
      'load',
      () => {
        if (done) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(triggerPrint, 80);
      },
      { once: true }
    );
    timer = setTimeout(triggerPrint, 180);

    const totalLabels = items.reduce((s, i) => s + Math.max(1, Number(i.quantity || 1)), 0);
    return `Print dialog opened for ${totalLabels} label(s) (${template.mediaSize}).`;
  } catch (err: any) {
    cleanup();
    throw new Error(err?.message || 'Could not print labels.');
  }
}

export function downloadLabelSheet(
  items: LabelStickerData[],
  template: Partial<LabelTemplateProfile> & { mediaSize: LabelMediaSize },
  filenameBase = 'ZYRO_Labels'
): string {
  if (typeof document === 'undefined') return 'Download requires a browser.';
  const html = buildLabelSheetHtml(items, template, filenameBase);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeName = filenameBase.replace(/[^A-Za-z0-9_-]/g, '_');
  link.download = `${safeName}_${template.mediaSize}.html`;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15_000);
  }
  return `Downloaded ${safeName}_${template.mediaSize}.html`;
}
