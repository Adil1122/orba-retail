import type { CompletedSaleRecord } from './sellApi';

function escHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtRs(value: number): string {
  const num = Number(value || 0);
  return Math.round(num).toLocaleString('en-PK');
}

export function buildThermalReceiptHtml(sale: CompletedSaleRecord, paperMm: 58 | 80 = 80, isCopy = false): string {
  const widthCss = paperMm === 58 ? '58mm' : '80mm';
  const shopName = escHtml(sale.shop?.name || 'ZYRO Retail POS');
  const branchLine = escHtml(
    [sale.shop?.branch, sale.shop?.address, sale.shop?.city].filter(Boolean).join(' · ')
  );
  const phoneLine = escHtml(sale.shop?.phone || '');
  const dateText = escHtml([sale.dateLabel, sale.time].filter(Boolean).join(' · '));
  const staffName = escHtml(sale.staff || 'Cashier');
  const custName = sale.customer ? escHtml(sale.customer.name) : '';
  const custPhone = sale.customer?.phone ? escHtml(sale.customer.phone) : '';

  const itemRows = (sale.lines || [])
    .map((line) => {
      const name = escHtml(line.name);
      const variant = escHtml(line.variant || line.sku || '');
      const qtyLine = `${line.qty} × Rs ${fmtRs(line.price)}`;
      const lineTot = fmtRs(line.total ?? line.price * line.qty - (line.disc || 0));
      const discHtml =
        (line.disc || 0) > 0
          ? `<div class="row muted"><span>Line discount</span><span>-Rs ${fmtRs(line.disc)}</span></div>`
          : '';
      return `<div class="item">
        <div class="item-name">${name}</div>
        <div class="row"><span>${variant ? `${variant} · ` : ''}${escHtml(qtyLine)}</span><b>Rs ${escHtml(lineTot)}</b></div>
        ${discHtml}
      </div>`;
    })
    .join('');

  const paymentRows = (sale.parts || [])
    .map((pt) => {
      const label = escHtml(pt.method + (pt.ref ? ` · ${pt.ref}` : ''));
      return `<div class="row"><span>Paid · ${label}</span><span>Rs ${escHtml(fmtRs(pt.amount))}</span></div>`;
    })
    .join('');

  const cashRow =
    sale.parts?.some((p) => p.methodCode === 'cash' || p.method === 'Cash')
      ? `<div class="row"><span>Cash received</span><span>Rs ${escHtml(fmtRs(sale.received))}</span></div>
         <div class="row bold"><span>Change</span><span>Rs ${escHtml(fmtRs(sale.change))}</span></div>`
      : '';

  const dueRow =
    (sale.dueAmount || 0) > 0
      ? `<div class="row bold"><span>Added to Khata</span><span>Rs ${escHtml(fmtRs(sale.dueAmount))}</span></div>`
      : '';

  const discountRow =
    (sale.discount || 0) > 0
      ? `<div class="row"><span>Discount</span><span>-Rs ${escHtml(fmtRs(sale.discount))}</span></div>`
      : '';

  const noteRow = sale.notes
    ? `<div class="sep"></div><div class="muted">Note: ${escHtml(sale.notes)}</div>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Bill #${escHtml(sale.billNo)}</title>
<style>
  @page { size: ${widthCss} auto; margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #111111;
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    font-size: ${paperMm === 58 ? '11px' : '12px'};
    line-height: 1.4;
    width: ${widthCss};
  }
  .ticket {
    width: ${widthCss};
    padding: 8px 10px 10px;
  }
  .center { text-align: center; }
  .shop { font-size: ${paperMm === 58 ? '14px' : '16px'}; font-weight: 700; margin-bottom: 2px; }
  .copy { font-size: 10px; font-weight: 700; letter-spacing: 0.08em; margin-top: 2px; }
  .muted { color: #444444; font-size: ${paperMm === 58 ? '10px' : '11px'}; }
  .sep { border-top: 1px dashed #666666; margin: 7px 0; }
  .row { display: flex; justify-content: space-between; gap: 6px; }
  .bold { font-weight: 700; }
  .item { margin-bottom: 6px; }
  .item:last-child { margin-bottom: 0; }
  .item-name { font-weight: 600; }
  .total { display: flex; justify-content: space-between; align-items: baseline; font-size: ${paperMm === 58 ? '15px' : '17px'}; font-weight: 700; margin-top: 4px; }
  .foot { text-align: center; margin-top: 8px; font-size: 11px; color: #333333; }
</style>
</head>
<body>
  <div class="ticket">
    <div class="center">
      <div class="shop">${shopName}</div>
      ${branchLine ? `<div class="muted">${branchLine}</div>` : ''}
      ${phoneLine ? `<div class="muted">${phoneLine}</div>` : ''}
      ${isCopy ? `<div class="copy">DUPLICATE COPY</div>` : ''}
    </div>
    <div class="sep"></div>
    <div class="row"><span>Bill #</span><b>${escHtml(sale.billNo)}</b></div>
    <div class="row"><span>Receipt</span><span>${escHtml(sale.receiptNumber || `RCP-${sale.billNo}`)}</span></div>
    <div class="row"><span>Date</span><span>${dateText}</span></div>
    <div class="row"><span>Cashier</span><span>${staffName}</span></div>
    ${custName ? `<div class="row"><span>Customer</span><span>${custName}${custPhone ? ` (${custPhone})` : ''}</span></div>` : ''}
    <div class="sep"></div>
    ${itemRows}
    <div class="sep"></div>
    <div class="row"><span>Subtotal (${escHtml(sale.count)} items)</span><span>Rs ${escHtml(fmtRs(sale.subtotal))}</span></div>
    ${discountRow}
    <div class="total"><span>Total</span><span>Rs ${escHtml(fmtRs(sale.total))}</span></div>
    <div class="sep"></div>
    ${paymentRows}
    ${cashRow}
    ${dueRow}
    ${noteRow}
    <div class="sep"></div>
    <div class="foot">Thank you for shopping with us!</div>
  </div>
</body>
</html>`;
}

/**
 * Directly prints a thermal receipt via a hidden iframe (no intermediate preview modal,
 * snug auto height with zero trailing blank paper).
 */
export function printSaleReceiptDirect(sale: CompletedSaleRecord, paperMm: 58 | 80 = 80, isCopy = false): string {
  if (typeof document === 'undefined') return 'Printing requires a browser.';
  const html = buildThermalReceiptHtml(sale, paperMm, isCopy);
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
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
    iframe.contentWindow.focus();
    iframe.contentWindow.onafterprint = cleanup;
    setTimeout(() => {
      try {
        iframe.contentWindow?.print();
      } finally {
        setTimeout(cleanup, 30000);
      }
    }, 80);
    return `Print dialog opened (${paperMm}mm thermal receipt).`;
  } catch (err: any) {
    cleanup();
    throw new Error(err?.message || 'Could not print receipt.');
  }
}

export function downloadSaleReceipt(sale: CompletedSaleRecord, paperMm: 58 | 80 = 80, isCopy = false): string {
  if (typeof document === 'undefined') return 'Download requires a browser.';
  const html = buildThermalReceiptHtml(sale, paperMm, isCopy);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Bill_${sale.billNo}_${paperMm}mm${isCopy ? '_COPY' : ''}.html`;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
  return `Downloaded Bill_${sale.billNo}_${paperMm}mm.html`;
}
