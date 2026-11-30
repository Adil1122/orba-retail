// @ts-nocheck
'use client';

import React from 'react';
import { dcStyle, dcStr } from '@/lib/dcRuntime';
import {
  ICONS,
  METHODS,
  NOTES,
  SET,
  digits,
  initials,
  methodById,
  n,
  openBoard,
  phoneFmt,
  qrPath,
  rz,
  toInt,
} from '@/lib/common';

const DEFAULT_PROPS: Record<string, any> = {
  planned: 'show',
  w: 1280,
  h: 800,
  total: 0,
  itemCount: 0,
  billNo: 1001,
  offline: false,
  ownerTill: false,
};

const METHOD_CODE: Record<string, string> = {
  cash: 'cash',
  jazz: 'jazzcash',
  easy: 'easypaisa',
  card: 'card',
  bank: 'bank_transfer',
  raast: 'raast',
  khata: 'khata',
};

const STEPS: Record<string, string[]> = {
  jazz: [
    'Confirm the customer sent the exact amount to the shop JazzCash account.',
    'Check the SMS or JazzCash app notification before completing.',
    'Type the transaction ID from the confirmation SMS (optional).',
  ],
  easy: [
    'Confirm the customer sent the exact amount to the shop Easypaisa account.',
    'Check the SMS or Easypaisa app notification before completing.',
    'Type the transaction ID from the confirmation SMS (optional).',
  ],
  card: [
    'Enter the exact amount on the card machine.',
    'Customer taps or inserts the card and completes verification.',
    'Type the approval code printed on the merchant slip (optional).',
  ],
  bank: [
    'Verify the bank transfer in your shop bank app.',
    'Type the transfer reference or sender name for reconciliation (optional).',
  ],
  raast: [
    'Customer scans or transfers using the shop Raast ID.',
    'Confirm the payment arrived in your bank app, then mark it received.',
  ],
};

const REF: Record<string, { label: string; ph: string; mode: string; hint: string }> = {
  jazz: { label: 'Transaction ID (optional)', ph: 'e.g. 012345678901', mode: 'numeric', hint: 'Saved on the sale and receipt for easy reconciliation.' },
  easy: { label: 'Transaction ID (optional)', ph: 'e.g. 012345678901', mode: 'numeric', hint: 'Saved on the sale and receipt for easy reconciliation.' },
  card: { label: 'Approval code (optional)', ph: 'e.g. 482910', mode: 'text', hint: 'Saved with the sale for card settlement matching.' },
  bank: { label: 'Reference or sender name (optional)', ph: 'e.g. Bilal A. or ref 88213', mode: 'text', hint: 'Saved with the sale so bank transfers can be matched later.' },
  raast: { label: 'Raast reference (optional)', ph: 'e.g. RAAST-90214', mode: 'text', hint: 'Saved with the sale record.' },
};

const BTN: Record<string, string> = {
  cash: 'Complete sale',
  jazz: 'Confirm JazzCash',
  easy: 'Confirm Easypaisa',
  raast: 'Mark as received',
  card: 'Confirm card',
  bank: 'Confirm transfer',
  khata: 'Add to Khata',
  split: 'Complete sale',
};

function isDigital(m: string) {
  return m === 'jazz' || m === 'easy' || m === 'card' || m === 'bank' || m === 'raast';
}

function roundUps(t: number) {
  const out: number[] = [];
  [500, 1000, 5000].forEach((s) => {
    const r = Math.ceil(t / s) * s;
    if (r > t && out.indexOf(r) < 0) out.push(r);
  });
  return out.slice(0, 2);
}

class TenderBase extends React.Component<any, any> {
  static defaultProps = DEFAULT_PROPS;
  _busy = false;
  _mounted = false;

  constructor(props: any) {
    super(props);
    this.state = {
      method: 'cash',
      cashMode: 'keypad',
      recv: '',
      notes: [0, 0, 0, 0, 0, 0, 0],
      noteLog: [],
      ref: '',
      parts: [],
      partMethod: 'cash',
      partAmt: '',
      partRef: '',
      saving: false,
      saved: false,
      error: '',
    };
  }

  componentDidMount() {
    this._mounted = true;
  }

  componentWillUnmount() {
    this._mounted = false;
  }

  renderVals() {
    const self = this;
    const s = this.state;
    const p = this.props || {};
    const W = p.w || 1280;
    const H = p.h || 800;
    const tight = H < 700;
    const C = tight
      ? { head: 64, pad: 14, left: 340, gap: 10, duePad: 12, dueSize: 34, tileH: 52, panelPad: 12, padW: 300, recvH: 48, keyH: 42, noteH: 46, qr: 168, qrBox: 220, quickH: 40, subDisp: 'none', secGap: 8 }
      : { head: 72, pad: 20, left: W < 1200 ? 360 : 420, gap: 16, duePad: 18, dueSize: 52, tileH: 64, panelPad: 20, padW: W < 1200 ? 300 : 340, recvH: 64, keyH: 60, noteH: 60, qr: 210, qrBox: 260, quickH: 48, subDisp: 'block', secGap: 14 };

    const total = Number(p.total || 0);
    const locked = s.saving || s.saved;
    const c = p.customer || null;
    const cust = c
      ? { name: c.name || c.fullName || 'Customer', ini: initials(c.name || c.fullName || 'Customer'), phone: phoneFmt(c.phone || ''), khata: Number(c.khata ?? c.khataBalance ?? 0) }
      : { name: '', ini: '', phone: '', khata: 0 };
    const paidParts = s.parts.reduce((a: number, x: any) => a + x.amt, 0);
    const left = Math.max(0, total - paidParts);
    const isSplit = s.method === 'split';
    const circle = (on: boolean) => ({ ring: on ? '#D0E6FD' : '#F6F0E7', ink: '#162660', border: on ? '2px solid #2E46A0' : '1px solid #D9CFC0', bg: on ? '#EEF5FE' : '#ffffff' });

    const methods = METHODS.filter((m: any) => m.id === 'cash' || m.id === 'split' || SET.pay?.[m.id] !== false).map((m: any) => {
      const on = s.method === m.id;
      const cc = circle(on);
      return {
        label: m.label,
        planned: false,
        live: true,
        sub: m.id === 'khata' && c ? 'Owes Rs ' + n(cust.khata) : m.sub,
        d: m.d,
        checked: on ? 'true' : 'false',
        ring: cc.ring,
        ink: cc.ink,
        border: cc.border,
        bg: cc.bg,
        pick: () => {
          if (locked) return;
          self.setState({ method: m.id, ref: '', error: '' });
        },
      };
    });

    const cur = methodById(s.method);
    const recv = s.cashMode === 'notes' ? NOTES.reduce((a: number, nt: any, i: number) => a + nt.v * s.notes[i], 0) : toInt(s.recv);
    const change = recv - total;
    let mix = '';
    if (change > 0) {
      let r = change;
      const denom: string[] = [];
      [5000, 1000, 500, 100, 50, 20, 10].forEach((v) => {
        const k = Math.floor(r / v);
        if (k) { denom.push(k + ' × ' + n(v)); r -= k * v; }
      });
      mix = denom.length ? 'Give back: ' + denom.join(' · ') + (r ? ' · Rs ' + r + ' in coins' : '') : '';
    }
    const chg = { give: recv > 0 && change > 0, short: recv > 0 && change < 0, exact: recv > 0 && change === 0, none: recv === 0, n: n(Math.abs(change)), mix };
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'del'].map((k) => ({
      label: k,
      isIcon: k === 'del',
      isText: k !== 'del',
      aria: k === 'del' ? 'Delete digit' : k,
      press: () => {
        if (locked) return;
        const v = self.state.recv;
        self.setState({ recv: k === 'del' ? v.slice(0, -1) : digits(v + k, 7).replace(/^0+/, ''), error: '' });
      },
    }));
    const quick = [{ v: total, label: 'Exact' }].concat(roundUps(total).map((v) => ({ v, label: 'Rs ' + n(v) }))).map((q) => ({
      label: q.label,
      pick: () => { if (!locked) self.setState({ recv: String(q.v), cashMode: 'keypad', error: '' }); },
    }));
    const noteTiles = NOTES.map((nt: any, i: number) => ({
      label: nt.label,
      tone: nt.tone,
      count: s.notes[i],
      has: s.notes[i] > 0,
      add: () => {
        if (locked) return;
        const a = self.state.notes.slice();
        a[i]++;
        self.setState({ notes: a, noteLog: self.state.noteLog.concat([i]), error: '' });
      },
    }));
    const seg = (on: boolean) => ({ bg: on ? '#ffffff' : 'transparent', fg: on ? '#162660' : '#454F70', sh: on ? '0 1px 2px rgba(22,30,60,.08)' : 'none' });

