import type { LabelMediaSize } from './printersApi';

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

export type LabelDesignHeader = 'product' | 'article' | 'brand';
export type LabelDesignWeight = 'bold' | 'regular';

export interface ReferenceLabelDesign {
  header: LabelDesignHeader;
  brand: string;
  weight: LabelDesignWeight;
  price: boolean;
}

export interface ReferenceLabelMedia {
  key: LabelMediaSize;
  w: number;
  h: number;
  dpi: 203 | 300;
  label: string;
  isA4?: boolean;
}

export interface ReferenceLabelVariant {
  variantId: string;
  productId: string;
  name: string;
  alias: string; // article / SKU
  colour: string;
  size: string;
  code: string; // primary scannable barcode
  price: number;
  salePrice?: number | null;
  productType?: string;
  available?: number;
}

export interface ReferenceLabelJobLine {
  itemId?: string;
  variantId: string;
  code: string;
  q: number;
  name: string;
  variant: string;
  svg: string;
}

export interface ReferenceLabelJob {
  id: string;
  batchId: string | null;
  batchNumber: string | null;
  reason: string;
  media: ReferenceLabelMedia;
  lines: ReferenceLabelJobLine[];
  total: number;
  status: 'awaiting' | 'confirmed' | 'partial' | 'none';
  confirmed: number | null;
  counts?: number[];
  created: string;
  reconciled?: string;
  browserPrintOpen?: boolean;
  browserNote?: string;
}

export interface RenderedLabelResult {
  svg: string;
  fitStatus: 'none' | 'scaled' | 'shortened';
}

