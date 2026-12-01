// @ts-nocheck
'use client';

import React from 'react';
import { dcStyle, dcStr } from '@/lib/dcRuntime';
import { ICONS, METHODS, SET, STATUS, n, openBoard, rz } from '@/lib/common';
import Receipt80 from '@/components/pos/Receipt80';
import { downloadBillInvoice, printBillInvoiceDirect } from '@/lib/sellReceiptPrint';
import { loadRuntimePrintConfig, printersApi } from '@/lib/printersApi';

const DEFAULT_PROPS: Record<string, any> = {
  w: 1280,
  h: 800,
  offline: false,
  fbr: 'auto',
};

class CompleteBase extends React.Component<any, any> {
  static defaultProps = DEFAULT_PROPS;

  constructor(props) {
    super(props);
    this.state = { printing: false, prints: 0, billMessage: '', cfgRev: 0 };
  }

  componentDidMount() {
    void loadRuntimePrintConfig().then(() => {
      this.setState((prev: any) => ({ cfgRev: (prev?.cfgRev || 0) + 1 }));
    });
  }

  renderVals() {
    var self = this, s = this.state, p = this.props || {};
    var W = p.w || 1280, H = p.h || 800, tight = H < 700;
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
    var isCash =
      sale.method === 'Cash' ||
      (sale.parts || []).some((pt) => pt.methodCode === 'cash' || pt.method === 'Cash');
    var mix = '';
    if (isCash && (sale.change || 0) > 0) {
      var r = Math.round(sale.change), parts = [];
      [5000, 1000, 500, 100, 50, 20, 10].forEach(function (v) {
        var k = Math.floor(r / v);
        if (k) {
          parts.push(k + ' × ' + n(v));
          r -= k * v;
        }
      });
      mix = parts.join(' · ');
    }
    var cu = sale.customer;
    var saveChip = { bg: STATUS.ok.bg, fg: STATUS.ok.fg, d: ICONS.check, text: 'Saved to database' };
    var fbrChip = { bg: STATUS.neutral.bg, fg: STATUS.neutral.fg, text: sale.receiptNumber || 'Receipt #' + sale.billNo };
    var paidNote =
      sale.method === 'Split'
        ? 'Split across ' + (sale.parts || []).length + ' payments.'
        : sale.method === 'Khata'
          ? 'Recorded on customer Khata balance.'
          : isCash
            ? ''
            : 'Paid via ' + sale.method + '.';
    var asideW = W < 1200 ? 340 : 400;
    var rScale = W < 1200 ? 0.9 : 1;
    var rawPaper = Number(SET.pr?.paper || 80);
    var paperMm: 58 | 80 | 210 = rawPaper === 58 ? 58 : rawPaper === 210 ? 210 : 80;

    return {
      saleTime: sale.time || '',
      paidTitle: sale.method === 'Khata' ? 'Recorded on Khata' : 'Paid in full',
      ic: ICONS,
      W: W,
      H: H,
      gap: tight ? 12 : 18,
      padY: tight ? 20 : 32,
      boxPad: tight ? 16 : 24,
      bigSize: tight ? 34 : 52,
      billNo: sale.billNo,
      staff: sale.staff || 'Cashier',
      custLine: cu ? cu.name : 'Walk-in',
      nextBill: Number(sale.billNo || 1000) + 1,
      saveChip: saveChip,
      fbrChip: fbrChip,
      sale: sale,
      giveChange: isCash && (sale.change || 0) > 0,
      paidFull: !(isCash && (sale.change || 0) > 0),
      changeN: n(sale.change || 0),
      recvN: n(sale.received || 0),
      totalN: n(sale.total || 0),
      mix: mix ? 'Give back: ' + mix : '',
      paidNote: paidNote,
      parts: (sale.parts || []).map(function (x) {
        var m =
          METHODS.filter(function (mm) {
            return mm.label.toLowerCase() === String(x.method || '').toLowerCase() || mm.id === x.methodCode;
          })[0] || METHODS[0];
        return {
          label: x.method + (x.ref ? ' · ' + x.ref.slice(-6) : ''),
          n: n(x.amount || 0),
          d: m.d,
        };
      }),
      printing: s.printing,
      notPrinting: !s.printing,
      printLabel: s.prints > 0 ? 'Print receipt again' : 'Print receipt',
      billMediaNote:
        paperMm === 210
          ? 'A4 invoice format · prints directly via browser dialog.'
          : 'Thermal ' + paperMm + 'mm receipt · prints directly via browser dialog.',
      billMessageOn: !!s.billMessage,
      billMessage: s.billMessage || '',
      downloadBill: function () {
        try {
          const msg = downloadBillInvoice(sale, paperMm, s.prints > 0);
          self.setState({ billMessage: msg });
          void printersApi.logPrintJob({
            printerId: SET.pr?.defaultReceiptPrinterId || null,
            documentType: paperMm === 210 ? 'invoice' : 'receipt',
            referenceLabel: `Bill #${sale.billNo}`,
            mediaSize: paperMm === 210 ? 'A4' : `${paperMm}mm`,
            copies: Number(SET.pr?.copiesCount || (SET.pr?.copies ? 2 : 1)),
            saleId: sale.id || null,
            status: 'downloaded',
          });
        } catch (e: any) {
          self.setState({ billMessage: e?.message || 'Could not download receipt.' });
        }
      },
      print: function () {
        try {
          const msg = printBillInvoiceDirect(sale, paperMm, s.prints > 0);
          self.setState({ prints: s.prints + 1, billMessage: msg });
          void printersApi.logPrintJob({
            printerId: SET.pr?.defaultReceiptPrinterId || null,
            documentType: paperMm === 210 ? 'invoice' : 'receipt',
            referenceLabel: `Bill #${sale.billNo}`,
            mediaSize: paperMm === 210 ? 'A4' : `${paperMm}mm`,
            copies: Number(SET.pr?.copiesCount || (SET.pr?.copies ? 2 : 1)),
            saleId: sale.id || null,
            status: 'dialog_opened',
          });
        } catch (e: any) {
          self.setState({ billMessage: e?.message || 'Could not open printer.' });
        }
      },
      newSale: function () {
        if (p.onNewSale) p.onNewSale();
        else openBoard('Main');
      },
      scanNext: function () {
        if (p.onScanNext) p.onScanNext();
        else openBoard('Main');
      },
      asideW: asideW,
      rScale: rScale,
    };
  }
}

