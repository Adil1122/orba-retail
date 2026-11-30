// @ts-nocheck
'use client';

import React from 'react';
import { dcStyle, dcStr } from '@/lib/dcRuntime';
import { SET, initials, n } from '@/lib/common';

const DEFAULT_PROPS: Record<string, any> = {
  fbr: 'auto',
  offline: false,
};

function barsPath(seed) {
  var d = '', x = 4, s = Number(seed || 1001);
  while (x < 214) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    var w = 1 + ((s >> 9) % 3);
    d += 'M' + x + ' 0h' + w + 'v38h-' + w + 'z';
    x += w + 1 + ((s >> 13) % 3);
  }
  return d;
}

class Receipt80Base extends React.Component<any, any> {
  static defaultProps = DEFAULT_PROPS;

  renderVals() {
    var p = this.props || {};
    var sale = p.sale || {
      billNo: 1001,
      receiptNumber: 'RCP-1001',
      lines: [],
      subtotal: 0,
      discount: 0,
      total: 0,
      count: 0,
      staff: 'Cashier',
      customer: null,
      method: 'Cash',
      parts: [],
      received: 0,
      change: 0,
      dueAmount: 0,
    };
    var RC = SET.rc || {};
    var shopName = sale.shop?.name || SET.shop?.name || 'ZYRO Retail POS';
    var shopAddr = [sale.shop?.branch, sale.shop?.address, sale.shop?.city].filter(Boolean).join(', ');
    var shopPhone = sale.shop?.phone || '';
    var isCash =
      sale.method === 'Cash' ||
      (sale.parts || []).some((pt) => pt.methodCode === 'cash' || pt.method === 'Cash');
    var lines = (sale.lines || []).map(function (l) {
      return {
        name: l.name,
        variant: l.variant || l.sku || '',
        qty: l.qty,
        eachN: n(l.price || 0),
        totalN: n(l.total != null ? l.total : (l.price || 0) * (l.qty || 0)),
        hasDisc: (l.disc || 0) > 0,
        discN: n(l.disc || 0),
      };
    });
    var dateStr = [sale.dateLabel || new Date().toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' }), sale.time || '']
      .filter(Boolean)
      .join(' · ');

    return {
      billNo: sale.billNo,
      receiptNumber: sale.receiptNumber || 'RCP-' + sale.billNo,
      dateStr: dateStr,
      paperW: SET.pr?.paper === 58 ? 232 : 320,
      shopName: shopName,
      shopIni: initials(shopName),
      shopAddr: shopAddr,
      shopPhone: shopPhone,
      hasAddr: Boolean(shopAddr || shopPhone),
      logoOn: RC.logo !== false,
      hasTop: !!(RC.top || '').trim(),
      topLine: RC.top || '',
      hasDays: (RC.days || 0) > 0,
      days: RC.days || 0,
      foot: RC.foot || 'Thank you for shopping with us!',
      urdu: RC.lang === 'both',
      custOn: !!sale.customer,
      staff: sale.staff || 'Cashier',
      custName: sale.customer ? sale.customer.name : '',
      lines: lines,
      count: sale.count || lines.reduce((a, x) => a + Number(x.qty || 0), 0),
      subN: n(sale.subtotal || 0),
      hasDisc: (sale.discount || 0) > 0,
      discN: n(sale.discount || 0),
      totalN: n(sale.total || 0),
      parts: (sale.parts || []).map(function (x) {
        return { label: x.method + (x.ref ? ' · ' + x.ref : ''), n: n(x.amount || 0) };
      }),
      isCash: isCash,
      recvN: n(sale.received || sale.total || 0),
      changeN: n(sale.change || 0),
      hasDue: (sale.dueAmount || 0) > 0,
      dueN: n(sale.dueAmount || 0),
      hasNote: Boolean(sale.notes),
      notes: sale.notes || '',
      bars: barsPath(sale.billNo),
      barText: sale.receiptNumber || 'RCP-' + sale.billNo,
    };
  }
}

export default class Receipt80 extends Receipt80Base {
  static defaultProps = DEFAULT_PROPS;

  constructor(props: any) {
    super(props);
    if (!this.state) this.state = {};
  }