    const isWallet = isDigital(s.method) && s.method !== 'raast';
    const isRaast = s.method === 'raast';
    const rf = REF[s.method] || REF.bank;
    const steps = (STEPS[s.method] || []).map((t, i) => ({ n: i + 1, text: t }));
    const kh = { nowN: n(cust.khata), afterN: n(cust.khata + total), afterBg: cust.khata + total > 25000 ? '#FFF3C4' : '#F8F2E9', afterFg: cust.khata + total > 25000 ? '#6B4E00' : '#162660' };

    const pa = toInt(s.partAmt);
    const partsView = s.parts.map((x: any, i: number) => {
      const m = methodById(x.m);
      return {
        label: m.label + (x.ref ? ' · ' + x.ref : ''),
        d: m.d,
        n: n(x.amt),
        remove: () => { if (!locked) self.setState({ parts: self.state.parts.filter((_: any, j: number) => j !== i), error: '' }); },
      };
    });
    const partMethods = METHODS.filter((m: any) => m.id !== 'split' && SET.pay?.[m.id] !== false).map((m: any) => {
      const on = s.partMethod === m.id;
      const cc = circle(on);
      return {
        label: m.label,
        d: m.d,
        checked: on ? 'true' : 'false',
        ring: cc.ring,
        ink: '#162660',
        border: cc.border,
        bg: cc.bg,
        pick: () => { if (!locked) self.setState({ partMethod: m.id, partRef: '', error: '' }); },
      };
    });
    const khataBlocked = s.partMethod === 'khata' && !c;
    const partDigital = isDigital(s.partMethod);
    const cantAddPart = !pa || pa > left || khataBlocked || locked || (s.parts.length === 0 && pa === left);

    let why = '';
    if (total <= 0) why = 'Bill total must be greater than Rs 0';
    else if (s.method === 'cash') why = recv === 0 ? 'Enter cash received to complete' : (change < 0 ? 'Short by Rs ' + n(-change) : '');
    else if (s.method === 'khata') why = c ? '' : 'Add a customer to use Khata';
    else if (isSplit) why = left > 0 ? 'Rs ' + n(left) + ' still to pay' : (s.parts.length < 2 ? 'Add at least two parts' : '');
    if (s.saving) why = 'Saving sale and updating stock…';
    if (s.saved) why = 'Sale saved';

    const cantComplete = !!why || s.saving || s.saved;
    const btnPre = s.saving ? 'Saving sale…' : (s.saved ? 'Sale saved' : (BTN[s.method] || 'Complete sale'));
    const payN = n(total);

    function payload() {
      if (isSplit) {
        const payments = s.parts.map((x: any) => ({
          methodCode: METHOD_CODE[x.m] || 'cash',
          method: methodById(x.m).label,
          amount: x.amt,
          tenderedAmount: x.m === 'khata' ? 0 : x.amt,
          referenceNo: x.ref ? String(x.ref).trim() : null,
        }));
        const received = payments.reduce((sum: number, x: any) => sum + (x.methodCode === 'khata' ? 0 : x.amount), 0);
        return { method: 'Split', payments, received, change: 0 };
      }
      if (s.method === 'cash') {
        return {
          method: 'Cash',
          payments: [{ methodCode: 'cash', method: 'Cash', amount: total, tenderedAmount: recv, referenceNo: null }],
          received: recv,
          change: Math.max(0, change),
        };
      }
      if (s.method === 'khata') {
        return {
          method: 'Khata',
          payments: [{ methodCode: 'khata', method: 'Khata', amount: total, tenderedAmount: 0, referenceNo: null }],
          received: 0,
          change: 0,
        };
      }
      return {
        method: cur.label,
        payments: [{ methodCode: METHOD_CODE[s.method] || 'bank_transfer', method: cur.label, amount: total, tenderedAmount: total, referenceNo: s.ref ? s.ref.trim() : null }],
        received: total,
        change: 0,
      };
    }

