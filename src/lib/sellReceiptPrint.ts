import { SET } from './common';
import type { CompletedSaleRecord } from './sellApi';

const C128_PATTERNS = [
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

function escHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => {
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

function fmtMoney(amount: number): string {
  const num = Number(amount || 0);
  return num.toLocaleString('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function billLookupCode(billNo: number): string {
  const digits = String(Math.abs(Math.trunc(Number(billNo || 0)))).padStart(10, '0').slice(-10);
  return '91' + digits;
}

function renderCode128Svg(code: string): string {
  if (!/^91\d{10}$/.test(code)) return '';
  const values: number[] = [105];
  for (let i = 0; i < code.length; i += 2) {
    values.push(Number(code.slice(i, i + 2)));
  }
  const checksum = values.reduce((sum, v, i) => sum + v * (i || 1), 0) % 103;
  values.push(checksum, 106);

  let x = 10;
  let rects = '';
  values.forEach((v) => {
    const pattern = C128_PATTERNS[v] || '';
    Array.from(pattern).forEach((w, idx) => {
      if (idx % 2 === 0) {
        rects += `<rect x="${x}" y="0" width="${w}" height="36"/>`;
      }
      x += Number(w);
    });
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ${x + 10} 36" style="max-width:44mm;display:block;margin:auto" role="img" aria-label="Bill lookup barcode"><rect width="100%" height="100%" fill="white"/><g fill="black">${rects}</g></svg>`;
}

function formatRecordedAt(sale: CompletedSaleRecord): string {
  if (sale.soldAt) {
    const dt = new Date(sale.soldAt);
    if (!Number.isNaN(dt.getTime())) {
      const yyyy = dt.getFullYear();
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const dd = String(dt.getDate()).padStart(2, '0');
      const h24 = dt.getHours();
      const min = String(dt.getMinutes()).padStart(2, '0');
      const h12 = ((h24 + 11) % 12) + 1;
      const ampm = h24 >= 12 ? 'pm' : 'am';
      return `${yyyy}-${mm}-${dd} ${h12}:${min} ${ampm}`;
    }
  }
  return [sale.dateLabel, sale.time].filter(Boolean).join(' ');
}

function rowHtml(label: string, value: string): string {
  return `<div class="row"><span>${escHtml(label)}</span><strong>${escHtml(value)}</strong></div>`;
}

/**
 * Builds the thermal receipt HTML matching the original Orba/oi6Document receipt design
 * with dynamic `@page` height calculation (`orbaFitReceipt`) so Print / Save as PDF
 * outputs a crisp single thermal receipt strip with zero trailing A4 whitespace.
 */
export function buildThermalReceiptHtml(
  sale: CompletedSaleRecord,
  paperMm: number = 80,
  isCopy = false
): string {
  const media: 58 | 80 = Number(paperMm) === 58 ? 58 : 80;
  const rc: Record<string, any> = (SET && SET.rc) || {};
  const copies = SET?.pr?.copies ? 2 : 1;

  const shopName = String(sale.shop?.name || SET?.shop?.name || 'Orba').trim() || 'Orba';
  const shopInitials =
    shopName
      .split(/\s+/)
      .map((part) => part[0] || '')
      .join('')
      .slice(0, 3)
      .toUpperCase() || 'POS';

  const showLogo = rc.logo !== false;
  const hasPngLogo =
    showLogo &&
    typeof rc.logoImage === 'string' &&
    /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(rc.logoImage);

  const logoHtml = hasPngLogo
    ? `<img alt="Shop logo" style="max-width:38mm;max-height:20mm;object-fit:contain" src="${rc.logoImage}">`
    : showLogo
      ? `<div class="mark">${escHtml(shopInitials)}</div>`
      : '';

  const addressParts = [sale.shop?.address, sale.shop?.city, sale.shop?.phone]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  const addressLine = addressParts.join(' · ');
  const showAddr = rc.addr !== false && addressLine.length > 0;

  const noticeText = isCopy ? 'NOT A TAX INVOICE · COPY' : 'NOT A TAX INVOICE';
  const topLine = String(rc.top || '').trim();

  const recordedText = formatRecordedAt(sale);
  const staffName = String(sale.staff || 'Cashier').trim() || 'Cashier';
  const customerName = rc.cust !== false && sale.customer?.name ? String(sale.customer.name).trim() : '';

  const lines = Array.isArray(sale.lines) ? sale.lines : [];
  const itemsHtml = lines
    .map((line) => {
      const unitPrice = Number(line.price || 0);
      const qty = Number(line.qty || 0);
      const lineNet =
        line.total != null ? Number(line.total) : Math.max(0, unitPrice * qty - Number(line.disc || 0));
      const variant = String(line.variant || '').trim();
      return (
        `<div class="item">` +
        `<b>${escHtml(line.name)}</b>` +
        `<p>${escHtml(variant)}</p>` +
        rowHtml(`${qty} × Rs ${fmtMoney(unitPrice)}`, `Rs ${fmtMoney(lineNet)}`) +
        `</div>`
      );
    })
    .join('');

  const regularTotal = lines.length
    ? lines.reduce((sum, l) => sum + Number(l.price || 0) * Number(l.qty || 0), 0)
    : Number(sale.subtotal || 0);
  const tax = Number(sale.tax || 0);
  const fee = Number(sale.fee || 0);
  const total = Number(sale.total || 0);
  const merchandiseNet =
    sale.goods != null ? Number(sale.goods) : Math.max(0, total - tax - fee);
  const totalSavings = Math.max(0, regularTotal - merchandiseNet);

  const parts = Array.isArray(sale.parts) ? sale.parts : [];
  const paymentRowsHtml = parts
    .map((pt) => {
      const label = pt.ref ? `${pt.method} · ${pt.ref}` : pt.method;
      return rowHtml(label, `Rs ${fmtMoney(Number(pt.amount || 0))}`);
    })
    .join('');

  const hasCash =
    sale.method === 'Cash' ||
    parts.some(
      (p) => String(p.methodCode || '').toLowerCase() === 'cash' || String(p.method || '').toLowerCase() === 'cash'
    );
  const cashRowsHtml = hasCash
    ? rowHtml('Cash received', `Rs ${fmtMoney(Number(sale.received || 0))}`) +
      rowHtml('Change', `Rs ${fmtMoney(Number(sale.change || 0))}`)
    : '';

  const dueRowHtml =
    Number(sale.dueAmount || 0) > 0
      ? rowHtml('Added to Khata', `Rs ${fmtMoney(Number(sale.dueAmount || 0))}`)
      : '';

  const noteHtml = sale.notes ? `<p>Note: ${escHtml(sale.notes)}</p>` : '';

  const lookupCode = billLookupCode(sale.billNo);
  const showLookup = rc.lookup !== false;
  const days = Number(rc.days != null ? rc.days : 7);
  const footText = String(rc.foot || 'Shukriya! Please visit again.').replace(/\{days\}/g, String(days));
  const showUrdu = rc.lang === 'both';
  const showPowered = rc.powered !== false;

  const title = `Orba RECEIPT ${escHtml(sale.billNo)}${isCopy ? ' COPY' : ''}`;
  const fitCss =
    `.orba-measuring main{padding:0!important;margin:0!important;width:${media - 8}mm!important;max-width:${media - 8}mm!important}` +
    `@media print{html,body{height:auto!important;margin:0!important;padding:0!important}main{margin:0 auto!important;padding:0!important}}`;

  return (
    `<!doctype html><html lang="en"><head>` +
    `<meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${title}</title>` +
    `<style>` +
    `@page{size:${media}mm 297mm;margin:3mm}` +
    `*{box-sizing:border-box}` +
    `body{margin:0;color:#111;font:12px Arial,sans-serif}` +
    `main{max-width:${media - 8}mm;margin:auto;padding:2mm 0;overflow-wrap:anywhere}` +
    `.row{display:flex;justify-content:space-between;gap:8px;align-items:start;margin:4px 0}` +
    `.row strong{white-space:nowrap;text-align:right}` +
    `h1{font-size:18px;margin:6px 0}` +
    `p{margin:5px 0}` +
    `.center{text-align:center}` +
    `.rule{border-top:1px dashed #555;margin:9px 0}` +
    `.item{break-inside:avoid;border-bottom:1px solid #ddd;padding:5px 0}` +
    `.total{font-size:16px;font-weight:700}` +
    `.mono{font-family:monospace}` +
    `.notice{font-size:11px;font-weight:bold}` +
    `.mark{display:inline-block;border:2px solid #111;padding:6px;font-weight:bold}` +
    `header{padding:12px;background:#eee;font:14px Arial;max-width:700px;margin:auto}` +
    `@media print{header{display:none}main{padding:0}}` +
    `@media screen{body{background:#eee}main{background:white;padding:10px;margin:12px auto}}` +
    `</style>` +
    `<style id="orba-thermal-page">@page{size:${media}mm 297mm;margin:3mm}${fitCss}</style>` +
    `</head><body>` +
    `<header>Select the receipt printer (not the barcode printer). Verify the driver paper width and preview before printing. ` +
    `${copies === 2 ? 'Profile requests 2 copies; select 2 copies in the print dialog.' : 'Select 1 copy unless you need an additional copy.'} ` +
    `<button onclick="window.print()">Open print / Save as PDF dialog</button></header>` +
    `<main>` +
    `<div class="center">` +
    logoHtml +
    `<h1>${escHtml(shopName)}</h1>` +
    (showAddr ? `<p>${escHtml(addressLine)}</p>` : '') +
    `<p class="notice">${escHtml(noticeText)}</p>` +
    (topLine ? `<p><b>${escHtml(topLine)}</b></p>` : '') +
    `</div>` +
    `<div class="rule"></div>` +
    rowHtml('Bill', String(sale.billNo)) +
    rowHtml('Recorded', recordedText) +
    rowHtml('Cashier', staffName) +
    (customerName ? rowHtml('Customer', customerName) : '') +
    `<div class="rule"></div>` +
    itemsHtml +
    rowHtml('Regular total', `Rs ${fmtMoney(regularTotal)}`) +
    rowHtml('Total savings', `Rs ${fmtMoney(totalSavings)}`) +
    rowHtml('Merchandise net', `Rs ${fmtMoney(merchandiseNet)}`) +
    (tax ? rowHtml('Tax', `Rs ${fmtMoney(tax)}`) : '') +
    (fee ? rowHtml('Fee', `Rs ${fmtMoney(fee)}`) : '') +
    `<div class="rule"></div>` +
    `<div class="total">${rowHtml('TOTAL', `Rs ${fmtMoney(total)}`)}</div>` +
    paymentRowsHtml +
    cashRowsHtml +
    dueRowHtml +
    noteHtml +
    `<div class="rule"></div>` +
    `<div class="center">` +
    (showLookup
      ? renderCode128Svg(lookupCode) +
        `<p class="mono">${lookupCode}</p>` +
        `<p>Bill lookup only · not fiscal QR</p>`
      : '') +
    `<p>${escHtml(footText)}</p>` +
    (days > 0 ? `<p>Return/exchange policy: ${escHtml(days)} days, subject to shop approval.</p>` : '') +
    (showUrdu ? `<p lang="ur" dir="rtl">شکریہ، دوبارہ تشریف لائیں۔</p>` : '') +
    (showPowered ? `<p>Powered by Orba</p>` : '') +
    `</div>` +
    `</main>` +
    `<script>` +
    `function orbaFitReceipt(){` +
    `var m=document.querySelector("main");` +
    `if(!m)return;` +
    `document.body.classList.add("orba-measuring");` +
    `var px=m.getBoundingClientRect().height;` +
    `document.body.classList.remove("orba-measuring");` +
    `var mm=Math.ceil(px*25.4/96+10);` +
    `if(mm>=30&&mm<=1000){` +
    `var st=document.getElementById("orba-thermal-page");` +
    `if(st)st.textContent="@page{size:${media}mm "+mm+"mm;margin:3mm}${fitCss}";` +
    `}` +
    `}` +
    `window.addEventListener("beforeprint",orbaFitReceipt);` +
    `window.addEventListener("load",orbaFitReceipt);` +
    `</` +
    `script>` +
    `</body></html>`
  );
}

/**
 * Directly prints a thermal receipt via a hidden full-viewport iframe so
 * `orbaFitReceipt()` measures the real rendered receipt height before invoking
 * the browser print dialog (matching the original thermal page sizing).
 */
export function printSaleReceiptDirect(
  sale: CompletedSaleRecord,
  paperMm: number = 80,
  isCopy = false
): string {
  if (typeof document === 'undefined') return 'Printing requires a browser.';
  const media: 58 | 80 = Number(paperMm) === 58 ? 58 : 80;
  const html = buildThermalReceiptHtml(sale, media, isCopy);

  const existing = document.getElementById('zyro-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'zyro-print-frame';
  iframe.title = 'Print receipt';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText =
    'position:fixed;left:-9999px;top:0;width:800px;height:600px;border:0;visibility:hidden;pointer-events:none;';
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
    setTimeout(() => {
      try {
        window.focus();
        document.getElementById('pos-search')?.focus({ preventScroll: true });
      } catch {
        // ignore
      }
    }, 50);
  };

  let triggered = false;
  const triggerPrint = () => {
    if (triggered || finished) return;
    triggered = true;
    try {
      const win = iframe.contentWindow as (Window & { orbaFitReceipt?: () => void }) | null;
      if (!win) {
        cleanup();
        return;
      }
      if (typeof win.orbaFitReceipt === 'function') {
        win.orbaFitReceipt();
      }
      win.addEventListener('afterprint', cleanup, { once: true });
      win.focus();
      win.print();
      fallbackTimer = setTimeout(cleanup, 60000);
    } catch {
      cleanup();
    }
  };

  try {
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      cleanup();
      throw new Error('Could not initialize print frame.');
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

    return `Print dialog opened (${media}mm thermal receipt).`;
  } catch (err: any) {
    cleanup();
    throw new Error(err?.message || 'Could not print receipt.');
  }
}

export function downloadSaleReceipt(
  sale: CompletedSaleRecord,
  paperMm: number = 80,
  isCopy = false
): string {
  if (typeof document === 'undefined') return 'Download requires a browser.';
  const media: 58 | 80 = Number(paperMm) === 58 ? 58 : 80;
  const html = buildThermalReceiptHtml(sale, media, isCopy);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Orba_RECEIPT_${sale.billNo}_${media}${isCopy ? '_COPY' : ''}.html`;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
  return `Downloaded Orba_RECEIPT_${sale.billNo}_${media}${isCopy ? '_COPY' : ''}.html`;
}