  render() {
    const v: any = this.renderVals ? this.renderVals() : {};
    return (
      <>
        <article aria-label={("Receipt for Bill " + dcStr(v?.billNo))} style={dcStyle(("width:" + dcStr(v?.paperW) + "px;background:#ffffff;color:#111111;font-family:Outfit,'Segoe UI',Roboto,system-ui,sans-serif;font-size:13px;line-height:1.45;padding:22px 20px 24px;box-shadow:0 1px 2px rgba(12,20,50,.08),0 8px 24px rgba(12,20,50,.08);display:flex;flex-direction:column;gap:10px"))}><div style={dcStyle("display:flex;flex-direction:column;align-items:center;gap:3px;text-align:center")}>{Boolean(v?.logoOn) ? (<><span aria-hidden="true" style={dcStyle("width:40px;height:40px;border-radius:10px;background:#111111;color:#ffffff;display:flex;align-items:center;justify-content:center;font-family:Outfit,sans-serif;font-size:16px;font-weight:700")}>{dcStr(v?.shopIni)}</span></>) : null}<span style={dcStyle("margin-top:4px;font-family:Outfit,sans-serif;font-size:17px;font-weight:700")}>{dcStr(v?.shopName)}</span>{Boolean(v?.hasAddr) ? (<>{v?.shopAddr ? <span>{dcStr(v?.shopAddr)}</span> : null}{v?.shopPhone ? <span className="num">{dcStr(v?.shopPhone)}</span> : null}</>) : null}{Boolean(v?.hasTop) ? (<><span style={dcStyle("margin-top:4px;font-weight:700")}>{dcStr(v?.topLine)}</span></>) : null}</div><div style={dcStyle("border-top:1px dashed #9A9A9A")}></div><div className="num" style={dcStyle("display:grid;grid-template-columns:auto 1fr;column-gap:10px;row-gap:2px")}><span>{"Bill"}</span><span style={dcStyle("text-align:right;font-weight:600")}>{dcStr(v?.billNo)}</span><span>{"Receipt"}</span><span style={dcStyle("text-align:right")}>{dcStr(v?.receiptNumber)}</span><span>{"Date"}</span><span style={dcStyle("text-align:right")}>{dcStr(v?.dateStr)}</span><span>{"Cashier"}</span><span style={dcStyle("text-align:right")}>{dcStr(v?.staff)}</span>{Boolean(v?.custOn) ? (<><span>{"Customer"}</span><span style={dcStyle("text-align:right")}>{dcStr(v?.custName)}</span></>) : null}</div><div style={dcStyle("border-top:1px dashed #9A9A9A")}></div><div style={dcStyle("display:flex;flex-direction:column;gap:8px")}>{(v?.lines || []).map((l: any, $index: number) => (<React.Fragment key={$index}><div style={dcStyle("display:flex;flex-direction:column")}><span style={dcStyle("font-weight:600")}>{dcStr(l?.name)}</span><span className="num" style={dcStyle("display:flex;justify-content:space-between;gap:8px")}><span>{(l?.variant ? dcStr(l?.variant) + " · " : "") + dcStr(l?.qty) + " × " + dcStr(l?.eachN)}</span><span style={dcStyle("font-weight:600")}>{dcStr(l?.totalN)}</span></span>{Boolean(l?.hasDisc) ? (<><span className="num" style={dcStyle("display:flex;justify-content:space-between")}><span>{"Line discount"}</span><span>{("−" + dcStr(l?.discN))}</span></span></>) : null}</div></React.Fragment>))}</div><div style={dcStyle("border-top:1px dashed #9A9A9A")}></div><div className="num" style={dcStyle("display:flex;flex-direction:column;gap:2px")}><span style={dcStyle("display:flex;justify-content:space-between")}><span>{("Subtotal · " + dcStr(v?.count) + " items")}</span><span>{dcStr(v?.subN)}</span></span>{Boolean(v?.hasDisc) ? (<><span style={dcStyle("display:flex;justify-content:space-between")}><span>{"Discount"}</span><span>{("−" + dcStr(v?.discN))}</span></span></>) : null}<span style={dcStyle("margin-top:4px;display:flex;justify-content:space-between;align-items:baseline;font-family:Outfit,sans-serif;font-size:20px;font-weight:700")}><span>{"Total"}</span><span><span className="rs">{"Rs"}</span>{dcStr(v?.totalN)}</span></span></div><div className="num" style={dcStyle("display:flex;flex-direction:column;gap:2px")}>{(v?.parts || []).map((pt: any, $index: number) => (<React.Fragment key={$index}><span style={dcStyle("display:flex;justify-content:space-between")}><span>{("Paid · " + dcStr(pt?.label))}</span><span>{dcStr(pt?.n)}</span></span></React.Fragment>))}{Boolean(v?.isCash) ? (<><span style={dcStyle("display:flex;justify-content:space-between")}><span>{"Cash received"}</span><span>{dcStr(v?.recvN)}</span></span><span style={dcStyle("display:flex;justify-content:space-between;font-weight:600")}><span>{"Change"}</span><span>{dcStr(v?.changeN)}</span></span></>) : null}{Boolean(v?.hasDue) ? (<><span style={dcStyle("display:flex;justify-content:space-between;font-weight:600")}><span>{"Added to Khata"}</span><span>{dcStr(v?.dueN)}</span></span></>) : null}</div>{Boolean(v?.hasNote) ? (<><div style={dcStyle("border-top:1px dashed #9A9A9A")}></div><span style={dcStyle("color:#444444")}>{("Note: " + dcStr(v?.notes))}</span></>) : null}<div style={dcStyle("border-top:1px dashed #9A9A9A")}></div><div style={dcStyle("text-align:center;display:flex;flex-direction:column;gap:2px")}>{Boolean(v?.hasDays) ? (<><span>{("Exchange or return within " + dcStr(v?.days) + " days with this bill.")}</span></>) : null}<span style={dcStyle("white-space:pre-line")}>{dcStr(v?.foot)}</span>{Boolean(v?.urdu) ? (<><span lang="ur" dir="rtl" style={dcStyle("font-family:'Noto Naskh Arabic',serif")}>{"شکریہ! دوبارہ تشریف لائیں"}</span></>) : null}</div><div style={dcStyle("display:flex;flex-direction:column;align-items:center;gap:4px;margin-top:2px")}><svg aria-hidden="true" width="220" height="38" viewBox="0 0 220 38"><path d={(v?.bars) == null || (v?.bars) === false ? undefined : (v?.bars) === true ? '' : String(v?.bars)} fill="#111111"></path></svg><span className="mono" style={dcStyle("font-size:13px;letter-spacing:.12em")}>{dcStr(v?.barText)}</span></div></article>
      </>
    );
  }
}