rz(CompleteBase, 1280, 800);

export default class Complete extends CompleteBase {
  static defaultProps = DEFAULT_PROPS;

  constructor(props: any) {
    super(props);
    if (!this.state) this.state = {};
  }

  render() {
    const v: any = this.renderVals ? this.renderVals() : {};
    return (
      <>
        <div className="rzc-stack" data-nar={(v?.nar) == null || (v?.nar) === false ? undefined : (v?.nar) === true ? '' : String(v?.nar)} data-mid={(v?.mid) == null || (v?.mid) === false ? undefined : (v?.mid) === true ? '' : String(v?.mid)} data-cmp={(v?.cmp) == null || (v?.cmp) === false ? undefined : (v?.cmp) === true ? '' : String(v?.cmp)} style={dcStyle(("width:" + dcStr(v?.W) + "px;height:" + dcStr(v?.H) + "px;position:relative;overflow:hidden;display:flex;background:#F1E4D1;color:#162660;font-family:Outfit,'Segoe UI',Roboto,system-ui,sans-serif;font-size:15px"))}><main className="rzc-free rz-pad" style={dcStyle(("flex:1;min-width:0;display:flex;flex-direction:column;gap:" + dcStr(v?.gap) + "px;padding:" + dcStr(v?.padY) + "px 40px"))}><div className="rz-wrap" style={dcStyle("display:flex;align-items:center;gap:16px")}><span style={dcStyle("width:64px;height:64px;flex:none;border-radius:999px;background:#E8F6EE;color:#14532D;display:flex;align-items:center;justify-content:center;animation:zpop .35s ease-out")}><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.check) == null || (v?.ic?.check) === false ? undefined : (v?.ic?.check) === true ? '' : String(v?.ic?.check)} style={dcStyle("stroke-dasharray:48;animation:zdraw .45s ease-out")}></path></svg></span><div className="rz-basis" style={dcStyle("flex:1;min-width:0")}><h1 style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:26px;font-weight:700")}>{"Sale completed"}</h1><span className="num" style={dcStyle("font-size:15px;color:#454F70")}>{("Bill " + dcStr(v?.billNo) + (v?.saleTime ? " · " + dcStr(v?.saleTime) : "") + " · " + dcStr(v?.staff) + " · " + dcStr(v?.custLine))}</span></div><span role="status" style={dcStyle(("height:32px;flex:none;padding:0 12px;border-radius:999px;background:" + dcStr(v?.saveChip?.bg) + ";color:" + dcStr(v?.saveChip?.fg) + ";font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:6px"))}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.saveChip?.d) == null || (v?.saveChip?.d) === false ? undefined : (v?.saveChip?.d) === true ? '' : String(v?.saveChip?.d)}></path></svg>{dcStr(v?.saveChip?.text)}</span></div>{Boolean(v?.giveChange) ? (<><div className="rz-wrap" role="status" style={dcStyle(("border-radius:22px;background:#162660;color:#ffffff;padding:" + dcStr(v?.boxPad) + "px 28px;display:flex;align-items:flex-end;gap:24px"))}><div className="rz-w100" style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;gap:8px")}><span style={dcStyle("font-size:17px;font-weight:600;color:#BFD0EE")}>{"Give change"}</span><span className="num" style={dcStyle(("font-family:Outfit,sans-serif;font-size:" + dcStr(v?.bigSize) + "px;font-weight:700;letter-spacing:-.03em;line-height:1"))}><span className="rs">{"Rs"}</span>{dcStr(v?.changeN)}</span></div><div className="num rz-tal" style={dcStyle("display:flex;flex-direction:column;gap:4px;font-size:15px;color:#BFD0EE;text-align:right")}><span>{("Received Rs " + dcStr(v?.recvN))}</span><span>{("Bill Rs " + dcStr(v?.totalN))}</span><span style={dcStyle("font-size:13px;color:#A9BCE0")}>{dcStr(v?.mix)}</span></div></div></>) : null}{Boolean(v?.paidFull) ? (<><div style={dcStyle(("border-radius:22px;background:#ffffff;border:1px solid #E9E1D5;padding:" + dcStr(v?.boxPad) + "px 28px;display:flex;flex-direction:column;gap:12px"))}><div className="rz-wrap" style={dcStyle("display:flex;align-items:flex-end;gap:20px")}><div className="rz-w100" style={dcStyle("flex:1;display:flex;flex-direction:column;gap:8px")}><span style={dcStyle("font-size:17px;font-weight:600;color:#454F70")}>{dcStr(v?.paidTitle)}</span><span className="num" style={dcStyle(("font-family:Outfit,sans-serif;font-size:" + dcStr(v?.bigSize) + "px;font-weight:700;letter-spacing:-.03em;line-height:1"))}><span className="rs">{"Rs"}</span>{dcStr(v?.totalN)}</span></div><span style={dcStyle("font-size:13px;color:#5B6585;text-align:right;max-width:260px")}>{dcStr(v?.paidNote)}</span></div><div style={dcStyle("display:flex;flex-wrap:wrap;gap:8px")}>{(v?.parts || []).map((pt: any, $index: number) => (<React.Fragment key={$index}><span className="num" style={dcStyle("height:32px;padding:0 12px 0 6px;border-radius:999px;background:#F6F0E7;font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:8px")}><span style={dcStyle("width:24px;height:24px;border-radius:999px;background:#ffffff;display:flex;align-items:center;justify-content:center")}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#162660" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(pt?.d) == null || (pt?.d) === false ? undefined : (pt?.d) === true ? '' : String(pt?.d)}></path></svg></span>{(dcStr(pt?.label) + " · Rs " + dcStr(pt?.n))}</span></React.Fragment>))}</div></div></>) : null}<section aria-labelledby="rcpt-l" style={dcStyle("background:#ffffff;border:1px solid #E9E1D5;border-radius:20px;padding:18px 20px;display:flex;flex-direction:column;gap:14px")}><span id="rcpt-l" style={dcStyle("font-size:13px;font-weight:600;color:#454F70")}>{"Receipt"}</span><div style={dcStyle("display:flex;gap:10px;flex-wrap:wrap;align-items:center")}><button className="bs" onClick={(typeof (v?.print) === 'function' ? (v?.print) : undefined) as any} disabled={Boolean(v?.printing)} style={dcStyle("height:48px;padding:0 16px;border:1px solid #D9CFC0;border-radius:12px;background:#ffffff;font-size:15px;font-weight:600;display:flex;align-items:center;gap:8px")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.printer) == null || (v?.ic?.printer) === false ? undefined : (v?.ic?.printer) === true ? '' : String(v?.ic?.printer)}></path></svg>{(" " + dcStr(v?.printLabel) + " ")}</button><button className="bs" onClick={(typeof (v?.downloadBill) === 'function' ? (v?.downloadBill) : undefined) as any} style={dcStyle("height:48px;padding:0 16px;border:1px solid #D9CFC0;border-radius:12px;background:#ffffff;font-size:15px;font-weight:600;display:flex;align-items:center;gap:8px")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d={(v?.ic?.download) == null || (v?.ic?.download) === false ? undefined : (v?.ic?.download) === true ? '' : String(v?.ic?.download)}></path></svg>{"Download bill"}</button></div><span style={dcStyle("font-size:13px;color:#5B6585")}>{dcStr(v?.billMediaNote)}</span>{Boolean(v?.billMessageOn) ? (<><span role="status" style={dcStyle("font-size:13px;color:#162660")}>{dcStr(v?.billMessage)}</span></>) : null}</section><div className="rz-wrap" style={dcStyle("margin-top:auto;display:flex;align-items:center;gap:16px;border-radius:20px;border:1px dashed #C8BCAA;padding:16px 20px")}><span style={dcStyle("width:52px;height:52px;flex:none;border-radius:999px;background:#162660;color:#FFFFFF;display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden")}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.scan) == null || (v?.ic?.scan) === false ? undefined : (v?.ic?.scan) === true ? '' : String(v?.ic?.scan)}></path></svg></span><span className="rz-basis" style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;gap:2px")}><span style={dcStyle("font-size:17px;font-weight:600")}>{"Scan the next item to start a new sale"}</span><span style={dcStyle("font-size:13px;color:#5B6585")}>{("Open Bill " + dcStr(v?.nextBill) + " and scan the next item.")}</span></span><button className="bt" onClick={(typeof (v?.scanNext) === 'function' ? (v?.scanNext) : undefined) as any} style={dcStyle("height:44px;padding:0 8px;border:0;background:transparent;color:#2E46A0;font-size:15px;font-weight:600;white-space:nowrap")}>{"Focus scanner"}</button><button className="rz-auto bs" onClick={(typeof (v?.newSale) === 'function' ? (v?.newSale) : undefined) as any} style={dcStyle("height:56px;padding:0 22px;border:1px solid #162660;border-radius:14px;background:#ffffff;color:#162660;font-size:16px;font-weight:700;white-space:nowrap")}>{"New sale"}</button></div></main><aside className="rzc-col rz-hide" aria-label="Receipt preview" style={dcStyle(("width:" + dcStr(v?.asideW) + "px;flex:none;background:#ECE4D8;border-left:1px solid #E9E1D5;display:flex;flex-direction:column"))}><div style={dcStyle("height:56px;flex:none;display:flex;align-items:center;gap:8px;padding:0 20px;font-size:13px;font-weight:600;color:#454F70")}>{"Receipt preview"}<span style={dcStyle(("margin-left:auto;height:26px;padding:0 9px;border-radius:999px;background:" + dcStr(v?.fbrChip?.bg) + ";color:" + dcStr(v?.fbrChip?.fg) + ";font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:5px"))}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.shield) == null || (v?.ic?.shield) === false ? undefined : (v?.ic?.shield) === true ? '' : String(v?.ic?.shield)}></path></svg>{dcStr(v?.fbrChip?.text)}</span></div><div className="rzc-free" style={dcStyle("flex:1;min-height:0;overflow:auto;display:flex;justify-content:center;padding:8px 0 28px")}><div style={dcStyle(("transform:scale(" + dcStr(v?.rScale) + ");transform-origin:top center"))}><Receipt80 sale={v?.sale} /></div></div></aside></div>
      </>
    );
  }
}