    return {
      ic: ICONS, W, H, C,
      billNo: p.billNo || 1001,
      itemsText: (p.itemCount || 0) + ((p.itemCount || 0) === 1 ? ' item' : ' items'),
      offline: !!p.offline,
      hasCust: !!c, noCust: !c, cust, locked,
      dueLabel: isSplit ? 'Left to pay' : 'Amount due',
      dueN: n(isSplit ? left : total),
      dueFg: isSplit && left === 0 ? '#14532D' : '#162660',
      dueSub: isSplit
        ? 'Rs ' + n(paidParts) + ' of Rs ' + n(total) + ' paid · ' + s.parts.length + (s.parts.length === 1 ? ' part' : ' parts')
        : 'Bill ' + (p.billNo || 1001) + ' · ' + (p.itemCount || 0) + ((p.itemCount || 0) === 1 ? ' item' : ' items'),
      dueAllN: n(total),
      methods,
      footNote: 'Completing this sale deducts stock atomically and saves the receipt to the database.',
      cur,
      panelAria: cur.label + ' payment',
      is: { cash: s.method === 'cash', wallet: isWallet, raast: isRaast, khata: s.method === 'khata', split: isSplit },
      byKeypad: s.cashMode === 'keypad', byNotes: s.cashMode === 'notes',
      kpStr: s.cashMode === 'keypad' ? 'true' : 'false', ntStr: s.cashMode === 'notes' ? 'true' : 'false',
      kpTab: seg(s.cashMode === 'keypad'), ntTab: seg(s.cashMode === 'notes'),
      useKeypad: () => self.setState({ cashMode: 'keypad', recv: recv ? String(recv) : '' }),
      useNotes: () => self.setState({ cashMode: 'notes' }),
      recvRaw: s.recv,
      onRecvInput: (e: any) => { if (!locked) self.setState({ recv: digits(e.target.value, 7).replace(/^0+/, ''), error: '' }); },
      recvN: n(recv), recvFg: recv ? '#162660' : '#8A8276', hasRecv: recv > 0,
      clearRecv: () => self.setState({ recv: '', notes: [0, 0, 0, 0, 0, 0, 0], noteLog: [], error: '' }),
      quick, keys, noteTiles, noNotes: s.noteLog.length === 0,
      undoNote: () => {
        const log = self.state.noteLog.slice();
        const i = log.pop();
        if (i === undefined) return;
        const a = self.state.notes.slice();
        a[i] = Math.max(0, a[i] - 1);
        self.setState({ notes: a, noteLog: log });
      },
      chg,
      steps, refLabel: rf.label, refPh: rf.ph, refMode: rf.mode, refHint: rf.hint, ref: s.ref,
      onRef: (e: any) => self.setState({ ref: String(e.target.value || '').slice(0, 60), error: '' }),
      checkedStr: 'true', ackLabel: '', ack: () => {},
      partDigital, partRef: s.partRef, partCheckedStr: 'true',
      onPartRef: (e: any) => self.setState({ partRef: String(e.target.value || '').slice(0, 60), error: '' }),
      ackPart: () => {},
      hasError: !!s.error, error: s.error,
      qr: qrPath((total % 97) + 11, C.qr),
      showDisplay: () => {}, dispOff: true,
      kh,
      needCustomer: () => { if (p.onNeedCustomer) p.onNeedCustomer(); },
      parts: partsView, noParts: s.parts.length === 0, partMethods, partAmt: s.partAmt,
      splitOpen: left > 0, splitDone: isSplit && left === 0 && s.parts.length > 0,
      onPartAmt: (e: any) => self.setState({ partAmt: digits(e.target.value, 7), error: '' }),
      allLeft: () => self.setState({ partAmt: String(left), error: '' }),
      cantAddPart,
      addPartLabel: pa ? 'Add Rs ' + n(pa) + ' · ' + methodById(s.partMethod).label : 'Add payment',
      partHint: khataBlocked ? 'Add a customer on the bill first to use Khata.' : !pa ? 'Enter an amount for this part.' : pa > left ? 'That’s more than the Rs ' + n(left) + ' left.' : s.parts.length === 0 && pa === left ? 'Split needs at least two parts. Enter less than the total, or use a single payment method.' : 'Tap Add payment to include this part.',
      partHintFg: khataBlocked || pa > left ? '#B42318' : '#5B6585',
      addPart: () => {
        if (cantAddPart) return;
        const np = self.state.parts.concat([{ m: self.state.partMethod, amt: pa, ref: partDigital ? self.state.partRef.trim() : '' }]);
        const nl = total - np.reduce((a: number, x: any) => a + x.amt, 0);
        self.setState({ parts: np, partAmt: nl > 0 ? String(nl) : '', partMethod: 'cash', partRef: '', error: '' });
      },
      saving: s.saving, saved: s.saved, busyStr: s.saving ? 'true' : 'false',
      btnBg: s.saved ? '#14532D' : '#162660',
      cantComplete, btnDisabled: cantComplete, ariaDis: cantComplete ? 'true' : 'false',
      why, btnPre, btnHasAmt: !s.saving && !s.saved, payN,
      complete: async () => {
        if (cantComplete || self.state.saving || self.state.saved || self._busy) return;
        self._busy = true;
        self.setState({ saving: true, error: '' });
        const pay = payload();
        try {
          if (p.onPaid) {
            const res = await p.onPaid(pay);
            if (!self._mounted) return;
            if (res === false || (res && typeof res === 'object' && res.ok === false)) {
              self.setState({
                saving: false,
                saved: false,
                error: (res && typeof res === 'object' && res.error) ? res.error : 'Could not complete sale. Review stock or payment details and retry.',
              });
            } else {
              self.setState({ saving: false, saved: true, error: '' });
            }
          } else {
            self.setState({ saving: false, saved: true, error: '' });
          }
        } catch (err: any) {
          if (self._mounted) {
            self.setState({ saving: false, saved: false, error: err?.message || 'Could not complete sale. Please try again.' });
          }
        } finally {
          self._busy = false;
        }
      },
      back: () => {
        if (self.state.saving || self.state.saved) return;
        if (p.onBack) p.onBack();
        else openBoard('Main');
      },
    };
  }
}

rz(TenderBase, 1280, 800);

export default class Tender extends TenderBase {
  static defaultProps = DEFAULT_PROPS;

  constructor(props: any) {
    super(props);
    if (!this.state) this.state = {};
  }