export function escHtml(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => {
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

export function resolveReferenceMedia(
  mediaKey: LabelMediaSize | string | undefined,
  dpi: number | undefined
): ReferenceLabelMedia {
  const safeDpi: 203 | 300 = Number(dpi) === 300 ? 300 : 203;
  const k = String(mediaKey || '38x25').trim();
  if (k === '38.1' || k === '38.1x25.4') {
    return { key: '38.1x25.4', w: 38.1, h: 25.4, dpi: safeDpi, label: '38.1 × 25.4 mm' };
  }
  if (k === '50' || k === '50x30') {
    return { key: '50x30', w: 50, h: 30, dpi: safeDpi, label: '50 × 30 mm' };
  }
  if (k === '50x25') {
    return { key: '50x25', w: 50, h: 25, dpi: safeDpi, label: '50 × 25 mm' };
  }
  if (k.toUpperCase() === 'A4') {
    return { key: 'A4', w: 63.5, h: 33.9, dpi: safeDpi, label: 'A4 Sheet (24-up)', isA4: true };
  }
  return { key: '38x25', w: 38, h: 25, dpi: safeDpi, label: '38 × 25 mm' };
}

function encodeCode128(rawCode: string): number[] {
  const clean =
    String(rawCode || '')
      .trim()
      .replace(/[^\x20-\x7E]/g, '')
      .slice(0, 32) || '000000';

  const vals: number[] = [];
  if (/^\d{4,}$/.test(clean) && clean.length % 2 === 0) {
    vals.push(105);
    for (let i = 0; i < clean.length; i += 2) {
      vals.push(Number.parseInt(clean.slice(i, i + 2), 10));
    }
  } else {
    vals.push(104);
    for (let i = 0; i < clean.length; i++) {
      const cc = clean.charCodeAt(i);
      vals.push(Math.min(94, Math.max(0, cc - 32)));
    }
  }
  let chk = vals[0];
  for (let i = 1; i < vals.length; i++) chk += vals[i] * i;
  vals.push(chk % 103, 106);
  return vals;
}

/**
 * Generates real Code 128 black bar coordinates scaled to a given SVG viewBox width
 * (with quiet zones), matching the reference ItemEditor sticker preview.
 */
export function buildCode128Bars(rawCode: string, totalWidth = 100): Array<{ x: number; w: number }> {
  const encoded = encodeCode128(rawCode);
  const patterns = encoded.map((idx) => CODE128_PATTERNS[idx] || '');
  const barModules = patterns
    .join('')
    .split('')
    .reduce((sum, ch) => sum + Number(ch || 0), 0);
  const quiet = 6;
  const totalModules = barModules + quiet * 2;
  if (totalModules <= 0) return [];

  const unit = totalWidth / totalModules;
  let cursor = quiet * unit;
  const bars: Array<{ x: number; w: number }> = [];

  for (const pat of patterns) {
    for (let i = 0; i < pat.length; i++) {
      const w = Number(pat[i]) * unit;
      if (i % 2 === 0 && w > 0) {
        bars.push({ x: Number(cursor.toFixed(3)), w: Number(w.toFixed(3)) });
      }
      cursor += w;
    }
  }
  return bars;
}

interface FitResult {
  text: string;
  size: number;
  changed: boolean;
  shortened: boolean;
  raw: string;
}

let cachedCanvasCtx: CanvasRenderingContext2D | null | undefined;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (cachedCanvasCtx !== undefined) return cachedCanvasCtx;
  try {
    cachedCanvasCtx = document.createElement('canvas').getContext('2d');
  } catch {
    cachedCanvasCtx = null;
  }
  return cachedCanvasCtx;
}

/**
 * Exact reference `pdFitText` canvas text-fitting algorithm so long article/variant names
 * scale or shorten cleanly without ever overlapping the Code 128 barcode quiet zones.
 */
export function pdFitText(
  text: string,
  max: number,
  preferred: number,
  min: number,
  weight: 'bold' | 'normal',
  suffix = ''
): FitResult {
  const raw = String(text || '');
  let v = raw;
  let sz = preferred;
  const ctx = getMeasureCtx();

  const width = (t: string, f: number): number => {
    if (!ctx) return Array.from(t).length * f * 0.62;
    ctx.font = `${weight} 100px Arial, sans-serif`;
    const q = ctx.measureText(t);
    return Math.max(q.width, (q.actualBoundingBoxLeft || 0) + (q.actualBoundingBoxRight || 0)) * (f / 100);
  };

  const w0 = width(v, sz);
  if (w0 > max && w0 > 0) {
    sz = Math.max(min, Math.floor(((sz * max) / w0) * 100) / 100);
  }
  if (width(v, sz) > max) {
    let tail = suffix && v.endsWith(suffix) ? suffix : '';
    const chars = Array.from(tail ? v.slice(0, -tail.length) : v);
    if (width(`…${tail}`, sz) > max) tail = '';
    while (chars.length && width(`${chars.join('').trimEnd()}…${tail}`, sz) > max) {
      chars.pop();
    }
    v = `${chars.join('').trimEnd()}…${tail}`;
  }

  return {
    text: v,
    size: sz,
    changed: v !== raw || sz !== preferred,
    shortened: v !== raw,
    raw,
  };
}

/**
 * Exact reference `oi3SVG` + `pdLabel` Code 128 SVG generator.
 * Produces mm-accurate, DPI-snapped Code 128 vector stickers matching the reference HTML.
 */
export function renderReferenceLabelSvg(
  variant: Pick<ReferenceLabelVariant, 'name' | 'alias' | 'colour' | 'size' | 'code' | 'price' | 'salePrice'>,
  media: ReferenceLabelMedia,
  design: ReferenceLabelDesign
): RenderedLabelResult {
  const code = String(variant.code || variant.alias || '000000').trim();
  const encoded = encodeCode128(code);
  const patterns = encoded.map((idx) => CODE128_PATTERNS[idx] || '');
  const barModules = patterns
    .join('')
    .split('')
    .reduce((n, ch) => n + Number(ch || 0), 0);
  const totalModules = barModules + 20; // 10-module left & right quiet zones

  const dot = 25.4 / media.dpi;
  const preferredMod = Math.max(2, Math.ceil(0.25 / dot - 0.00001));
  let unit = preferredMod * dot;
  let totalW = totalModules * unit;

  // If a real Stock barcode is alphanumeric or longer than 12 digits, scale module unit to fit safely with quiet zones
  const maxBarArea = media.w - 1.5;
  if (totalW > maxBarArea) {
    unit = maxBarArea / totalModules;
    totalW = maxBarArea;
  }

  let start = Math.max(0.75, Math.floor((media.w - totalW) / 2 / dot) * dot) + 10 * unit;
  const y = 9;
  const priceNum = Number(
    variant.salePrice != null && Number(variant.salePrice) > 0 ? variant.salePrice : variant.price
  );
  const priceOn = Boolean(design.price) && Number.isFinite(priceNum) && priceNum >= 0;
  const barH = Math.max(6, media.h - (priceOn ? 15.4 : 15));

  let rects = '';
  for (const p of patterns) {
    for (let i = 0; i < p.length; i++) {
      const z = Number(p[i]) * unit;
      if (i % 2 === 0) {
        rects += `<rect x="${start.toFixed(5)}" y="${y}" width="${z.toFixed(5)}" height="${barH.toFixed(5)}"/>`;
      }
      start += z;
    }
  }

  let heading = variant.name || 'Item';
  if (design.header === 'article' && variant.alias) {
    heading = `${variant.alias} ${heading}`;
  } else if (design.header === 'brand' && design.brand.trim()) {
    heading = `${design.brand.trim()} · ${heading}`;
  }

  const cleanColour = String(variant.colour || '').trim();
  const cleanSize = String(variant.size || '').trim();
  const variantLine = [cleanColour, cleanSize].filter(Boolean).join(' · ') || 'One size';
  const headingWeight: 'bold' | 'normal' = design.weight === 'regular' ? 'normal' : 'bold';

  const fitHeading = pdFitText(heading, media.w - 4, 2.65, 2.35, headingWeight);
  const fitVariant = pdFitText(
    variantLine,
    media.w - 4,
    2.35,
    2.1,
    'normal',
    cleanColour && cleanSize ? ` · ${cleanSize}` : ''
  );
  const fitPrice = pdFitText(
    `Rs ${priceNum.toLocaleString('en-PK', { maximumFractionDigits: 2 })}`,
    media.w - 4,
    2.15,
    1.95,
    'bold'
  );

  if (priceOn && fitPrice.shortened) {
    throw new Error('Price cannot fit this label. Choose wider media or hide price.');
  }

  const textTag = (f: FitResult, ty: number, w: 'bold' | 'normal') =>
    `<text x="${media.w / 2}" y="${ty}" font-size="${f.size}" font-weight="${w}"` +
    (f.changed
      ? ` data-pd-fit="${f.shortened ? 'shortened' : 'scaled'}" data-full-text="${escHtml(f.raw)}"`
      : '') +
    `>${escHtml(f.text)}</text>`;

  const codeFontSize = code.length > 16 ? 2.0 : priceOn ? 2.35 : 2.5;
  const bottomTexts = priceOn
    ? `<text x="${media.w / 2}" y="${(media.h - 3.4).toFixed(2)}" font-size="${codeFontSize}">${escHtml(code)}</text>` +
      textTag(fitPrice, Number((media.h - 0.85).toFixed(2)), 'bold')
    : `<text x="${media.w / 2}" y="${(media.h - 2.9).toFixed(2)}" font-size="${codeFontSize}">${escHtml(code)}</text>`;

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${media.w}mm" height="${media.h}mm" viewBox="0 0 ${media.w} ${media.h}">` +
    `<rect width="100%" height="100%" fill="white"/>` +
    `<g fill="black" font-family="Arial,sans-serif" text-anchor="middle">` +
    textTag(fitHeading, 3.6, headingWeight) +
    textTag(fitVariant, 7, 'normal') +
    rects +
    bottomTexts +
    `</g></svg>`;

  const anyShortened = fitHeading.shortened || fitVariant.shortened;
  const anyChanged = fitHeading.changed || fitVariant.changed;

  return {
    svg,
    fitStatus: anyShortened ? 'shortened' : anyChanged ? 'scaled' : 'none',
  };
}

/**
 * Exact reference `oi3Document(j)` printable HTML builder.
 * Supports thermal single-sticker pages (`@page { size: Wmm Hmm; margin: 0 }`) and A4 24-up sheets.
 */
export function buildReferenceLabelDocument(job: ReferenceLabelJob): string {
  const m = job.media;
  const isA4 = Boolean(m.isA4);

  const stickersHtml = job.lines
    .map((line) =>
      Array.from({ length: line.q }, () => `<div class="${isA4 ? 'a4-cell' : 'label'}">${line.svg}</div>`).join('')
    )
    .join('');

  const pageCss = isA4
    ? `@page{size:A4 portrait;margin:10mm 8mm}`
    : `@page{size:${m.w}mm ${m.h}mm;margin:0}`;

  const layoutCss = isA4
    ? `.a4-grid{display:grid;grid-template-columns:repeat(3,${m.w}mm);grid-auto-rows:${m.h}mm;gap:2.5mm;justify-content:center}.a4-cell{width:${m.w}mm;height:${m.h}mm;overflow:hidden;border:0.2mm dashed #d0d0d0;background:white}.a4-cell svg{display:block;width:100%;height:100%}@media print{.a4-cell{border:0}}`
    : `.label{width:${m.w}mm;height:${m.h}mm;overflow:hidden;break-after:page;page-break-after:always;display:block}.label:last-child{break-after:auto;page-break-after:auto}.label svg{display:block;width:100%;height:100%}`;

  return (
    `<!doctype html><html><head><meta charset="utf-8">` +
    `<title>ZYRO LABEL ${escHtml(job.id)}</title>` +
    `<style>` +
    `${pageCss}` +
    `html,body{margin:0;padding:0}*{box-sizing:border-box}` +
    `${layoutCss}` +
    `@media screen{body{background:#eee;padding:12px}.label{margin:8px auto;background:white}header{max-width:600px;margin:0 auto 12px;font:14px Arial,sans-serif;background:white;padding:12px 14px;border-radius:10px;border:1px solid #d9cfc0}header button{margin-top:8px;padding:8px 14px;border:0;border-radius:8px;background:#162660;color:white;font-weight:600;cursor:pointer}}` +
    `@media print{header{display:none!important}}` +
    `</style></head><body>` +
    `<header><b>ZYRO label-only file · ${escHtml(job.id)}</b>` +
    `<p>Choose the dedicated label printer and exact ${m.w} × ${m.h} mm paper. Scale 100%, no headers or margins. Print once, then reconcile actual output in ZYRO.</p>` +
    `<button onclick="window.print()">Open print dialog</button></header>` +
    (isA4 ? `<div class="a4-grid">${stickersHtml}</div>` : stickersHtml) +
    `</body></html>`
  );
}

/**
 * Safe hidden-iframe browser print (never calls window.open so it works inside AI Studio iframe).
 * Invokes onEnd('dialog_closed') after the browser print dialog finishes so the workspace
 * can unlock reconciliation cleanly.
 */
export function printReferenceLabelDocument(
  job: ReferenceLabelJob,
  onEnd?: (reason: 'dialog_closed' | 'error') => void
): void {
  if (typeof document === 'undefined') {
    onEnd?.('error');
    return;
  }

  const html = buildReferenceLabelDocument(job);
  const existing = document.getElementById('zyro-ref-label-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'zyro-ref-label-print-frame';
  iframe.title = `Print labels ${job.id}`;
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText =
    'position:fixed;left:-9999px;top:0;width:800px;height:600px;border:0;visibility:hidden;pointer-events:none;';
  document.body.appendChild(iframe);

  let finished = false;
  let printTimer: ReturnType<typeof setTimeout> | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  const finish = (reason: 'dialog_closed' | 'error') => {
    if (finished) return;
    finished = true;
    if (printTimer) clearTimeout(printTimer);
    if (fallbackTimer) clearTimeout(fallbackTimer);
    try {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    } catch {
      // ignore
    }
    onEnd?.(reason);
  };

  let triggered = false;
  const trigger = () => {
    if (triggered || finished) return;
    triggered = true;
    try {
      const win = iframe.contentWindow;
      if (!win) {
        finish('error');
        return;
      }
      win.addEventListener('afterprint', () => finish('dialog_closed'), { once: true });
      win.focus();
      win.print();
      // Fallback release in case a browser does not fire afterprint
      fallbackTimer = setTimeout(() => finish('dialog_closed'), 1500);
    } catch {
      finish('error');
    }
  };

  try {
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      finish('error');
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    iframe.addEventListener(
      'load',
      () => {
        if (finished) return;
        if (printTimer) clearTimeout(printTimer);
        printTimer = setTimeout(trigger, 80);
      },
      { once: true }
    );
    printTimer = setTimeout(trigger, 180);
  } catch {
    finish('error');
  }
}

/**
 * Exact reference `oi3Download(j)` standalone printable HTML label sheet download.
 */
export function downloadReferenceLabelDocument(job: ReferenceLabelJob): void {
  if (typeof document === 'undefined') return;
  const html = buildReferenceLabelDocument(job);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ZYRO_${job.id.replace(/[^A-Za-z0-9_-]/g, '_')}_labels.html`;
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
