import {
  renderReferenceLabelSvg,
  resolveReferenceMedia,
} from '@/lib/labelDesignEngine';
import type { LabelMediaSize } from '@/lib/printersApi';

function escHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => {
    switch (ch) {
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
        return ch;
    }
  });
}

export interface DiagnosticDocumentResult {
  html: string;
  filename: string;
  mediaLabel: string;
}

/**
 * Builds the standalone receipt diagnostic test HTML matching the reference
 * SetPrinter `downloadDiagnostic('receipt')` layout and physical `@page` sizing.
 */
export function buildReceiptDiagnosticDocument(
  paperWidthMm: 58 | 80,
  shopName?: string
): DiagnosticDocumentResult {
  const w = paperWidthMm === 58 ? 58 : 80;
  const h = 80;
  const headerBrand = shopName?.trim()
    ? `${escHtml(shopName.trim())} · RECEIPT TEST`
    : 'ZYRO RECEIPT TEST';

  const content =
    `<div style="font:12px Arial,sans-serif;text-align:center;padding:4mm;color:#111">` +
    `<b>${headerBrand}</b>` +
    `<p>Diagnostic only · Not a sale</p>` +
    `<hr style="border:0;border-top:1px dashed #444;margin:8px 0">` +
    `<p>Receipt width ${w} mm</p>` +
    `<p>Dedicated receipt printer</p>` +
    `<hr style="border:0;border-top:1px dashed #444;margin:8px 0">` +
    `<p>Check alignment and readability.</p>` +
    `</div>`;

  const html =
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<title>ZYRO receipt diagnostic</title>` +
    `<style>` +
    `@page{size:${w}mm ${h}mm;margin:0}` +
    `html,body{margin:0;padding:0}` +
    `*{box-sizing:border-box}` +
    `.sheet{width:${w}mm;height:${h}mm;overflow:hidden;background:white}` +
    `.sheet svg{display:block;width:100%;height:100%}` +
    `@media screen{body{background:#eee;padding:16px;font:14px Arial,sans-serif}.sheet{margin:16px auto;box-shadow:0 2px 10px rgba(0,0,0,.12)}header{max-width:560px;margin:auto}}` +
    `@media print{header{display:none}}` +
    `</style></head><body>` +
    `<header><b>ZYRO RECEIPT TEST · NOT A BUSINESS RECORD</b>` +
    `<p>Choose the dedicated receipt printer, exact ${w} × ${h} mm media, scale 100%, no margins or headers.</p>` +
    `<button onclick="window.print()">Print this test page</button></header>` +
    `<div class="sheet">${content}</div>` +
    `</body></html>`;

  return {
    html,
    filename: `ZYRO_receipt_test_${w}x${h}.html`,
    mediaLabel: `${w}mm`,
  };
}

/**
 * Builds the standalone label diagnostic test HTML matching the reference
 * SetPrinter `downloadDiagnostic('label')` with Code 128 barcode `290000000000`
 * and exact physical sticker dimensions (`38x25`, `38.1x25.4`, `50x30`, `50x25`).
 */
export function buildLabelDiagnosticDocument(
  mediaSize: LabelMediaSize,
  dpi: 203 | 300
): DiagnosticDocumentResult {
  const safeMedia = mediaSize === 'A4' ? '38x25' : mediaSize;
  const media = resolveReferenceMedia(safeMedia, dpi);
  const rendered = renderReferenceLabelSvg(
    {
      name: 'TEST ONLY - NOT STOCK',
      alias: 'DIAG',
      colour: 'Diagnostic',
      size: '',
      code: '290000000000',
      price: 0,
    },
    media,
    { header: 'product', brand: '', weight: 'bold', price: false }
  );

  const html =
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<title>ZYRO label diagnostic</title>` +
    `<style>` +
    `@page{size:${media.w}mm ${media.h}mm;margin:0}` +
    `html,body{margin:0;padding:0}` +
    `*{box-sizing:border-box}` +
    `.sheet{width:${media.w}mm;height:${media.h}mm;overflow:hidden;background:white}` +
    `.sheet svg{display:block;width:100%;height:100%}` +
    `@media screen{body{background:#eee;padding:16px;font:14px Arial,sans-serif}.sheet{margin:16px auto;box-shadow:0 2px 10px rgba(0,0,0,.12)}header{max-width:560px;margin:auto}}` +
    `@media print{header{display:none}}` +
    `</style></head><body>` +
    `<header><b>ZYRO LABEL TEST · NOT A BUSINESS RECORD</b>` +
    `<p>Choose the dedicated label printer, exact ${media.w} × ${media.h} mm media, scale 100%, no margins or headers. Do not use a diagnostic label on merchandise.</p>` +
    `<button onclick="window.print()">Print this test page</button></header>` +
    `<div class="sheet">${rendered.svg}</div>` +
    `</body></html>`;

  return {
    html,
    filename: `ZYRO_label_test_${media.w}x${media.h}.html`,
    mediaLabel: media.label,
  };
}

/**
 * Opens the browser print dialog using an isolated hidden iframe (no popups / window.open).
 * Never claims physical paper output succeeded; returns honest browser print status.
 */
export function printDiagnosticDocument(
  html: string,
  kind: 'receipt' | 'label',
  onDialogClosed?: () => void
): string {
  if (typeof document === 'undefined') {
    throw new Error('Printing requires a browser environment.');
  }

  const existing = document.getElementById('zyro-printer-diag-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'zyro-printer-diag-frame';
  iframe.title = kind === 'label' ? 'Print label diagnostic' : 'Print receipt diagnostic';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText =
    'position:fixed;left:-9999px;top:0;width:600px;height:400px;border:0;visibility:hidden;pointer-events:none;';
  document.body.appendChild(iframe);

  let finished = false;
  let printTimer: ReturnType<typeof setTimeout> | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (finished) return;
    finished = true;
    if (printTimer !== null) {
      clearTimeout(printTimer);
      printTimer = null;
    }
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    try {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    } catch {
      // ignore
    }
    if (onDialogClosed) onDialogClosed();
  };

  let triggered = false;
  const triggerPrint = () => {
    if (triggered || finished) return;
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
      fallbackTimer = setTimeout(cleanup, 60_000);
    } catch {
      cleanup();
    }
  };

  try {
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      cleanup();
      throw new Error('Could not initialize print preview frame. Download the test page instead.');
    }
    doc.open();
    doc.write(html);
    doc.close();

    iframe.addEventListener(
      'load',
      () => {
        if (finished) return;
        if (printTimer !== null) clearTimeout(printTimer);
        printTimer = setTimeout(triggerPrint, 80);
      },
      { once: true }
    );
    printTimer = setTimeout(triggerPrint, 180);

    return `Print dialog requested. Select the dedicated ${kind} printer. Physical output unconfirmed.`;
  } catch (err: any) {
    cleanup();
    throw new Error(
      err?.message || 'Could not open print dialog. Download the separate test file instead.'
    );
  }
}

export function downloadDiagnosticDocument(html: string, filename: string): string {
  if (typeof document === 'undefined') {
    throw new Error('Download requires a browser environment.');
  }
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  return 'Test file prepared. Open it and select the correct printer; physical output not verified.';
}