  render() {
    const v: any = this.renderVals ? this.renderVals() : {};
    return (
      <>
        <div data-nar={(v?.nar) == null || (v?.nar) === false ? undefined : (v?.nar) === true ? '' : String(v?.nar)} data-mid={(v?.mid) == null || (v?.mid) === false ? undefined : (v?.mid) === true ? '' : String(v?.mid)} data-cmp={(v?.cmp) == null || (v?.cmp) === false ? undefined : (v?.cmp) === true ? '' : String(v?.cmp)} style={dcStyle(("width:" + dcStr(v?.W) + "px;height:" + dcStr(v?.H) + "px;position:relative;overflow:hidden;display:flex;flex-direction:column;background:#F1E4D1;color:#162660;font-family:Outfit,'Segoe UI',Roboto,system-ui,sans-serif;font-size:15px"))}><header className="rz-head" style={dcStyle(("height:" + dcStr(v?.C?.head) + "px;flex:none;display:flex;align-items:center;gap:14px;padding:0 24px;border-bottom:1px solid #E9E1D5;background:#ffffff"))}><button className="bt" onClick={(typeof (v?.back) === 'function' ? (v?.back) : undefined) as any} disabled={Boolean(v?.locked)} style={dcStyle("height:44px;display:flex;align-items:center;gap:6px;padding:0 8px 0 4px;border:0;background:transparent;color:#2E46A0;font-size:15px;font-weight:600")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.left) == null || (v?.ic?.left) === false ? undefined : (v?.ic?.left) === true ? '' : String(v?.ic?.left)}></path></svg>{"Back to bill"}</button><h1 className="rz-h1" style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:26px;font-weight:700")}>{"Take payment"}</h1><span className="num" style={dcStyle("height:28px;padding:0 10px;border-radius:999px;background:#F6F0E7;color:#454F70;font-size:13px;font-weight:600;display:inline-flex;align-items:center")}>{("Bill " + dcStr(v?.billNo) + " · " + dcStr(v?.itemsText))}</span><span style={dcStyle("margin-left:auto;display:flex;align-items:center;gap:10px")}>{Boolean(v?.offline) ? (<><span style={dcStyle("height:32px;padding:0 10px;border-radius:999px;background:#FFF3C4;color:#6B4E00;font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:6px")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.wifiOff) == null || (v?.ic?.wifiOff) === false ? undefined : (v?.ic?.wifiOff) === true ? '' : String(v?.ic?.wifiOff)}></path></svg>{"Offline · saves on this device"}</span></>) : null}{Boolean(v?.hasCust) ? (<><span style={dcStyle("display:flex;align-items:center;gap:8px")}><span style={dcStyle("width:36px;height:36px;border-radius:999px;background:#162660;color:#ffffff;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700")}>{dcStr(v?.cust?.ini)}</span><span style={dcStyle("display:flex;flex-direction:column")}><span style={dcStyle("font-size:15px;font-weight:600")}>{dcStr(v?.cust?.name)}</span><span className="num" style={dcStyle("font-size:13px;color:#5B6585")}>{dcStr(v?.cust?.phone)}</span></span></span></>) : null}{Boolean(v?.noCust) ? (<><span style={dcStyle("font-size:13px;color:#5B6585")}>{"Walk-in customer"}</span></>) : null}</span></header><div className="rzc-stack rz-pad" style={dcStyle(("flex:1;min-height:0;display:flex;gap:20px;padding:" + dcStr(v?.C?.pad) + "px 24px"))}><aside className="rzc-col" style={dcStyle(("width:" + dcStr(v?.C?.left) + "px;flex:none;display:flex;flex-direction:column;gap:" + dcStr(v?.C?.gap) + "px"))}><div style={dcStyle(("background:#ffffff;border:1px solid #E9E1D5;border-radius:20px;padding:" + dcStr(v?.C?.duePad) + "px 20px;display:flex;flex-direction:column;gap:6px"))}><span style={dcStyle("font-size:13px;font-weight:600;color:#454F70")}>{dcStr(v?.dueLabel)}</span><span className="num" style={dcStyle(("font-family:Outfit,sans-serif;font-size:" + dcStr(v?.C?.dueSize) + "px;font-weight:700;letter-spacing:-.03em;line-height:1.05;color:" + dcStr(v?.dueFg)))}><span className="rs">{"Rs"}</span>{dcStr(v?.dueN)}</span><span className="num" style={dcStyle("font-size:13px;color:#5B6585")}>{dcStr(v?.dueSub)}</span></div><div style={dcStyle("display:flex;flex-direction:column;gap:8px;min-height:0")}><span id="pay-with" style={dcStyle("font-size:13px;font-weight:600;color:#454F70")}>{"Pay with"}</span><div role="radiogroup" aria-labelledby="pay-with" style={dcStyle("display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px")}>{(v?.methods || []).map((m: any, $index: number) => (<React.Fragment key={$index}><button className="opt" role="radio" aria-checked={(m?.checked) == null || (m?.checked) === false ? undefined : (m?.checked) === true ? '' : String(m?.checked)} onClick={(typeof (m?.pick) === 'function' ? (m?.pick) : undefined) as any} disabled={Boolean(v?.locked)} style={dcStyle(("position:relative;height:" + dcStr(v?.C?.tileH) + "px;display:flex;align-items:center;gap:10px;padding:0 12px;border:" + dcStr(m?.border) + ";border-radius:14px;background:" + dcStr(m?.bg) + ";text-align:left"))}><span style={dcStyle(("width:40px;height:40px;flex:none;border-radius:999px;background:" + dcStr(m?.ring) + ";color:" + dcStr(m?.ink) + ";display:flex;align-items:center;justify-content:center"))}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(m?.d) == null || (m?.d) === false ? undefined : (m?.d) === true ? '' : String(m?.d)}></path></svg></span><span style={dcStyle("min-width:0;display:flex;flex-direction:column;gap:1px")}><span style={dcStyle("font-size:15px;font-weight:600;white-space:nowrap")}>{dcStr(m?.label)}</span>{Boolean(m?.live) ? (<><span style={dcStyle(("display:" + dcStr(v?.C?.subDisp) + ";font-size:13px;color:#5B6585;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"))}>{dcStr(m?.sub)}</span></>) : null}{Boolean(m?.planned) ? (<><span style={dcStyle("align-self:flex-start;height:20px;margin-top:2px;padding:0 7px;border-radius:999px;background:#F6F0E7;color:#454F70;font-size:12px;font-weight:600;display:inline-flex;align-items:center")}>{"Planned"}</span></>) : null}</span></button></React.Fragment>))}</div></div><p style={dcStyle("margin:auto 2px 0;font-size:13px;line-height:1.5;color:#5B6585")}>{dcStr(v?.footNote)}</p></aside><section className="rzc-free" aria-label={(v?.panelAria) == null || (v?.panelAria) === false ? undefined : (v?.panelAria) === true ? '' : String(v?.panelAria)} style={dcStyle("flex:1;min-width:0;background:#ffffff;border:1px solid #E9E1D5;border-radius:20px;display:flex;flex-direction:column;overflow:hidden")}><div className="rzc-free rz-padx" style={dcStyle(("flex:1;min-height:0;overflow:auto;padding:" + dcStr(v?.C?.panelPad) + "px 24px 12px"))}>{Boolean(v?.is?.cash) ? (<><div style={dcStyle(("display:flex;flex-direction:column;gap:" + dcStr(v?.C?.secGap) + "px"))}><div className="rz-wrap" style={dcStyle("display:flex;align-items:center;gap:12px")}><h2 style={dcStyle("margin:0;flex:1;font-family:Outfit,sans-serif;font-size:20px;font-weight:700")}>{"Cash received"}</h2><div role="group" aria-label="How to enter cash" style={dcStyle("display:flex;gap:2px;padding:3px;border-radius:12px;background:#ECE4D8")}><button aria-pressed={(v?.kpStr) == null || (v?.kpStr) === false ? undefined : (v?.kpStr) === true ? '' : String(v?.kpStr)} onClick={(typeof (v?.useKeypad) === 'function' ? (v?.useKeypad) : undefined) as any} style={dcStyle(("height:40px;padding:0 14px;border:0;border-radius:9px;background:" + dcStr(v?.kpTab?.bg) + ";color:" + dcStr(v?.kpTab?.fg) + ";font-size:15px;font-weight:600;box-shadow:" + dcStr(v?.kpTab?.sh)))}>{"Keypad"}</button><button aria-pressed={(v?.ntStr) == null || (v?.ntStr) === false ? undefined : (v?.ntStr) === true ? '' : String(v?.ntStr)} onClick={(typeof (v?.useNotes) === 'function' ? (v?.useNotes) : undefined) as any} style={dcStyle(("height:40px;padding:0 14px;border:0;border-radius:9px;background:" + dcStr(v?.ntTab?.bg) + ";color:" + dcStr(v?.ntTab?.fg) + ";font-size:15px;font-weight:600;box-shadow:" + dcStr(v?.ntTab?.sh)))}>{"Tap the notes"}</button></div></div><div className="rz-stack" style={dcStyle("display:flex;gap:20px;align-items:stretch")}><div className="rz-w100" style={dcStyle(("width:" + dcStr(v?.C?.padW) + "px;flex:none;display:flex;flex-direction:column;gap:" + dcStr(v?.C?.secGap) + "px"))}><div style={dcStyle(("height:" + dcStr(v?.C?.recvH) + "px;display:flex;align-items:center;gap:10px;border:2px solid #2E46A0;border-radius:16px;padding:0 18px;background:#F8F2E9"))}><span style={dcStyle("font-size:20px;font-weight:500;color:#5B6585")}>{"Rs"}</span><input id="master-cash-amount" aria-label="Cash received in PKR" className="num" type="text" inputMode="numeric" autoComplete="off" maxLength={7} placeholder="0" value={dcStr(v?.recvRaw)} onChange={(typeof (v?.onRecvInput) === 'function' ? (v?.onRecvInput) : undefined) as any} disabled={Boolean(v?.locked)} style={dcStyle(("flex:1;min-width:0;border:0;background:transparent;font-family:Outfit,sans-serif;font-size:34px;font-weight:700;color:" + dcStr(v?.recvFg)))} />{Boolean(v?.hasRecv) ? (<><button onClick={(typeof (v?.clearRecv) === 'function' ? (v?.clearRecv) : undefined) as any} aria-label="Clear cash received" style={dcStyle("width:40px;height:40px;border:0;border-radius:999px;background:#F6F0E7;display:flex;align-items:center;justify-content:center")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={(v?.ic?.x) == null || (v?.ic?.x) === false ? undefined : (v?.ic?.x) === true ? '' : String(v?.ic?.x)}></path></svg></button></>) : null}</div>{Boolean(v?.byKeypad) ? (<><div style={dcStyle("display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px")}>{(v?.quick || []).map((q: any, $index: number) => (<React.Fragment key={$index}><button className="bs" onClick={(typeof (q?.pick) === 'function' ? (q?.pick) : undefined) as any} style={dcStyle(("height:" + dcStr(v?.C?.quickH) + "px;border:1px solid #D9CFC0;border-radius:12px;background:#ffffff;font-size:15px;font-weight:600;white-space:nowrap"))}><span className="num">{dcStr(q?.label)}</span></button></React.Fragment>))}</div><div role="group" aria-label="Cash keypad" style={dcStyle("display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px")}>{(v?.keys || []).map((k: any, $index: number) => (<React.Fragment key={$index}><button className="key" onClick={(typeof (k?.press) === 'function' ? (k?.press) : undefined) as any} aria-label={(k?.aria) == null || (k?.aria) === false ? undefined : (k?.aria) === true ? '' : String(k?.aria)} style={dcStyle(("height:" + dcStr(v?.C?.keyH) + "px;border:1px solid #E9E1D5;border-radius:14px;background:#F8F2E9;display:flex;align-items:center;justify-content:center;font-family:Outfit,sans-serif;font-size:24px;font-weight:700"))}>{Boolean(k?.isIcon) ? (<><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.backspace) == null || (v?.ic?.backspace) === false ? undefined : (v?.ic?.backspace) === true ? '' : String(v?.ic?.backspace)}></path></svg></>) : null}{Boolean(k?.isText) ? (<><span className="num">{dcStr(k?.label)}</span></>) : null}</button></React.Fragment>))}</div></>) : null}{Boolean(v?.byNotes) ? (<><div role="group" aria-label="Notes handed over" style={dcStyle("display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px")}>{(v?.noteTiles || []).map((t: any, $index: number) => (<React.Fragment key={$index}><button className="opt" onClick={(typeof (t?.add) === 'function' ? (t?.add) : undefined) as any} aria-label={("Add a Rs " + dcStr(t?.label) + " note, " + dcStr(t?.count) + " so far")} style={dcStyle(("height:" + dcStr(v?.C?.noteH) + "px;display:flex;align-items:center;gap:8px;padding:0 10px;border:1px solid #D9CFC0;border-radius:14px;background:#ffffff;position:relative"))}><span aria-hidden="true" style={dcStyle(("width:34px;height:22px;flex:none;border-radius:4px;background:" + dcStr(t?.tone) + ";box-shadow:inset 0 0 0 2px rgba(255,255,255,.35)"))}></span><span className="num" style={dcStyle("font-size:17px;font-weight:700")}><span className="rs">{"Rs"}</span>{dcStr(t?.label)}</span>{Boolean(t?.has) ? (<><span className="num" style={dcStyle("margin-left:auto;min-width:30px;height:28px;padding:0 8px;border-radius:999px;background:#162660;color:#ffffff;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center")}>{("×" + dcStr(t?.count))}</span></>) : null}</button></React.Fragment>))}<button className="bt" onClick={(typeof (v?.undoNote) === 'function' ? (v?.undoNote) : undefined) as any} disabled={Boolean(v?.noNotes)} style={dcStyle(("height:" + dcStr(v?.C?.noteH) + "px;border:1px dashed #D9CFC0;border-radius:14px;background:transparent;color:#2E46A0;font-size:15px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:6px"))}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.back) == null || (v?.ic?.back) === false ? undefined : (v?.ic?.back) === true ? '' : String(v?.ic?.back)}></path></svg>{"Undo last note"}</button></div></>) : null}</div><div style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;gap:12px")}>{Boolean(v?.chg?.give) ? (<><div role="status" style={dcStyle("border-radius:18px;background:#162660;color:#ffffff;padding:20px;display:flex;flex-direction:column;gap:6px;animation:zfade .15s ease-out")}><span style={dcStyle("font-size:15px;font-weight:600;color:#BFD0EE")}>{"Change to give"}</span><span className="num" style={dcStyle("font-family:Outfit,sans-serif;font-size:52px;font-weight:700;letter-spacing:-.03em;line-height:1")}><span className="rs">{"Rs"}</span>{dcStr(v?.chg?.n)}</span><span className="num" style={dcStyle("font-size:13px;color:#A9BCE0")}>{dcStr(v?.chg?.mix)}</span></div></>) : null}{Boolean(v?.chg?.short) ? (<><div role="status" style={dcStyle("border-radius:18px;background:#FFF3C4;color:#6B4E00;padding:20px;display:flex;flex-direction:column;gap:6px")}><span style={dcStyle("display:flex;align-items:center;gap:8px;font-size:15px;font-weight:600")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.warn) == null || (v?.ic?.warn) === false ? undefined : (v?.ic?.warn) === true ? '' : String(v?.ic?.warn)}></path></svg>{"Short by"}</span><span className="num" style={dcStyle("font-family:Outfit,sans-serif;font-size:34px;font-weight:700;letter-spacing:-.02em;line-height:1")}><span className="rs">{"Rs"}</span>{dcStr(v?.chg?.n)}</span><span style={dcStyle("font-size:13px")}>{"Ask for more cash, or use Split to take the rest another way."}</span></div></>) : null}{Boolean(v?.chg?.exact) ? (<><div role="status" style={dcStyle("border-radius:18px;background:#E8F6EE;color:#14532D;padding:20px;display:flex;align-items:center;gap:10px;font-size:17px;font-weight:600")}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.checkCircle) == null || (v?.ic?.checkCircle) === false ? undefined : (v?.ic?.checkCircle) === true ? '' : String(v?.ic?.checkCircle)}></path></svg>{"Exact amount · no change"}</div></>) : null}{Boolean(v?.chg?.none) ? (<><div style={dcStyle("border-radius:18px;border:1px dashed #D9CFC0;padding:20px;display:flex;flex-direction:column;gap:6px;color:#454F70")}><span style={dcStyle("font-size:15px;font-weight:600;color:#162660")}>{"Enter what the customer handed over"}</span><span style={dcStyle("font-size:13px;line-height:1.5")}>{"Type it, tap a quick amount, or switch to Tap the notes and tap each note as you take it."}</span></div></>) : null}<div style={dcStyle("border-radius:14px;background:#F8F2E9;border:1px solid #F6F0E7;padding:12px 14px;display:flex;flex-direction:column;gap:6px;font-size:13px;color:#454F70")}><div style={dcStyle("display:flex;justify-content:space-between")}><span>{"Amount due"}</span><span className="num" style={dcStyle("font-weight:600;color:#162660")}>{("Rs " + dcStr(v?.dueAllN))}</span></div><div style={dcStyle("display:flex;justify-content:space-between")}><span>{"Cash received"}</span><span className="num" style={dcStyle("font-weight:600;color:#162660")}>{("Rs " + dcStr(v?.recvN))}</span></div></div></div></div></div></>) : null}{Boolean(v?.is?.wallet) ? (<><div style={dcStyle("display:flex;flex-direction:column;gap:16px;max-width:620px")}><div style={dcStyle("display:flex;align-items:center;gap:12px")}><span style={dcStyle("width:48px;height:48px;border-radius:999px;background:#162660;color:#FFFFFF;display:flex;align-items:center;justify-content:center")}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.cur?.d) == null || (v?.cur?.d) === false ? undefined : (v?.cur?.d) === true ? '' : String(v?.cur?.d)}></path></svg></span><h2 className="num" style={dcStyle("margin:0;flex:1;font-family:Outfit,sans-serif;font-size:20px;font-weight:700")}>{(dcStr(v?.cur?.label) + " · Rs " + dcStr(v?.payN))}</h2><span style={dcStyle("height:28px;padding:0 10px;border-radius:999px;background:#F6F0E7;color:#454F70;font-size:13px;font-weight:600;display:inline-flex;align-items:center")}>{"Manual check"}</span></div><ol style={dcStyle("margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:12px")}>{(v?.steps || []).map((st: any, $index: number) => (<React.Fragment key={$index}><li style={dcStyle("display:flex;gap:12px;align-items:flex-start")}><span className="num" style={dcStyle("width:28px;height:28px;flex:none;border-radius:999px;background:#F6F0E7;color:#162660;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center")}>{dcStr(st?.n)}</span><span style={dcStyle("padding-top:4px;font-size:15px;line-height:1.5")}>{dcStr(st?.text)}</span></li></React.Fragment>))}</ol><div style={dcStyle("display:flex;flex-direction:column;gap:6px")}><label htmlFor="pay-ref" style={dcStyle("font-size:13px;font-weight:600;color:#454F70")}>{dcStr(v?.refLabel)}</label><div className="field" style={dcStyle("height:56px;display:flex;align-items:center;gap:10px;border:1px solid #D9CFC0;border-radius:14px;padding:0 14px")}><input id="pay-ref" className="mono" inputMode={(v?.refMode) == null || (v?.refMode) === false ? undefined : (v?.refMode) === true ? '' : String(v?.refMode)} autoComplete="off" value={dcStr(v?.ref)} onChange={(typeof (v?.onRef) === 'function' ? (v?.onRef) : undefined) as any} placeholder={(v?.refPh) == null || (v?.refPh) === false ? undefined : (v?.refPh) === true ? '' : String(v?.refPh)} style={dcStyle("flex:1;min-width:0;border:0;outline:0;background:transparent;font-size:17px;letter-spacing:.04em")} /></div><span style={dcStyle("font-size:13px;color:#5B6585")}>{dcStr(v?.refHint)}</span></div></div></>) : null}{Boolean(v?.is?.raast) ? (<><div className="rz-stack" style={dcStyle("display:flex;gap:28px;align-items:flex-start")}><div style={dcStyle(("width:" + dcStr(v?.C?.qrBox) + "px;flex:none;border:1px solid #E9E1D5;border-radius:20px;padding:18px;display:flex;flex-direction:column;align-items:center;gap:10px;background:#ffffff"))}><span style={dcStyle("font-size:13px;font-weight:600;color:#454F70")}>{"Scan to pay"}</span><svg role="img" aria-label="Sample Raast QR code for this amount" width={(v?.C?.qr) == null || (v?.C?.qr) === false ? undefined : (v?.C?.qr) === true ? '' : String(v?.C?.qr)} height={(v?.C?.qr) == null || (v?.C?.qr) === false ? undefined : (v?.C?.qr) === true ? '' : String(v?.C?.qr)} viewBox={("0 0 " + dcStr(v?.C?.qr) + " " + dcStr(v?.C?.qr))}><rect width={(v?.C?.qr) == null || (v?.C?.qr) === false ? undefined : (v?.C?.qr) === true ? '' : String(v?.C?.qr)} height={(v?.C?.qr) == null || (v?.C?.qr) === false ? undefined : (v?.C?.qr) === true ? '' : String(v?.C?.qr)} fill="#ffffff"></rect><path d={(v?.qr) == null || (v?.qr) === false ? undefined : (v?.qr) === true ? '' : String(v?.qr)} fill="#162660"></path></svg><span className="num" style={dcStyle("font-family:Outfit,sans-serif;font-size:34px;font-weight:700;letter-spacing:-.02em;line-height:1")}><span className="rs">{"Rs"}</span>{dcStr(v?.payN)}</span><span className="mono" style={dcStyle("font-size:13px;color:#5B6585")}>{"Raast instant transfer"}</span></div><div style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;gap:14px")}><h2 style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:20px;font-weight:700")}>{"Raast QR"}</h2><span style={dcStyle("align-self:flex-start;height:28px;padding:0 10px;border-radius:999px;background:#EAF2FD;color:#24398A;font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:8px")}><span style={dcStyle("width:8px;height:8px;border-radius:999px;background:#24398A;animation:zfade 1s ease-in-out infinite alternate")}></span>{"Waiting for the customer"}</span><ol style={dcStyle("margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:12px")}>{(v?.steps || []).map((st: any, $index: number) => (<React.Fragment key={$index}><li style={dcStyle("display:flex;gap:12px;align-items:flex-start")}><span className="num" style={dcStyle("width:28px;height:28px;flex:none;border-radius:999px;background:#F6F0E7;color:#162660;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center")}>{dcStr(st?.n)}</span><span style={dcStyle("padding-top:4px;font-size:15px;line-height:1.5")}>{dcStr(st?.text)}</span></li></React.Fragment>))}</ol><button className="bs" disabled={Boolean(v?.dispOff)} aria-label="Show on customer display, planned" style={dcStyle("align-self:flex-start;height:48px;padding:0 16px;border:1px solid #D9CFC0;border-radius:12px;background:#ffffff;font-size:15px;font-weight:600;display:flex;align-items:center;gap:8px")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.qr) == null || (v?.ic?.qr) === false ? undefined : (v?.ic?.qr) === true ? '' : String(v?.ic?.qr)}></path></svg>{"Show on customer display"}<span style={dcStyle("height:22px;padding:0 8px;border-radius:999px;background:#F6F0E7;color:#454F70;font-size:12px;font-weight:600;display:inline-flex;align-items:center")}>{"Planned"}</span></button></div></div></>) : null}{Boolean(v?.is?.khata) ? (<><div style={dcStyle("display:flex;flex-direction:column;gap:16px;max-width:620px")}><h2 className="num" style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:20px;font-weight:700")}>{"Khata · pay later"}</h2>{Boolean(v?.noCust) ? (<><div style={dcStyle("border:1px dashed #D9CFC0;border-radius:18px;padding:28px;display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center")}><span style={dcStyle("width:72px;height:72px;border-radius:999px;background:#ECE4D8;color:#5B6585;display:flex;align-items:center;justify-content:center")}><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.khata) == null || (v?.ic?.khata) === false ? undefined : (v?.ic?.khata) === true ? '' : String(v?.ic?.khata)}></path></svg></span><span style={dcStyle("font-size:17px;font-weight:600")}>{"Khata needs a customer"}</span><span style={dcStyle("max-width:360px;font-size:15px;line-height:1.5;color:#454F70")}>{"The amount goes on their account, so add who is buying first."}</span><button className="bs" onClick={(typeof (v?.needCustomer) === 'function' ? (v?.needCustomer) : undefined) as any} style={dcStyle("margin-top:4px;height:48px;padding:0 18px;border:1px solid #D9CFC0;border-radius:12px;background:#ffffff;font-size:15px;font-weight:600;display:flex;align-items:center;gap:8px")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.userPlus) == null || (v?.ic?.userPlus) === false ? undefined : (v?.ic?.userPlus) === true ? '' : String(v?.ic?.userPlus)}></path></svg>{"Add customer"}</button></div></>) : null}{Boolean(v?.hasCust) ? (<><div style={dcStyle("border:1px solid #E9E1D5;border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:14px")}><div style={dcStyle("display:flex;align-items:center;gap:12px")}><span style={dcStyle("width:48px;height:48px;border-radius:999px;background:#162660;color:#ffffff;display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:700")}>{dcStr(v?.cust?.ini)}</span><span style={dcStyle("display:flex;flex-direction:column")}><span style={dcStyle("font-size:17px;font-weight:600")}>{dcStr(v?.cust?.name)}</span><span className="num" style={dcStyle("font-size:13px;color:#5B6585")}>{dcStr(v?.cust?.phone)}</span></span></div><div className="rz-g3s" style={dcStyle("display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px")}><div style={dcStyle("border-radius:14px;background:#F8F2E9;padding:12px 14px;display:flex;flex-direction:column;gap:4px")}><span style={dcStyle("font-size:13px;color:#5B6585")}>{"Owes now"}</span><span className="num" style={dcStyle("font-size:20px;font-weight:700")}><span className="rs">{"Rs"}</span>{dcStr(v?.kh?.nowN)}</span></div><div style={dcStyle("border-radius:14px;background:#F8F2E9;padding:12px 14px;display:flex;flex-direction:column;gap:4px")}><span style={dcStyle("font-size:13px;color:#5B6585")}>{"This sale"}</span><span className="num" style={dcStyle("font-size:20px;font-weight:700")}><span className="rs">{"Rs"}</span>{dcStr(v?.payN)}</span></div><div style={dcStyle(("border-radius:14px;background:" + dcStr(v?.kh?.afterBg) + ";padding:12px 14px;display:flex;flex-direction:column;gap:4px"))}><span style={dcStyle(("font-size:13px;color:" + dcStr(v?.kh?.afterFg)))}>{"Will owe"}</span><span className="num" style={dcStyle(("font-size:20px;font-weight:700;color:" + dcStr(v?.kh?.afterFg)))}><span className="rs">{"Rs"}</span>{dcStr(v?.kh?.afterN)}</span></div></div><span style={dcStyle("font-size:13px;color:#5B6585")}>{"Credit limit Rs 25,000 · a reminder goes on WhatsApp only if they agreed to messages."}</span></div></>) : null}</div></>) : null}{Boolean(v?.is?.split) ? (<><div style={dcStyle("display:flex;flex-direction:column;gap:16px")}><h2 style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:20px;font-weight:700")}>{"Split payment"}</h2><div style={dcStyle("display:flex;flex-direction:column;gap:8px")}><span style={dcStyle("font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#5B6585")}>{"Paid so far"}</span>{(v?.parts || []).map((pt: any, $index: number) => (<React.Fragment key={$index}><div style={dcStyle("height:60px;display:flex;align-items:center;gap:12px;padding:0 8px 0 14px;border:1px solid #E9E1D5;border-radius:14px;animation:zup .2s ease-out")}><span style={dcStyle("width:36px;height:36px;flex:none;border-radius:999px;background:#F6F0E7;color:#162660;display:flex;align-items:center;justify-content:center")}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(pt?.d) == null || (pt?.d) === false ? undefined : (pt?.d) === true ? '' : String(pt?.d)}></path></svg></span><span style={dcStyle("flex:1;min-width:0;font-size:15px;font-weight:600")}>{dcStr(pt?.label)}</span><span className="num" style={dcStyle("font-size:17px;font-weight:700")}><span className="rs">{"Rs"}</span>{dcStr(pt?.n)}</span><button onClick={(typeof (pt?.remove) === 'function' ? (pt?.remove) : undefined) as any} aria-label={("Remove " + dcStr(pt?.label) + " payment")} disabled={Boolean(v?.locked)} style={dcStyle("width:44px;height:44px;border:0;border-radius:999px;background:transparent;color:#5B6585;display:flex;align-items:center;justify-content:center")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={(v?.ic?.x) == null || (v?.ic?.x) === false ? undefined : (v?.ic?.x) === true ? '' : String(v?.ic?.x)}></path></svg></button></div></React.Fragment>))}{Boolean(v?.noParts) ? (<><div style={dcStyle("height:60px;display:flex;align-items:center;padding:0 14px;border:1px dashed #D9CFC0;border-radius:14px;font-size:15px;color:#5B6585")}>{"No payments yet. Add the first part below."}</div></>) : null}</div>{Boolean(v?.splitOpen) ? (<><div style={dcStyle("border-radius:18px;background:#F8F2E9;border:1px solid #F6F0E7;padding:16px;display:flex;flex-direction:column;gap:12px")}><span style={dcStyle("font-size:13px;font-weight:600;color:#454F70")}>{"Add a payment"}</span><div role="radiogroup" aria-label="Method for this part" style={dcStyle("display:flex;flex-wrap:wrap;gap:8px")}>{(v?.partMethods || []).map((pm: any, $index: number) => (<React.Fragment key={$index}><button className="opt" role="radio" aria-checked={(pm?.checked) == null || (pm?.checked) === false ? undefined : (pm?.checked) === true ? '' : String(pm?.checked)} onClick={(typeof (pm?.pick) === 'function' ? (pm?.pick) : undefined) as any} style={dcStyle(("height:44px;padding:0 14px 0 8px;border:" + dcStr(pm?.border) + ";border-radius:999px;background:" + dcStr(pm?.bg) + ";font-size:15px;font-weight:600;display:flex;align-items:center;gap:8px"))}><span style={dcStyle(("width:30px;height:30px;border-radius:999px;background:" + dcStr(pm?.ring) + ";color:" + dcStr(pm?.ink) + ";display:flex;align-items:center;justify-content:center"))}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(pm?.d) == null || (pm?.d) === false ? undefined : (pm?.d) === true ? '' : String(pm?.d)}></path></svg></span>{dcStr(pm?.label)}</button></React.Fragment>))}</div><div className="orba-split-entry" style={dcStyle("display:flex;gap:10px;align-items:center")}><div className="field" style={dcStyle("flex:1;min-width:0;height:56px;display:flex;align-items:center;gap:8px;border:1px solid #D9CFC0;border-radius:14px;padding:0 14px;background:#ffffff")}><span style={dcStyle("font-size:17px;font-weight:500;color:#5B6585")}>{"Rs"}</span><label htmlFor="part-amt" className="sr">{"Amount for this part"}</label><input id="part-amt" className="num" inputMode="numeric" autoComplete="off" value={dcStr(v?.partAmt)} onChange={(typeof (v?.onPartAmt) === 'function' ? (v?.onPartAmt) : undefined) as any} placeholder="0" style={dcStyle("flex:1;min-width:0;border:0;outline:0;background:transparent;font-size:20px;font-weight:700")} /><button className="bt" onClick={(typeof (v?.allLeft) === 'function' ? (v?.allLeft) : undefined) as any} style={dcStyle("height:40px;padding:0 6px;border:0;background:transparent;color:#2E46A0;font-size:15px;font-weight:600;white-space:nowrap")}>{"All that’s left"}</button></div><button className="bs" onClick={(typeof (v?.addPart) === 'function' ? (v?.addPart) : undefined) as any} disabled={Boolean(v?.cantAddPart)} style={dcStyle("height:56px;padding:0 18px;border:1px solid #162660;border-radius:14px;background:#ffffff;color:#162660;font-size:16px;font-weight:700;white-space:nowrap")}><span className="num">{dcStr(v?.addPartLabel)}</span></button></div>{Boolean(v?.partDigital) ? (<><label htmlFor="oi5-part-ref" style={dcStyle("font-size:13px;font-weight:600;color:#454F70")}>{"Transaction reference (optional)"}</label><input id="oi5-part-ref" value={dcStr(v?.partRef)} onChange={(typeof (v?.onPartRef) === 'function' ? (v?.onPartRef) : undefined) as any} placeholder="e.g. TXN-123456" style={dcStyle("height:44px;padding:0 12px;border:1px solid #D9CFC0;border-radius:10px;background:#ffffff")} /></>) : null}<span style={dcStyle(("font-size:13px;color:" + dcStr(v?.partHintFg)))}>{dcStr(v?.partHint)}</span></div></>) : null}{Boolean(v?.splitDone) ? (<><div role="status" style={dcStyle("border-radius:18px;background:#E8F6EE;color:#14532D;padding:16px 18px;display:flex;align-items:center;gap:10px;font-size:17px;font-weight:600;animation:zfade .2s ease-out")}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.checkCircle) == null || (v?.ic?.checkCircle) === false ? undefined : (v?.ic?.checkCircle) === true ? '' : String(v?.ic?.checkCircle)}></path></svg>{"Fully paid · Rs 0 left"}</div></>) : null}</div></>) : null}</div><div className="rzc-sticky rz-padx" style={dcStyle("flex:none;padding:12px 24px 18px;border-top:1px solid #F6F0E7;display:flex;flex-direction:column;gap:6px")}>{Boolean(v?.hasError) ? (<><div role="alert" style={dcStyle("padding:10px 12px;border-radius:10px;background:#FDF0EF;color:#B42318;font-size:13px;font-weight:600")}>{dcStr(v?.error)}</div></>) : null}<button className="bp" onClick={(typeof (v?.complete) === 'function' ? (v?.complete) : undefined) as any} disabled={Boolean(v?.btnDisabled)} aria-disabled={(v?.ariaDis) == null || (v?.ariaDis) === false ? undefined : (v?.ariaDis) === true ? '' : String(v?.ariaDis)} aria-busy={(v?.busyStr) == null || (v?.busyStr) === false ? undefined : (v?.busyStr) === true ? '' : String(v?.busyStr)} style={dcStyle(("height:64px;border:0;border-radius:16px;background:" + dcStr(v?.btnBg) + ";color:#FFFFFF;font-size:20px;font-weight:700;box-shadow:inset 0 -1px 0 #2E46A0;display:flex;align-items:center;justify-content:center;gap:10px"))}>{Boolean(v?.saving) ? (<><span aria-hidden="true" style={dcStyle("width:22px;height:22px;border-radius:999px;border:2.5px solid rgba(255,255,255,.35);border-top-color:#FFFFFF;animation:zspin .8s linear infinite")}></span></>) : null}{Boolean(v?.saved) ? (<><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={dcStyle("animation:zpop .3s ease-out")}><path d={(v?.ic?.check) == null || (v?.ic?.check) === false ? undefined : (v?.ic?.check) === true ? '' : String(v?.ic?.check)}></path></svg></>) : null}<span className="num">{dcStr(v?.btnPre)}{Boolean(v?.btnHasAmt) ? (<>{" · "}<span className="rs">{"Rs"}</span>{dcStr(v?.payN)}</>) : null}</span></button><span role="status" className="orba-pay-guidance" style={dcStyle("min-height:18px;font-size:13px;color:#5B6585;text-align:center")}>{dcStr(v?.why)}</span></div></section></div></div>
      </>
    );
  }
}
