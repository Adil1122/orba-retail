// @ts-nocheck
'use client';

import React from 'react';
import { dcStyle, dcStr, dcLinkClick, dcHref } from '@/lib/dcRuntime';
import {
  BILLS,
  COPY,
  CUSTOMERS,
  ICONS,
  ITEMS,
  NAV,
  POS,
  ROLE_NAME,
  SET,
  billTotal,
  custById,
  keepSync,
  ledgerAdd,
  n,
  phoneFmt,
  setSectionNavigator,
  totalStock,
  tr
} from '@/lib/common';
import AddStock from '@/components/inventory/AddStock';
import BillBook from '@/components/pos/BillBook';
import Cash from '@/components/business/Cash';
import CashierHome from '@/components/dashboard/CashierHome';
import Categories from '@/components/inventory/Categories';
import Chats from '@/components/integrations/Chats';
import Couriers from '@/components/integrations/Couriers';
import Expenses from '@/components/business/Expenses';
import Inventory from '@/components/inventory/Inventory';
import ItemEditor from '@/components/inventory/ItemEditor';
import Khata from '@/components/business/Khata';
import Main from '@/components/dashboard/Main';
import Orders from '@/components/business/Orders';
import OwnerHome from '@/components/dashboard/OwnerHome';
import Printer from '@/components/pos/Printer';
import Purchasing from '@/components/business/Purchasing';
import Reports from '@/components/business/Reports';
import SectionHelpers from '@/components/pos/SectionHelpers';
import SetPrinter from '@/components/settings/SetPrinter';
import Settings from '@/components/settings/Settings';
import Staff from '@/components/business/Staff';
import Stock from '@/components/inventory/Stock';
import StockHome from '@/components/dashboard/StockHome';

const DEFAULT_PROPS: Record<string, any> = {
  "asdemo": "",
  "subtab": "",
  "pdemo": "",
  "setsec": "",
  "setsub": "",
  "setdemo": "",
  "role": "owner",
  "layout": "desk",
  "w": 0,
  "h": 0,
  "lang": "en",
  "page": "home",
  "kit": "clothing",
  "idemo": "empty",
  "cdemo": "list",
  "sdemo": "list",
  "demo": "none"
};

var ME = { owner: { name: 'Hamza Sheikh', ini: 'HS', bg: '#F1E6D6', fg: '#6B4A1E' }, cashier: { name: 'Ali Hassan', ini: 'AH', bg: '#EAF2FD', fg: '#24398A' }, inventory: { name: 'Faraz Ahmed', ini: 'FA', bg: '#E5EDE3', fg: '#2F4A2E' } };
var SIZES = { desk: { W: 1280, H: 800, top: 64, side: 248, pad: 28 }, tablet: { W: 1024, H: 600, top: 56, side: 84, pad: 20 }, phone: { W: 390, H: 844, top: 56, side: 0, pad: 16 } };
var SCREENS = {
homeCashier: { ms: 'UI-M2', title: 'Home', body: 'Shift status, today’s own sales and Khata collections, and one big Open register button.', list: [['Cashier home', ''], ['Register', 'Main.dc.html'], ['Open shift', 'OpenShift.dc.html']] },
homeInventory: { ms: 'UI-M4', title: 'Home', body: 'Today’s deliveries, counts due and low stock for the stockkeeper.', list: [['Stockkeeper home', ''], ['Size × colour matrix', 'Item.dc.html']] },
khata: { ms: 'UI-M3', title: 'Khata', body: 'Customers, statements, credit sales and collections, all on the live Khata APIs.', list: [['Customer list', ''], ['Customer profile', ''], ['Statement', ''], ['Collect payment', ''], ['Reminder drafts', ''], ['Refund obligations', '']] },
stock: { ms: 'UI-M4', title: 'Stock', body: 'Items with sizes and colours, stock changes, counts and labels.', list: [['Item list', 'AppStock.dc.html'], ['Create style', 'CreateStyle.dc.html'], ['Stock count', 'StockCount.dc.html'], ['Measured pilot', 'Measured.dc.html']] },
orders: { ms: 'UI-M8', title: 'Orders', body: 'WhatsApp and walk-in orders, drafts in the inbox, shipments and COD.', list: [['Orders board', ''], ['Order detail', ''], ['Inbox drafts', ''], ['Shipments and COD', '']] },
cash: { ms: 'UI-M6', title: 'Cash', body: 'Shifts, the cash book and owner-reviewed cash entries.', list: [['Open shift', 'OpenShift.dc.html'], ['Close shift', 'Shift.dc.html'], ['Shift report', 'ShiftReport.dc.html'], ['Cash book', ''], ['Cash entry drafts', ''], ['Shift history', '']] },
suppliers: { ms: 'UI-M5', title: 'Suppliers', body: 'Suppliers, purchase orders, receiving with documents, vendor bills and payables.', list: [['Suppliers', ''], ['Purchase orders', ''], ['Receive goods', ''], ['Supplier bills', ''], ['Payables aging', '']] },
expenses: { ms: 'UI-M6', title: 'Expenses', body: 'Expense bills with photos, posting and recurring bills such as rent.', list: [['Expense bills', ''], ['Recurring bills', '']] },
staff: { ms: 'UI-M6', title: 'Staff', body: 'Staff, roles and PINs, payroll runs and cash advances.', list: [['Staff and roles', ''], ['Payroll runs', ''], ['Advances', '']] },
reports: { ms: 'UI-M7', title: 'Reports', body: 'Sales and retail reports, trial balance and integrity checks.', list: [['Sales reports', ''], ['Trial balance', ''], ['Integrity checks', '']] },
settings: { ms: 'UI-M8', title: 'Settings', body: 'Shop profile, devices and printers, receipt and FBR, language.', list: [['Shop profile', ''], ['Devices and printers', ''], ['Receipt and FBR', ''], ['Language', '']] }
};
class AppBase extends React.Component<any, any> {
  static defaultProps = DEFAULT_PROPS;

  constructor(props) {
    super(props);
    var p = props || {}, demo = p.demo || 'none';
    this.state = {
      setSec: p.setsec || null,
      sdemo: p.sdemo || 'list',
      idemo: p.idemo || 'empty',
      cdemo: p.cdemo || 'list',
      page: p.page || 'home',
      role: p.role || 'owner',
      branchName: 'Main branch',
      lang: p.lang || 'en',
      menu: demo === 'menu',
      branch: demo === 'branch',
      more: demo === 'more',
      pending: 4,
      q: '',
      paid: {},
      prints: {},
      purch: { po: {}, posted: {} },
      switchTo: demo === 'switch' ? 'DHA branch' : null,
      sectionToast: null
    };
    this._toastTimer = null;
    this.onKey = this.onKey.bind(this);
  }
  componentDidMount() {
    if (this.props && this.props.preview) return;
    if (typeof window !== 'undefined') window.addEventListener('keydown', this.onKey);
    setSectionNavigator((page, opts) => {
      this.onNavigateSection(page, opts);
    });
  }
  componentDidUpdate(prevProps) {
    if (this.props && this.props.preview) return;
    var patch: any = {};
    if (this.props.page && this.props.page !== prevProps.page && this.props.page !== this.state.page) {
      patch.page = this.props.page;
    }
    if (this.props.role && this.props.role !== prevProps.role && this.props.role !== this.state.role) {
      patch.role = this.props.role;
    }
    if (this.props.lang && this.props.lang !== prevProps.lang && this.props.lang !== this.state.lang) {
      patch.lang = this.props.lang;
    }
    if (this.props.setsec && this.props.setsec !== prevProps.setsec && this.props.setsec !== this.state.setSec) {
      patch.setSec = this.props.setsec;
    }
    if (Object.keys(patch).length) this.setState(patch);
  }
  componentWillUnmount() {
    if (this.props && this.props.preview) return;
    if (typeof window !== 'undefined') window.removeEventListener('keydown', this.onKey);
    if (this._toastTimer) clearTimeout(this._toastTimer);
    setSectionNavigator(null);
  }
  onKey(e) { if (e.key === 'Escape') this.setState({ menu: false, branch: false, more: false, q: '' }); }
  onNavigateSection(page, o?) {
    o = o || {};
    var targetPage = page;
    if (page === 'settings' && o.section === 'printer') {
      targetPage = 'printers';
    }
    this.setState({
      sdemo: o.sdemo || 'list',
      idemo: o.idemo || 'empty',
      cdemo: o.cdemo || 'list',
      page: targetPage,
      bill: o.bill || null,
      job: o.job || null,
      item: o.item || null,
      start: o.start || null,
      po: o.po || null,
      rtab: o.tab || null,
      otab: targetPage === 'orders' ? (o.tab || null) : null,
      setSec: targetPage === 'settings' ? (o.section || null) : null,
      menu: false,
      branch: false,
      more: false
    });
    this.syncUrl(targetPage);
  }
  syncUrl(page, roleOverride?) {
    if (this.props && this.props.preview) return;
    if (typeof window === 'undefined' || !window.history || !window.history.replaceState) return;
    var curPath = window.location.pathname || '';
    if (curPath.indexOf('/modules') === 0 || curPath === '/' || curPath === '/login' || curPath === '/register' || curPath === '/join') return;
    var role = roleOverride || this.state.role || (this.props && this.props.role) || 'owner';
    var PAGE_URLS: Record<string, string> = {
      home: role === 'cashier' ? '/cashier' : (role === 'inventory' ? '/stock' : '/owner'),
      sell: '/sell',
      bills: '/bills',
      labels: '/labels',
      printers: '/printers',
      printer: '/printer',
      khata: '/customers',
      stock: '/inventory',
      additem: '/inventory/add',
      addstock: '/inventory/add-stock',
      categories: '/inventory/categories',
      suppliers: '/purchasing',
      cash: '/cash',
      expenses: '/expenses',
      staff: '/staff',
      reports: '/reports',
      orders: '/orders',
      chats: '/chats',
      couriers: '/couriers',
      settings: '/settings'
    };
    var nextPath = PAGE_URLS[page];
    if (nextPath && nextPath !== curPath) {
      try { window.history.replaceState(null, '', nextPath); } catch (_) {}
    }
  }
  go(id) {
    this.setState({ page: id, bill: null, job: null, cust: null, item: null, start: null, po: null, menu: false, branch: false, more: false });
    this.syncUrl(id);
  }
  renderVals() {
    var p = this.props || {};
    if (!p.preview) keepSync(this, 'App', ['paid', 'prints', 'purch', 'pending']);
    var self = this, s = this.state;
    var role = s.role || p.role || 'owner', lay = p.layout || 'desk', lang = s.lang, Z = Object.assign({}, SIZES[lay] || SIZES.desk); if (p.w) Z.W = +p.w; if (p.h) Z.H = +p.h;
    var ur = lang === 'ur';
    var invKit = p.kit === 'shoes' || p.kit === 'pharmacy';
    var shopName = { clothing: SET.shop.name, shoes: 'Stride Footwear', jewellery: 'Noor Jewellers', pharmacy: 'Shifa Pharmacy', grocery: 'Madina Mart', cosmetics: 'Glow Beauty Store', mobile: 'City Mobiles', other: 'Your shop' }[p.kit || 'clothing'] || 'Hamza Fashion';
    var activeBranch = s.branchName || 'Main branch';
    var allowed = NAV.filter(function (n) { return n.roles.indexOf(role) >= 0; });
    var item = function (n) {
      var on = s.page === n.id || (n.id === 'stock' && (s.page === 'additem' || s.page === 'addstock' || s.page === 'categories')), isLink = false;
      return {
        id: n.id, label: tr(n.id, lang), short: COPY[n.id + 'Short'] ? tr(n.id + 'Short', lang) : tr(n.id, lang), d: n.d, href: n.href || '', isLink: isLink, isBtn: !isLink, current: on ? 'page' : 'false',
        bg: on ? '#D0E6FD' : 'transparent', fg: on ? '#162660' : '#454F70', fgRail: on ? '#162660' : '#5B6585', weight: on ? 700 : 500,
        ring: on ? '#162660' : '#F6F0E7', ink: on ? '#FFFFFF' : '#162660',
        fgTab: on ? '#162660' : '#5B6585', tabRing: on ? '#D0E6FD' : 'transparent', tabInk: on ? '#162660' : '#5B6585',
        hasBadge: n.id === 'chats', badge: n.id === 'chats' ? (s.page === 'chats' && lay !== 'phone' ? 3 : 5) : 0,
        go: function () { self.go(n.id); }
      };
    };
    var mainNav = allowed.filter(function (n) { return n.group === 'main'; }).map(item);
    var officeNav = allowed.filter(function (n) { return n.group === 'office'; }).map(item);
    var footNav = allowed.filter(function (n) { return n.group === 'foot'; }).map(item);
    var extra = mainNav.slice(7).concat(officeNav, footNav);
    var railNav = mainNav.slice(0, 7);
    if (extra.length) railNav.push({ id: 'more', label: tr('more', lang), short: tr('more', lang), d: ICONS.more, isLink: false, isBtn: true, current: extra.some(function (x) { return x.id === s.page; }) ? 'page' : 'false', fgRail: '#5B6585', weight: 500, ring: '#F6F0E7', ink: '#162660', hasBadge: false, badge: 0, go: function () { self.setState({ more: !self.state.more, menu: false }); } });
    var navRows = mainNav.length + officeNav.length + footNav.length;
    var flat = mainNav.concat(officeNav);
    var tabs = flat.slice(0, 4), rest = flat.slice(4).concat(footNav);
    var restOn = rest.some(function (x) { return x.id === s.page; });
    if (rest.length) tabs.push({ id: 'more', label: tr('more', lang), d: ICONS.more, isLink: false, isBtn: true, current: restOn ? 'page' : 'false', fgTab: restOn ? '#162660' : '#5B6585', tabRing: restOn ? '#D0E6FD' : 'transparent', tabInk: restOn ? '#162660' : '#5B6585', weight: restOn ? 600 : 500, go: function () { self.setState({ more: true, menu: false }); } });
    var moreItems = (lay === 'phone' ? rest : extra).map(function (x) { return { label: x.label, d: x.d, go: x.go }; });
    var isHomeOwner = s.page === 'home' && role === 'owner';
    var navOk = NAV.filter(function (x) { return x.id === s.page && x.roles.indexOf(role) >= 0; }).length > 0;
    var pageOk = s.page === 'additem' || s.page === 'addstock' ? role !== 'cashier' : (s.page === 'categories' ? role === 'owner' : (s.page === 'printer' ? role !== 'inventory' : (s.page === 'labels' || s.page === 'printers' ? true : navOk)));
    var NA_T = { additem: 'Add item', categories: 'Categories', printer: 'Receipt printer', labels: 'Labels', printers: 'Printers' };
    var naTitle = NA_T[s.page] || tr(s.page, 'en');
    var na = {
      title: naTitle, headline: role === 'cashier' && (s.page === 'additem' || s.page === 'stock') ? 'Ask the stockkeeper or the owner' : 'Only the owner can open ' + naTitle,
      body: role === 'cashier' ? 'Cashiers sell, take payments and look up stock. Adding items, prices and money pages stay with the owner, so nothing changes without them.' : 'Stockkeepers add items, receive and count stock. Sales money, Khata and the books stay with the owner.'
    };
    var key = s.page === 'home' ? (role === 'cashier' ? 'homeCashier' : 'homeInventory') : s.page;
    var sc = SCREENS[key] || SCREENS.khata;
    var navEntry = NAV.filter(function (x) { return x.id === s.page; })[0] || NAV[0];
    var ph = {
      eyebrow: (navEntry.group === 'office' ? tr('backOffice', 'en') : shopName + ' · ' + activeBranch), title: sc.title, d: navEntry.d, ms: sc.ms,
      headline: 'Designed in ' + sc.ms, body: sc.body,
      screens: sc.list.map(function (x) { var drawn = !!x[1]; return { name: x[0], href: x[1] || '#', drawn: drawn, todo: !drawn, dot: drawn ? '#D0E6FD' : '#ffffff', ring: drawn ? '#D0E6FD' : '#8A8276' }; })
    };
    var isSell = s.page === 'sell';
    var CW = Z.W - Z.side, CH = Z.H - (lay === 'phone' ? (isSell ? 64 : 56 + 64) : (isSell ? 0 : Z.top)) - (lang !== 'en' ? 34 : 0);
    var sellLayout = lay === 'phone' ? 'phone' : (CW >= 860 ? 'desk' : 'tablet');
    var authUser = !p.preview ? p.authUser : null;
    if (authUser && authUser.business && authUser.business.name) {
      shopName = authUser.business.name;
    }
    if (authUser && authUser.branch && authUser.branch.name && !s.branchName) {
      activeBranch = authUser.branch.name;
    }
    var me = authUser
      ? {
          ini: authUser.initials || 'ZR',
          name: authUser.fullName || 'Shop Owner',
          role: authUser.roleDisplayName || ROLE_NAME[role],
          bg: authUser.avatarBg || '#162660',
          fg: authUser.avatarFg || '#FFFFFF',
        }
      : Object.assign({ role: ROLE_NAME[role] }, ME[role]);
    var LANGS = [['en', 'English', 'Outfit,sans-serif', 15], ['roman', 'Roman', 'Outfit,sans-serif', 15], ['ur', 'اردو', "'Noto Naskh Arabic',serif", 17]];
    var langs = LANGS.map(function (l) {
      var on = lang === l[0];
      return {
        code: l[0] === 'ur' ? 'ur' : 'en', label: l[1], font: l[2], size: l[3], on: on ? 'true' : 'false', bg: on ? '#ffffff' : 'transparent', fg: on ? '#162660' : '#454F70', sh: on ? '0 1px 2px rgba(22,30,60,.08)' : 'none',
        pick: function () { self.setState({ lang: l[0] }); if (p.onLangChange) p.onLangChange(l[0]); }
      };
    });
    var ROLES = [['owner', 'Owner'], ['cashier', 'Cashier'], ['inventory', 'Stock']];
    var roles = ROLES.map(function (r) {
      var on = role === r[0];
      return {
        id: r[0], label: r[1], on: on ? 'true' : 'false', bg: on ? '#ffffff' : 'transparent', fg: on ? '#162660' : '#454F70', sh: on ? '0 1px 2px rgba(22,30,60,.08)' : 'none',
        pick: function () {
          self.setState({ role: r[0], page: 'home', menu: false, branch: false, more: false });
          self.syncUrl('home', r[0]);
        }
      };
    });
    var desk = lay === 'desk', phone = lay === 'phone';
    var q = s.q.trim().toLowerCase(), qd = q.replace(/\D/g, '');
    var qGroups = [];
    if (q.length >= 2) {
      var its = ITEMS.filter(function (it) { return it.name.toLowerCase().indexOf(q) >= 0 || it.sku.toLowerCase().indexOf(q) >= 0; }).slice(0, 3).map(function (it) {
        return { isLink: false, isBtn: true, href: '', d: ICONS.stock, title: it.name, sub: it.sku + ' · ' + totalStock(it) + ' in stock', right: 'Rs ' + n(it.price), go: function () { self.setState({ q: '', page: 'stock', item: it.id, start: null }); self.syncUrl('stock'); } };
      });
      var cs = (role === 'inventory' ? [] : CUSTOMERS).filter(function (c) { return c.name.toLowerCase().indexOf(q) >= 0 || (qd.length >= 3 && c.phone.indexOf(qd) >= 0); }).slice(0, 3).map(function (c) {
        return { isLink: false, isBtn: true, href: '', d: ICONS.user, title: c.name, sub: role === 'owner' ? phoneFmt(c.phone) : 'Customer', right: role === 'owner' && c.khata ? 'Owes Rs ' + n(c.khata) : '', go: function () { self.setState({ q: '', page: 'khata', cust: c.id }); self.syncUrl('khata'); } };
      });
      var bs = (role === 'inventory' ? [] : BILLS).filter(function (b) { return qd.length >= 2 && String(b.no).indexOf(qd) >= 0; }).slice(0, 3).map(function (b) {
        var c = b.cust ? custById(b.cust) : null;
        return { isLink: false, isBtn: true, href: '', d: ICONS.receipt, title: 'Bill ' + b.no, sub: (c ? c.name : 'Walk-in') + ' · ' + b.time, right: 'Rs ' + n(billTotal(b)), go: function () { self.setState({ q: '', page: 'bills', bill: b.no }); self.syncUrl('bills'); } };
      });
      if (its.length) qGroups.push({ title: 'Items', rows: its });
      if (cs.length) qGroups.push({ title: 'Customers', rows: cs });
      if (bs.length) qGroups.push({ title: 'Bills', rows: bs });
    }
    var side = ur ? 'right' : 'left';
    var menuPos = desk ? (side + ':' + 12 + 'px;bottom:76px') : (phone ? 'right:8px;top:60px' : (side + ':92px;bottom:12px'));
    var branchPos = desk ? (side + ':12px;top:68px') : (phone ? 'left:8px;top:60px' : (side + ':92px;top:12px'));
    var rootSize = p.preview ? ('width:' + Z.W + 'px;height:' + Z.H + 'px') : 'width:100%;max-width:100vw;height:100dvh;min-height:100dvh';
    var stockKit = p.kit === 'pharmacy' ? 'pharmacy' : 'shoes';
    return {
      ic: ICONS, W: Z.W, H: Z.H, CW: CW, CH: CH, rootSize: rootSize, dir: ur ? 'rtl' : 'ltr',
      fontStack: ur ? "'Noto Naskh Arabic',Outfit,serif" : "Outfit,'Segoe UI',Roboto,system-ui,sans-serif", navSize: ur ? 17 : 15, sideH: Z.H < 800 || navRows >= 14 ? 42 : 44, sideGap: Z.H < 800 || navRows >= 14 ? 6 : 12,
      isDesk: desk, isTablet: lay === 'tablet', isPhone: phone, hasTopbar: !phone && !isSell, showPhoneHeader: phone && !isSell, topH: Z.top, padX: Z.pad, searchMax: desk ? 460 : 340, showFbr: desk,
      searchPh: tr(role === 'inventory' ? 'searchItems' : 'search', lang), officeLabel: tr('backOffice', lang), moreLabel: tr('more', lang),
      spacerMin: navRows >= 14 ? 0 : 8, offLbl: Z.H < 800 && navRows >= 14 ? 'none' : 'block', userGap: Z.H < 800 && navRows >= 14 ? 4 : 8, mainNav: mainNav, officeNav: officeNav, footNav: footNav, hasOffice: officeNav.length > 0, railNav: railNav, tabs: tabs, moreItems: moreItems,
      isOwner: role === 'owner', pending: s.pending, hasPending: s.pending > 0, bellAria: s.pending + ' approvals waiting',
      homeDisp: isHomeOwner ? 'block' : 'none', showCashierHome: s.page === 'home' && role === 'cashier',
      showSell: s.page === 'sell' && role !== 'inventory', sellLayout: sellLayout, activePage: s.page,
      showBills: s.page === 'bills' && role !== 'inventory', showLabels: s.page === 'labels', showPrinters: s.page === 'printers',
      showPrinter: s.page === 'printer' && role !== 'inventory', showKhata: s.page === 'khata' && role !== 'inventory', custSel: s.cust || null,
      showStockHome: s.page === 'home' && role === 'inventory', shopName: shopName, activeBranch: activeBranch,
      showStock: false, showAddStock: s.page === 'addstock' && role !== 'cashier', asdemoSel: p.asdemo || 'empty',
      showInv: s.page === 'stock', stockKit: stockKit, roleInv: role === 'owner' ? 'owner' : (role === 'cashier' ? 'cashier' : 'inventory'), sdemoSel: s.sdemo,
      showAddItem: s.page === 'additem' && role !== 'cashier', showCats: s.page === 'categories' && role === 'owner', kitSel: p.kit || 'clothing', idemoSel: s.idemo, cdemoSel: s.cdemo, roleIE: role === 'owner' ? 'owner' : 'inventory', role: role, itemSel: s.item || null, startSel: s.start || 'none',
      showPurch: s.page === 'suppliers' && role !== 'cashier', showCash: s.page === 'cash' && role === 'owner', showExp: s.page === 'expenses' && role === 'owner', showStaff: s.page === 'staff' && role === 'owner', showReports: s.page === 'reports' && role === 'owner', rtab: s.rtab || 'overview', showOrders: s.page === 'orders', showChats: s.page === 'chats' && role !== 'inventory', showCouriers: s.page === 'couriers' && role === 'owner', chTab: s.page === (p.page || 'home') && p.subtab === 'bot' ? 'bot' : 'chats', chDemo: s.page === (p.page || 'home') ? (p.pdemo || 'none') : 'none', coTab: s.page === (p.page || 'home') && p.subtab ? p.subtab : '', coDemo: s.page === (p.page || 'home') ? (p.pdemo || 'none') : 'none', otab: s.otab || 'board', showSettings: s.page === 'settings' && role === 'owner', appLang: lang, setSec: s.setSec || 'shop', setSub: s.setSec === (p.setsec || 'shop') ? (p.setsub || 'none') : 'none', setDemo: s.setSec === (p.setsec || 'shop') && p.setdemo === 'add' ? 'add' : 'none', onLang: function (l) { self.setState({ lang: l }); if (p.onLangChange) p.onLangChange(l); }, rolePU: role === 'owner' ? 'owner' : 'inventory', poSel: s.po || null, purch: s.purch,
      onPurch: function (kind, key, val) { var cur = self.state.purch, m = { po: Object.assign({}, cur.po), posted: Object.assign({}, cur.posted) }; var linked = (kind === 'po' && key === '118' && !cur.po['118']) || (kind === 'posted' && (key === 'INV-2231' || key === 'EX1' || key === 'RUN-2026-11') && !cur.posted[key]); m[kind][key] = val; self.setState({ purch: m, pending: linked ? Math.max(0, self.state.pending - 1) : self.state.pending }); },
      noAccess: !pageOk, na: na, goHomeNA: function () { self.go('home'); },
      showPlaceholder: pageOk && !isHomeOwner && s.page !== 'home' && s.page !== 'sell' && s.page !== 'labels' && s.page !== 'printers' && s.page !== 'stock' && s.page !== 'additem' && s.page !== 'addstock' && s.page !== 'categories' && s.page !== 'orders' && !(s.page === 'chats' && role !== 'inventory') && !(s.page === 'couriers' && role === 'owner') && !(s.page === 'settings' && role === 'owner') && !(s.page === 'suppliers' && role !== 'cashier') && !((s.page === 'cash' || s.page === 'expenses' || s.page === 'staff' || s.page === 'reports') && role === 'owner') && !((s.page === 'bills' || s.page === 'printer' || s.page === 'khata') && role !== 'inventory'),
      paidMap: s.paid, printMap: s.prints,
      onRefundPaid: function (no, amt, ref) { ledgerAdd({ kind: 'out', src: 'refund', amt: amt, what: 'Refund · Bill ' + no, ref: ref }); var m = Object.assign({}, self.state.paid); m[no] = { amt: (m[no] ? m[no].amt : 0) + amt, ref: ref }; self.setState({ paid: m }); },
      onPrint: function (no, st) { var m = Object.assign({}, self.state.prints); m[no] = st; self.setState({ prints: m }); },
      roleBB: role === 'owner' ? 'owner' : 'cashier', billSel: s.bill || null, jobSel: s.job || null,
      onNav: function (page, o) { self.onNavigateSection(page, o); }, homeSize: desk && CW >= 900 ? 'wide' : (phone || CW < 760 ? 'phone' : 'medium'),
      onSectionToast: function (t) { self.setState({ sectionToast: t }); if (self._toastTimer) clearTimeout(self._toastTimer); self._toastTimer = setTimeout(function () { self.setState({ sectionToast: null }); }, 3200); },
      sectionToastOn: !!s.sectionToast, sectionToastText: s.sectionToast || '',
      onCount: function (c) { self.setState({ pending: c }); },
      ph: ph, phCols: phone ? 1 : (desk ? 3 : 2), phPad: 22, langNote: lang !== 'en',
      me: me, langs: langs, roles: roles,
      q: s.q, qOpen: q.length >= 2, qOpenStr: q.length >= 2 ? 'true' : 'false', qGroups: qGroups, qNone: q.length >= 2 && !qGroups.length,
      qPos: (ur ? 'right:' : 'left:') + (Z.side + Z.pad) + 'px;top:' + (Z.top - 4) + 'px', qW: desk ? 'min(460px, calc(100% - 24px))' : 'min(400px, calc(100% - 24px))', qMaxH: Math.max(240, Z.H - Z.top - 40),
      onQ: function (e) { self.setState({ q: e.target.value, menu: false, branch: false, more: false }); }, clearQ: function () { self.setState({ q: '' }); },
      menuOpen: s.menu, branchOpen: s.branch, moreOpen: s.more, menuStr: s.menu ? 'true' : 'false', branchStr: s.branch ? 'true' : 'false',
      moreScrim: phone ? 'rgba(12,20,50,.4)' : 'rgba(12,20,50,.16)', moreCols: phone ? 3 : 2,
      moreBox: phone ? 'position:relative;border-radius:22px 22px 0 0;padding:10px 16px 20px;max-height:80dvh;overflow-y:auto' : ('position:absolute;' + side + ':92px;bottom:12px;width:min(340px, calc(100% - 108px));border:1px solid #E9E1D5;border-radius:18px;box-shadow:0 18px 48px rgba(12,20,50,.22);padding:14px'),
      menuPos: menuPos, branchPos: branchPos, menuW: phone ? 'calc(100% - 16px)' : '320px',
      branches: [
        { name: 'Main branch', sub: activeBranch === 'Main branch' ? 'Signed in now' : 'Switch to Main branch', current: activeBranch === 'Main branch' ? 'true' : 'false', border: activeBranch === 'Main branch' ? '2px solid #2E46A0' : '1px solid #D9CFC0', bg: activeBranch === 'Main branch' ? '#EEF5FE' : '#ffffff', ring: activeBranch === 'Main branch' ? '#D0E6FD' : '#F6F0E7', pick: function () { self.setState({ branch: false, branchName: 'Main branch' }); } },
        { name: 'DHA branch', sub: activeBranch === 'DHA branch' ? 'Signed in now' : 'Sign in again to switch', current: activeBranch === 'DHA branch' ? 'true' : 'false', border: activeBranch === 'DHA branch' ? '2px solid #2E46A0' : '1px solid #D9CFC0', bg: activeBranch === 'DHA branch' ? '#EEF5FE' : '#ffffff', ring: activeBranch === 'DHA branch' ? '#D0E6FD' : '#F6F0E7', pick: function () { self.setState({ branch: false, switchTo: activeBranch === 'DHA branch' ? null : 'DHA branch' }); } }
      ],
      switchOpen: !!s.switchTo, switchName: s.switchTo || '', cancelSwitch: function () { self.setState({ switchTo: null }); },
      toggleMenu: function () { self.setState({ menu: !self.state.menu, branch: false, more: false }); },
      toggleBranch: function () { self.setState({ branch: !self.state.branch, menu: false, more: false }); },
      openBranch: function () { self.setState({ branch: true, menu: false }); },
      closeAll: function () { self.setState({ menu: false, branch: false, more: false }); },
      signOut: function (e) {
        if (e && e.preventDefault) e.preventDefault();
        self.setState({ menu: false, branch: false, more: false });
        if (typeof p.onLogout === 'function') {
          p.onLogout();
        } else {
          openBoard('AccountSignIn');
        }
      },
      goHome: function () { self.go('home'); setTimeout(function () { if (typeof document === 'undefined') return; var h = document.getElementById('ap-t'); if (h && h.scrollIntoView) { h.scrollIntoView({ block: 'start', behavior: 'smooth' }); h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } }, 60); }
    };
  }
}

export default class App extends AppBase {
  static defaultProps = DEFAULT_PROPS;

  constructor(props: any) {
    super(props);
    if (!this.state) this.state = {};
  }

  render() {
    const v: any = this.renderVals ? this.renderVals() : {};
    return (
      <>
        <div dir={(v?.dir) == null || (v?.dir) === false ? undefined : (v?.dir) === true ? '' : String(v?.dir)} style={dcStyle((dcStr(v?.rootSize) + ";position:relative;overflow:hidden;display:flex;background:#F1E4D1;color:#162660;font-family:" + dcStr(v?.fontStack) + ";font-size:15px"))}>{Boolean(v?.isDesk) ? (<><nav aria-label="Main" style={dcStyle("width:248px;flex:none;background:#FFFFFF;border-inline-end:1px solid #E9E1D5;color:#454F70;display:flex;flex-direction:column;padding:16px 12px 12px")}><div style={dcStyle("display:flex;align-items:center;gap:10px;padding:0 6px 14px")}><svg role="img" aria-label="ZYRO Retail POS" width="40" height="40" viewBox="0 0 64 64" style={dcStyle("flex:none;display:block;")}><rect width="64" height="64" rx="15" fill="#162660" /><circle cx="30" cy="35" r="16" fill="none" stroke="#FFFFFF" strokeWidth="9.5" strokeLinecap="round" strokeDasharray="76 24.5" transform="rotate(8 30 35)" /><circle cx="44.5" cy="21" r="6.6" fill="#D0E6FD" stroke="#162660" strokeWidth="1.6" /></svg><button className="side" onClick={(typeof (v?.toggleBranch) === 'function' ? (v?.toggleBranch) : undefined) as any} aria-haspopup="dialog" aria-expanded={(v?.branchStr) == null || (v?.branchStr) === false ? undefined : (v?.branchStr) === true ? '' : String(v?.branchStr)} style={dcStyle("flex:1;min-width:0;height:48px;border:0;border-radius:12px;background:transparent;color:#162660;display:flex;align-items:center;gap:6px;padding:0 8px;text-align:start")}><span style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.3")}><span style={dcStyle("font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(v?.shopName)}</span><span style={dcStyle("font-size:13px;color:#5B6585")}>{dcStr(v?.activeBranch)}</span></span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6585" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.down) == null || (v?.ic?.down) === false ? undefined : (v?.ic?.down) === true ? '' : String(v?.ic?.down)} /></svg></button></div><div className="sidescroll" style={dcStyle("flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;margin:0 -6px;padding:0 6px;scrollbar-width:thin;scrollbar-color:#D9CFC0 transparent")}>{(v?.mainNav || []).map((n: any, $index: number) => (<React.Fragment key={$index}>{Boolean(n?.isLink) ? (<><a className="side" href={dcHref(dcStr(n?.href))} style={dcStyle(("height:" + dcStr(v?.sideH) + "px;flex:none;border-radius:12px;display:flex;align-items:center;gap:12px;padding:0 10px;color:" + dcStr(n?.fg) + ";text-decoration:none;font-size:" + dcStr(v?.navSize) + "px;font-weight:" + dcStr(n?.weight) + ";background:" + dcStr(n?.bg)))} onClick={dcLinkClick(dcStr(n?.href), undefined)}><span style={dcStyle(("width:32px;height:32px;flex:none;border-radius:999px;background:" + dcStr(n?.ring) + ";color:" + dcStr(n?.ink) + ";display:flex;align-items:center;justify-content:center"))}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(n?.d) == null || (n?.d) === false ? undefined : (n?.d) === true ? '' : String(n?.d)} /></svg></span><span style={dcStyle("flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(n?.label)}</span><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#5B6585" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="Opens the register"><path d={(v?.ic?.external) == null || (v?.ic?.external) === false ? undefined : (v?.ic?.external) === true ? '' : String(v?.ic?.external)} /></svg></a></>) : null}{Boolean(n?.isBtn) ? (<><button className="side" onClick={(typeof (n?.go) === 'function' ? (n?.go) : undefined) as any} aria-current={(n?.current) == null || (n?.current) === false ? undefined : (n?.current) === true ? '' : String(n?.current)} style={dcStyle(("height:" + dcStr(v?.sideH) + "px;flex:none;border:0;border-radius:12px;display:flex;align-items:center;gap:12px;padding:0 10px;color:" + dcStr(n?.fg) + ";font-size:" + dcStr(v?.navSize) + "px;font-weight:" + dcStr(n?.weight) + ";background:" + dcStr(n?.bg) + ";text-align:start"))}><span style={dcStyle(("width:32px;height:32px;flex:none;border-radius:999px;background:" + dcStr(n?.ring) + ";color:" + dcStr(n?.ink) + ";display:flex;align-items:center;justify-content:center"))}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(n?.d) == null || (n?.d) === false ? undefined : (n?.d) === true ? '' : String(n?.d)} /></svg></span><span style={dcStyle("flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(n?.label)}</span>{Boolean(n?.hasBadge) ? (<><span className="num" style={dcStyle("min-width:24px;height:22px;padding:0 7px;border-radius:999px;background:#162660;color:#FFFFFF;font-family:Outfit,sans-serif;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center")}>{dcStr(n?.badge)}</span></>) : null}</button></>) : null}</React.Fragment>))}{Boolean(v?.hasOffice) ? (<><div style={dcStyle(("display:" + dcStr(v?.offLbl) + ";margin:" + dcStr(v?.sideGap) + "px 10px 4px;font-size:13px;font-weight:600;color:#5B6585"))}>{dcStr(v?.officeLabel)}</div>{(v?.officeNav || []).map((n: any, $index: number) => (<React.Fragment key={$index}><button className="side" onClick={(typeof (n?.go) === 'function' ? (n?.go) : undefined) as any} aria-current={(n?.current) == null || (n?.current) === false ? undefined : (n?.current) === true ? '' : String(n?.current)} style={dcStyle(("height:" + dcStr(v?.sideH) + "px;flex:none;border:0;border-radius:12px;display:flex;align-items:center;gap:12px;padding:0 10px;color:" + dcStr(n?.fg) + ";font-size:" + dcStr(v?.navSize) + "px;font-weight:" + dcStr(n?.weight) + ";background:" + dcStr(n?.bg) + ";text-align:start"))}><span style={dcStyle(("width:32px;height:32px;flex:none;border-radius:999px;background:" + dcStr(n?.ring) + ";color:" + dcStr(n?.ink) + ";display:flex;align-items:center;justify-content:center"))}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(n?.d) == null || (n?.d) === false ? undefined : (n?.d) === true ? '' : String(n?.d)} /></svg></span><span style={dcStyle("flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(n?.label)}</span></button></React.Fragment>))}</>) : null}<div style={dcStyle(("flex:1 0 " + dcStr(v?.spacerMin) + "px"))}></div>{(v?.footNav || []).map((n: any, $index: number) => (<React.Fragment key={$index}><button className="side" onClick={(typeof (n?.go) === 'function' ? (n?.go) : undefined) as any} aria-current={(n?.current) == null || (n?.current) === false ? undefined : (n?.current) === true ? '' : String(n?.current)} style={dcStyle(("height:" + dcStr(v?.sideH) + "px;flex:none;border:0;border-radius:12px;display:flex;align-items:center;gap:12px;padding:0 10px;color:" + dcStr(n?.fg) + ";font-size:" + dcStr(v?.navSize) + "px;font-weight:" + dcStr(n?.weight) + ";background:" + dcStr(n?.bg) + ";text-align:start"))}><span style={dcStyle(("width:32px;height:32px;flex:none;border-radius:999px;background:" + dcStr(n?.ring) + ";color:" + dcStr(n?.ink) + ";display:flex;align-items:center;justify-content:center"))}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(n?.d) == null || (n?.d) === false ? undefined : (n?.d) === true ? '' : String(n?.d)} /></svg></span><span style={dcStyle("flex:1")}>{dcStr(n?.label)}</span></button></React.Fragment>))}</div><button className="side" onClick={(typeof (v?.toggleMenu) === 'function' ? (v?.toggleMenu) : undefined) as any} aria-haspopup="dialog" aria-expanded={(v?.menuStr) == null || (v?.menuStr) === false ? undefined : (v?.menuStr) === true ? '' : String(v?.menuStr)} style={dcStyle(("margin-top:" + dcStr(v?.userGap) + "px;height:56px;flex:none;border:0;border-top:1px solid #E9E1D5;border-radius:0 0 12px 12px;background:transparent;display:flex;align-items:center;gap:10px;padding:8px 6px 0;color:#162660;text-align:start"))}><span style={dcStyle(("width:38px;height:38px;flex:none;border-radius:999px;background:" + dcStr(v?.me?.bg) + ";color:" + dcStr(v?.me?.fg) + ";display:flex;align-items:center;justify-content:center;font-family:Outfit,sans-serif;font-size:13px;font-weight:700"))}>{dcStr(v?.me?.ini)}</span><span style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.3")}><span style={dcStyle("font-family:Outfit,sans-serif;font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(v?.me?.name)}</span><span style={dcStyle("font-family:Outfit,sans-serif;font-size:13px;color:#5B6585")}>{dcStr(v?.me?.role)}</span></span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6585" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.dots) == null || (v?.ic?.dots) === false ? undefined : (v?.ic?.dots) === true ? '' : String(v?.ic?.dots)} /></svg></button></nav></>) : null}{Boolean(v?.isTablet) ? (<><nav aria-label="Main" style={dcStyle("width:84px;flex:none;background:#FFFFFF;border-inline-end:1px solid #E9E1D5;display:flex;flex-direction:column;align-items:center;gap:2px;padding:12px 0 10px")}><svg role="img" aria-label="ZYRO Retail POS" width="44" height="44" viewBox="0 0 64 64" style={dcStyle("flex:none;display:block;margin-bottom:8px")}><rect width="64" height="64" rx="15" fill="#162660" /><circle cx="30" cy="35" r="16" fill="none" stroke="#FFFFFF" strokeWidth="9.5" strokeLinecap="round" strokeDasharray="76 24.5" transform="rotate(8 30 35)" /><circle cx="44.5" cy="21" r="6.6" fill="#D0E6FD" stroke="#162660" strokeWidth="1.6" /></svg>{(v?.railNav || []).map((n: any, $index: number) => (<React.Fragment key={$index}>{Boolean(n?.isLink) ? (<><a className="rail" href={dcHref(dcStr(n?.href))} style={dcStyle(("width:72px;height:56px;flex:none;border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:" + dcStr(n?.fgRail) + ";text-decoration:none;font-size:13px;font-weight:" + dcStr(n?.weight)))} onClick={dcLinkClick(dcStr(n?.href), undefined)}><span style={dcStyle(("width:32px;height:32px;border-radius:999px;background:" + dcStr(n?.ring) + ";color:" + dcStr(n?.ink) + ";display:flex;align-items:center;justify-content:center"))}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(n?.d) == null || (n?.d) === false ? undefined : (n?.d) === true ? '' : String(n?.d)} /></svg></span><span style={dcStyle("max-width:70px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(n?.short)}</span></a></>) : null}{Boolean(n?.isBtn) ? (<><button className="rail" onClick={(typeof (n?.go) === 'function' ? (n?.go) : undefined) as any} aria-current={(n?.current) == null || (n?.current) === false ? undefined : (n?.current) === true ? '' : String(n?.current)} style={dcStyle(("width:72px;height:56px;flex:none;border:0;border-radius:12px;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:" + dcStr(n?.fgRail) + ";font-size:13px;font-weight:" + dcStr(n?.weight) + ";position:relative"))}><span style={dcStyle(("width:32px;height:32px;border-radius:999px;background:" + dcStr(n?.ring) + ";color:" + dcStr(n?.ink) + ";display:flex;align-items:center;justify-content:center"))}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(n?.d) == null || (n?.d) === false ? undefined : (n?.d) === true ? '' : String(n?.d)} /></svg></span><span style={dcStyle("max-width:70px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(n?.short)}</span>{Boolean(n?.hasBadge) ? (<><span className="num" style={dcStyle("position:absolute;top:2px;right:10px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#162660;color:#FFFFFF;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 2px #162660")}>{dcStr(n?.badge)}</span></>) : null}</button></>) : null}</React.Fragment>))}<div style={dcStyle("flex:1")}></div><button className="rail" onClick={(typeof (v?.toggleMenu) === 'function' ? (v?.toggleMenu) : undefined) as any} aria-haspopup="dialog" aria-label={("Staff menu · " + dcStr(v?.me?.name))} style={dcStyle("width:72px;flex:none;border:0;border-radius:12px;background:transparent;padding:6px 0;display:flex;flex-direction:column;align-items:center;gap:4px;color:#454F70;font-size:13px;font-weight:600")}><span style={dcStyle(("width:38px;height:38px;border-radius:999px;background:" + dcStr(v?.me?.bg) + ";color:" + dcStr(v?.me?.fg) + ";display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700"))}>{dcStr(v?.me?.ini)}</span></button></nav></>) : null}<div style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column")}>{Boolean(v?.hasTopbar) ? (<><header style={dcStyle(("height:" + dcStr(v?.topH) + "px;flex:none;display:flex;align-items:center;gap:12px;padding:0 " + dcStr(v?.padX) + "px;border-bottom:1px solid #E9E1D5;background:#F8F2E9"))}><div className="field" style={dcStyle(("flex:1;max-width:" + dcStr(v?.searchMax) + "px;min-width:0;height:44px;display:flex;align-items:center;gap:8px;background:#ffffff;border:1px solid #D9CFC0;border-radius:12px;padding:0 12px"))}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5B6585" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.search) == null || (v?.ic?.search) === false ? undefined : (v?.ic?.search) === true ? '' : String(v?.ic?.search)} /></svg><label htmlFor="app-q" className="sr">{"Search"}</label><input id="app-q" type="search" role="combobox" aria-expanded={(v?.qOpenStr) == null || (v?.qOpenStr) === false ? undefined : (v?.qOpenStr) === true ? '' : String(v?.qOpenStr)} aria-controls="app-q-list" autoComplete="off" value={dcStr(v?.q)} onChange={(typeof (v?.onQ) === 'function' ? (v?.onQ) : undefined) as any} placeholder={(v?.searchPh) == null || (v?.searchPh) === false ? undefined : (v?.searchPh) === true ? '' : String(v?.searchPh)} style={dcStyle("flex:1;min-width:0;border:0;outline:0;background:transparent;font-family:inherit;font-size:16px")} />{Boolean(v?.qOpen) ? (<><button onClick={(typeof (v?.clearQ) === 'function' ? (v?.clearQ) : undefined) as any} aria-label="Clear search" style={dcStyle("width:32px;height:32px;margin-right:-6px;border:0;border-radius:999px;background:#F6F0E7;display:flex;align-items:center;justify-content:center")}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#454F70" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d={(v?.ic?.x) == null || (v?.ic?.x) === false ? undefined : (v?.ic?.x) === true ? '' : String(v?.ic?.x)} /></svg></button></>) : null}</div><div style={dcStyle("flex:1")}></div><span role="status" aria-label="All sales synced" style={dcStyle("height:32px;flex:none;display:inline-flex;align-items:center;gap:6px;padding:0 10px;border-radius:999px;background:#E8F6EE;color:#14532D;font-family:Outfit,sans-serif;font-size:13px;font-weight:600;white-space:nowrap")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.cloud) == null || (v?.ic?.cloud) === false ? undefined : (v?.ic?.cloud) === true ? '' : String(v?.ic?.cloud)} /></svg>{"Synced"}</span>{Boolean(v?.isOwner) ? (<><button onClick={(typeof (v?.goHome) === 'function' ? (v?.goHome) : undefined) as any} aria-label={(v?.bellAria) == null || (v?.bellAria) === false ? undefined : (v?.bellAria) === true ? '' : String(v?.bellAria)} style={dcStyle("width:44px;height:44px;flex:none;border:0;border-radius:999px;background:#ffffff;box-shadow:inset 0 0 0 1px #E9E1D5;display:flex;align-items:center;justify-content:center;position:relative")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#162660" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.bell) == null || (v?.ic?.bell) === false ? undefined : (v?.ic?.bell) === true ? '' : String(v?.ic?.bell)} /></svg>{Boolean(v?.hasPending) ? (<><span className="num" style={dcStyle("position:absolute;top:-2px;right:-2px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#162660;color:#FFFFFF;font-family:Outfit,sans-serif;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 2px #F8F2E9")}>{dcStr(v?.pending)}</span></>) : null}</button></>) : null}</header></>) : null}{Boolean(v?.showPhoneHeader) ? (<><header style={dcStyle("height:56px;flex:none;display:flex;align-items:center;gap:8px;padding:0 8px 0 12px;background:#162660;color:#ffffff")}><svg role="img" aria-label="ZYRO Retail POS" width="34" height="34" viewBox="0 0 64 64" style={dcStyle("flex:none;display:block;")}><rect width="64" height="64" rx="15" fill="#162660" /><circle cx="30" cy="35" r="16" fill="none" stroke="#FFFFFF" strokeWidth="9.5" strokeLinecap="round" strokeDasharray="76 24.5" transform="rotate(8 30 35)" /><circle cx="44.5" cy="21" r="6.6" fill="#D0E6FD" stroke="#162660" strokeWidth="1.6" /></svg><button onClick={(typeof (v?.toggleBranch) === 'function' ? (v?.toggleBranch) : undefined) as any} aria-haspopup="dialog" style={dcStyle("flex:1;min-width:0;height:44px;border:0;background:transparent;color:#ffffff;display:flex;align-items:center;gap:4px;padding:0 4px;text-align:start")}><span style={dcStyle("min-width:0;display:flex;flex-direction:column;line-height:1.25")}><span style={dcStyle("font-family:Outfit,sans-serif;font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(v?.shopName)}</span><span style={dcStyle("font-family:Outfit,sans-serif;font-size:12px;color:#A9BCE0")}>{dcStr(v?.activeBranch) + " · synced"}</span></span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#A9BCE0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.down) == null || (v?.ic?.down) === false ? undefined : (v?.ic?.down) === true ? '' : String(v?.ic?.down)} /></svg></button>{Boolean(v?.isOwner) ? (<><button onClick={(typeof (v?.goHome) === 'function' ? (v?.goHome) : undefined) as any} aria-label={(v?.bellAria) == null || (v?.bellAria) === false ? undefined : (v?.bellAria) === true ? '' : String(v?.bellAria)} style={dcStyle("width:44px;height:44px;flex:none;border:0;border-radius:999px;background:rgba(255,255,255,.08);display:flex;align-items:center;justify-content:center;position:relative")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.bell) == null || (v?.ic?.bell) === false ? undefined : (v?.ic?.bell) === true ? '' : String(v?.ic?.bell)} /></svg>{Boolean(v?.hasPending) ? (<><span className="num" style={dcStyle("position:absolute;top:0;right:0;min-width:18px;height:18px;padding:0 4px;border-radius:999px;background:#D0E6FD;color:#162660;font-family:Outfit,sans-serif;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center")}>{dcStr(v?.pending)}</span></>) : null}</button></>) : null}<button onClick={(typeof (v?.toggleMenu) === 'function' ? (v?.toggleMenu) : undefined) as any} aria-haspopup="dialog" aria-label={("Staff menu · " + dcStr(v?.me?.name))} style={dcStyle("width:44px;height:44px;flex:none;border:0;border-radius:999px;background:transparent;display:flex;align-items:center;justify-content:center")}><span style={dcStyle(("width:34px;height:34px;border-radius:999px;background:" + dcStr(v?.me?.bg) + ";color:" + dcStr(v?.me?.fg) + ";display:flex;align-items:center;justify-content:center;font-family:Outfit,sans-serif;font-size:13px;font-weight:700"))}>{dcStr(v?.me?.ini)}</span></button></header></>) : null}{Boolean(v?.langNote) ? (<><div role="note" style={dcStyle("min-height:34px;flex:none;display:flex;align-items:center;justify-content:center;gap:8px;padding:4px 12px;background:#EAF2FD;color:#24398A;font-size:13px;font-weight:600;text-align:center")}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={dcStyle("flex:none")}><path d={(v?.ic?.globe) == null || (v?.ic?.globe) === false ? undefined : (v?.ic?.globe) === true ? '' : String(v?.ic?.globe)} /></svg>{"Menus, the register and first-run setup are translated · other pages stay English until the native-reader review"}</div></>) : null}<div dir="ltr" style={dcStyle("flex:1;min-height:0;position:relative;font-family:Outfit,'Segoe UI',Roboto,system-ui,sans-serif")}>{Boolean(v?.isOwner) ? (<><div style={dcStyle(("position:absolute;inset:0;display:" + dcStr(v?.homeDisp)))}><OwnerHome shop={v?.shopName} kit={v?.kitSel} size={v?.homeSize} w={v?.CW} h={v?.CH} paid={v?.paidMap} purch={v?.purch} onPurch={v?.onPurch} onNavigate={v?.onNav} onCount={v?.onCount} /></div></>) : null}{Boolean(v?.showCashierHome) ? (<><CashierHome kit={v?.kitSel} size={v?.homeSize} w={v?.CW} h={v?.CH} paid={v?.paidMap} prints={v?.printMap} onNavigate={v?.onNav} /></>) : null}{Boolean(v?.showSell) ? (<div className="zyro-sec-scope" style={{ position: 'absolute', inset: 0 }}><Main layout={v?.sellLayout} w={v?.CW} h={v?.CH} lang={v?.appLang} authUser={this.props?.authUser} onNavigate={v?.onNav} /></div>) : null}{Boolean(v?.showBills) ? (<div className="zyro-sec-scope" style={{ position: 'absolute', inset: 0 }}><BillBook kit="shoes" role={v?.roleBB} size={v?.homeSize} w={v?.CW} h={v?.CH} bill={v?.billSel} paid={v?.paidMap} prints={v?.printMap} onRefundPaid={v?.onRefundPaid} onPrint={v?.onPrint} onNavigate={v?.onNav} /></div>) : null}{Boolean(v?.showLabels) ? (<div className="zyro-sec-scope df-settings" style={{ position: 'absolute', inset: 0 }}><div style={{ maxWidth: 960, marginInline: 'auto' }}><SetPrinter key="labels" initialTab="labels" size={v?.homeSize} onToast={v?.onSectionToast} onNavigate={v?.onNav} /></div></div>) : null}{Boolean(v?.showPrinters) ? (<div className="zyro-sec-scope df-settings" style={{ position: 'absolute', inset: 0 }}><div style={{ maxWidth: 960, marginInline: 'auto' }}><SetPrinter key="printers" initialTab="hardware" size={v?.homeSize} onToast={v?.onSectionToast} onNavigate={v?.onNav} /></div></div>) : null}{Boolean(v?.showPrinter) ? (<><Printer role={v?.roleBB} size={v?.homeSize} w={v?.CW} h={v?.CH} job={v?.jobSel} prints={v?.printMap} onPrint={v?.onPrint} /></>) : null}{Boolean(v?.showKhata) ? (<><Khata role={v?.roleBB} size={v?.homeSize} w={v?.CW} h={v?.CH} cust={v?.custSel} paid={v?.paidMap} onRefundPaid={v?.onRefundPaid} /></>) : null}{Boolean(v?.showStockHome) ? (<><StockHome size={v?.homeSize} w={v?.CW} h={v?.CH} onNavigate={v?.onNav} /></>) : null}{Boolean(v?.showAddStock) ? (<div className="zyro-sec-scope" style={{ position: 'absolute', inset: 0 }}><AddStock size={v?.homeSize} w={v?.CW} h={v?.CH} demo={v?.asdemoSel} authUser={this.props?.authUser} onNavigate={v?.onNav} /></div>) : null}{Boolean(v?.showStock) ? (<div className="zyro-sec-scope" style={{ position: 'absolute', inset: 0 }}><Stock role={v?.role} size={v?.homeSize} w={v?.CW} h={v?.CH} item={v?.itemSel} start={v?.startSel} onNavigate={v?.onNav} /></div>) : null}{Boolean(v?.showInv) ? (<div className="zyro-sec-scope" style={{ position: 'absolute', inset: 0 }}><Inventory kit={v?.stockKit} demo={v?.sdemoSel} role={v?.roleInv} w={v?.CW} h={v?.CH} authUser={this.props?.authUser} onNavigate={v?.onNav} /></div>) : null}{Boolean(v?.showAddItem) ? (<div className="zyro-sec-scope" style={{ position: 'absolute', inset: 0 }}><ItemEditor kit="shoes" demo={v?.idemoSel} role={v?.roleIE} w={v?.CW} h={v?.CH} authUser={this.props?.authUser} onNavigate={v?.onNav} /></div>) : null}{Boolean(v?.showCats) ? (<><Categories kit={v?.kitSel} demo={v?.cdemoSel} w={v?.CW} h={v?.CH} authUser={this.props?.authUser} onNavigate={v?.onNav} /></>) : null}{Boolean(v?.showPurch) ? (<><Purchasing role={v?.rolePU} size={v?.homeSize} w={v?.CW} h={v?.CH} po={v?.poSel} purch={v?.purch} onPurch={v?.onPurch} /></>) : null}{Boolean(v?.showCash) ? (<><Cash size={v?.homeSize} w={v?.CW} h={v?.CH} paid={v?.paidMap} /></>) : null}{Boolean(v?.showExp) ? (<><Expenses size={v?.homeSize} w={v?.CW} h={v?.CH} purch={v?.purch} onPurch={v?.onPurch} /></>) : null}{Boolean(v?.showStaff) ? (<><Staff size={v?.homeSize} w={v?.CW} h={v?.CH} purch={v?.purch} onPurch={v?.onPurch} /></>) : null}{Boolean(v?.showReports) ? (<><Reports size={v?.homeSize} w={v?.CW} h={v?.CH} tab={v?.rtab} purch={v?.purch} pending={v?.pending} /></>) : null}{Boolean(v?.showOrders) ? (<><Orders role={v?.role} size={v?.homeSize} w={v?.CW} h={v?.CH} tab={v?.otab} /></>) : null}{Boolean(v?.showChats) ? (<><Chats size={v?.homeSize} w={v?.CW} h={v?.CH} role={v?.role} tab={v?.chTab} demo={v?.chDemo} /></>) : null}{Boolean(v?.showCouriers) ? (<><Couriers size={v?.homeSize} w={v?.CW} h={v?.CH} tab={v?.coTab} demo={v?.coDemo} onNavigate={v?.onNav} /></>) : null}{Boolean(v?.showSettings) ? (<><Settings size={v?.homeSize} w={v?.CW} h={v?.CH} section={v?.setSec} sub={v?.setSub} demo={v?.setDemo} lang={v?.appLang} onLang={v?.onLang} onNavigate={v?.onNav} /></>) : null}{Boolean(v?.noAccess) ? (<><div style={dcStyle(("position:absolute;inset:0;overflow:auto;padding:" + dcStr(v?.phPad) + "px " + dcStr(v?.padX) + "px 28px;display:flex;flex-direction:column;gap:16px"))}><div style={dcStyle("display:flex;flex-direction:column;gap:4px")}><span style={dcStyle("font-size:13px;font-weight:600;color:#5B6585")}>{(dcStr(v?.shopName) + " · " + dcStr(v?.activeBranch))}</span><h1 style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:26px;font-weight:700")}>{dcStr(v?.na?.title)}</h1></div><div role="status" style={dcStyle("max-width:560px;border-radius:18px;background:#ffffff;border:1px solid #E9E1D5;padding:20px;display:flex;flex-direction:column;gap:12px")}><span style={dcStyle("width:52px;height:52px;border-radius:999px;background:#EAF2FD;color:#24398A;display:flex;align-items:center;justify-content:center")}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.lock) == null || (v?.ic?.lock) === false ? undefined : (v?.ic?.lock) === true ? '' : String(v?.ic?.lock)} /></svg></span><span style={dcStyle("font-size:17px;font-weight:700")}>{dcStr(v?.na?.headline)}</span><span style={dcStyle("font-size:15px;line-height:1.5;color:#454F70")}>{dcStr(v?.na?.body)}</span><button className="bk" onClick={(typeof (v?.goHomeNA) === 'function' ? (v?.goHomeNA) : undefined) as any} style={dcStyle("align-self:flex-start;height:48px;padding:0 18px;border:0;border-radius:12px;background:#162660;color:#ffffff;font-size:15px;font-weight:700")}>{"Back to Home"}</button></div></div></>) : null}{Boolean(v?.showPlaceholder) ? (<><div style={dcStyle(("position:absolute;inset:0;overflow:auto;padding:" + dcStr(v?.phPad) + "px " + dcStr(v?.padX) + "px 28px;display:flex;flex-direction:column;gap:16px"))}><div style={dcStyle("display:flex;flex-direction:column;gap:4px")}><span style={dcStyle("font-size:13px;font-weight:600;color:#5B6585")}>{dcStr(v?.ph?.eyebrow)}</span><h1 style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:26px;font-weight:700")}>{dcStr(v?.ph?.title)}</h1></div><div style={dcStyle("border-radius:18px;background:#ffffff;border:1px dashed #C8BCAA;padding:16px 18px;display:flex;align-items:center;gap:14px")}><span style={dcStyle("width:52px;height:52px;flex:none;border-radius:999px;background:#F6F0E7;color:#162660;display:flex;align-items:center;justify-content:center")}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ph?.d) == null || (v?.ph?.d) === false ? undefined : (v?.ph?.d) === true ? '' : String(v?.ph?.d)} /></svg></span><span style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;gap:3px")}><span style={dcStyle("font-size:17px;font-weight:600")}>{dcStr(v?.ph?.headline)}</span><span style={dcStyle("font-size:13px;line-height:1.5;color:#5B6585")}>{dcStr(v?.ph?.body)}</span></span><span style={dcStyle("height:28px;flex:none;padding:0 10px;border-radius:999px;background:#EEF5FE;color:#7A5320;font-size:13px;font-weight:700;display:inline-flex;align-items:center")}>{dcStr(v?.ph?.ms)}</span></div><div style={dcStyle(("display:grid;grid-template-columns:repeat(" + dcStr(v?.phCols) + ",minmax(0,1fr));gap:10px"))}>{(v?.ph?.screens || []).map((sc: any, $index: number) => (<React.Fragment key={$index}><div style={dcStyle("min-height:64px;display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:14px;background:#ffffff;border:1px solid #E9E1D5")}><span style={dcStyle(("width:12px;height:12px;flex:none;border-radius:999px;background:" + dcStr(sc?.dot) + ";box-shadow:inset 0 0 0 1.5px " + dcStr(sc?.ring)))}></span><span style={dcStyle("flex:1;min-width:0;font-size:15px;font-weight:600")}>{dcStr(sc?.name)}</span>{Boolean(sc?.drawn) ? (<><a href={dcHref(dcStr(sc?.href))} style={dcStyle("font-size:13px;font-weight:600;text-decoration:none;white-space:nowrap")} onClick={dcLinkClick(dcStr(sc?.href), undefined)}>{"Open board"}</a></>) : null}{Boolean(sc?.todo) ? (<><span style={dcStyle("font-size:13px;color:#5B6585;white-space:nowrap")}>{"To design"}</span></>) : null}</div></React.Fragment>))}</div></div></>) : null}</div>{Boolean(v?.isPhone) ? (<><nav aria-label="Main" style={dcStyle("height:64px;flex:none;display:flex;background:#ffffff;border-top:1px solid #E9E1D5")}>{(v?.tabs || []).map((t: any, $index: number) => (<React.Fragment key={$index}>{Boolean(t?.isLink) ? (<><a className="tab" href={dcHref(dcStr(t?.href))} style={dcStyle(("flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:" + dcStr(t?.fgTab) + ";text-decoration:none;font-size:12px;font-weight:" + dcStr(t?.weight)))} onClick={dcLinkClick(dcStr(t?.href), undefined)}><span style={dcStyle(("width:32px;height:32px;border-radius:999px;background:" + dcStr(t?.tabRing) + ";color:" + dcStr(t?.tabInk) + ";display:flex;align-items:center;justify-content:center"))}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(t?.d) == null || (t?.d) === false ? undefined : (t?.d) === true ? '' : String(t?.d)} /></svg></span>{dcStr(t?.label)}</a></>) : null}{Boolean(t?.isBtn) ? (<><button className="tab" onClick={(typeof (t?.go) === 'function' ? (t?.go) : undefined) as any} aria-current={(t?.current) == null || (t?.current) === false ? undefined : (t?.current) === true ? '' : String(t?.current)} style={dcStyle(("flex:1;border:0;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:" + dcStr(t?.fgTab) + ";font-size:12px;font-weight:" + dcStr(t?.weight)))}><span style={dcStyle(("width:32px;height:32px;border-radius:999px;background:" + dcStr(t?.tabRing) + ";color:" + dcStr(t?.tabInk) + ";display:flex;align-items:center;justify-content:center"))}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(t?.d) == null || (t?.d) === false ? undefined : (t?.d) === true ? '' : String(t?.d)} /></svg></span>{dcStr(t?.label)}</button></>) : null}</React.Fragment>))}</nav></>) : null}</div>{Boolean(v?.qOpen) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:35")}><button aria-label="Close search" tabIndex={-1} onClick={(typeof (v?.clearQ) === 'function' ? (v?.clearQ) : undefined) as any} style={dcStyle("position:absolute;inset:0;border:0;background:transparent")}></button><div id="app-q-list" role="listbox" aria-label="Search results" style={dcStyle(("position:absolute;" + dcStr(v?.qPos) + ";width:" + dcStr(v?.qW) + ";max-height:" + dcStr(v?.qMaxH) + "px;overflow:auto;background:#ffffff;border:1px solid #E9E1D5;border-radius:16px;box-shadow:0 18px 48px rgba(12,20,50,.22);padding:8px;animation:zup .15s ease-out;font-family:Outfit,sans-serif"))}>{(v?.qGroups || []).map((g: any, $index: number) => (<React.Fragment key={$index}><div style={dcStyle("padding:8px 10px 4px;font-size:13px;font-weight:600;color:#5B6585")}>{dcStr(g?.title)}</div>{(g?.rows || []).map((r: any, $index: number) => (<React.Fragment key={$index}>{Boolean(r?.isLink) ? (<><a className="row" role="option" href={dcHref(dcStr(r?.href))} style={dcStyle("min-height:52px;display:flex;align-items:center;gap:12px;padding:6px 10px;border-radius:12px;color:#162660;text-decoration:none")} onClick={dcLinkClick(dcStr(r?.href), undefined)}><span style={dcStyle("width:36px;height:36px;flex:none;border-radius:999px;background:#F6F0E7;color:#162660;display:flex;align-items:center;justify-content:center")}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(r?.d) == null || (r?.d) === false ? undefined : (r?.d) === true ? '' : String(r?.d)} /></svg></span><span style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;gap:1px")}><span style={dcStyle("font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(r?.title)}</span><span style={dcStyle("font-size:13px;color:#5B6585")}>{dcStr(r?.sub)}</span></span><span className="num" style={dcStyle("font-size:15px;font-weight:600")}>{dcStr(r?.right)}</span></a></>) : null}{Boolean(r?.isBtn) ? (<><button className="row" role="option" onClick={(typeof (r?.go) === 'function' ? (r?.go) : undefined) as any} style={dcStyle("width:100%;min-height:52px;display:flex;align-items:center;gap:12px;padding:6px 10px;border:0;border-radius:12px;background:#ffffff;text-align:left")}><span style={dcStyle("width:36px;height:36px;flex:none;border-radius:999px;background:#F6F0E7;color:#162660;display:flex;align-items:center;justify-content:center")}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(r?.d) == null || (r?.d) === false ? undefined : (r?.d) === true ? '' : String(r?.d)} /></svg></span><span style={dcStyle("flex:1;min-width:0;display:flex;flex-direction:column;gap:1px")}><span style={dcStyle("font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis")}>{dcStr(r?.title)}</span><span style={dcStyle("font-size:13px;color:#5B6585")}>{dcStr(r?.sub)}</span></span><span className="num" style={dcStyle("font-size:15px;font-weight:600")}>{dcStr(r?.right)}</span></button></>) : null}</React.Fragment>))}</React.Fragment>))}{Boolean(v?.qNone) ? (<><div style={dcStyle("padding:18px 12px;display:flex;flex-direction:column;gap:4px")}><span style={dcStyle("font-size:15px;font-weight:600")}>{("No matches for “" + dcStr(v?.q) + "”")}</span><span style={dcStyle("font-size:13px;color:#5B6585")}>{"Try an item name, code, customer phone or bill number."}</span></div></>) : null}</div></div></>) : null}{Boolean(v?.menuOpen) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:40")}><button aria-label="Close menu" tabIndex={-1} onClick={(typeof (v?.closeAll) === 'function' ? (v?.closeAll) : undefined) as any} style={dcStyle("position:absolute;inset:0;border:0;background:rgba(12,20,50,.16)")}></button><div role="dialog" aria-label="Staff menu" style={dcStyle(("position:absolute;" + dcStr(v?.menuPos) + ";width:" + dcStr(v?.menuW) + ";max-height:calc(100dvh - 80px);overflow-y:auto;background:#ffffff;border:1px solid #E9E1D5;border-radius:18px;box-shadow:0 18px 48px rgba(12,20,50,.22);padding:8px;display:flex;flex-direction:column;animation:zup .2s ease-out;font-family:Outfit,sans-serif"))}><div style={dcStyle("display:flex;align-items:center;gap:12px;padding:10px 10px 12px")}><span style={dcStyle(("width:44px;height:44px;flex:none;border-radius:999px;background:" + dcStr(v?.me?.bg) + ";color:" + dcStr(v?.me?.fg) + ";display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:700"))}>{dcStr(v?.me?.ini)}</span><span style={dcStyle("display:flex;flex-direction:column;gap:2px;min-width:0")}><span style={dcStyle("font-size:15px;font-weight:700")}>{dcStr(v?.me?.name)}</span><span style={dcStyle("font-size:13px;color:#5B6585")}>{(dcStr(v?.me?.role) + " · " + dcStr(v?.activeBranch))}</span></span></div><div style={dcStyle("height:1px;background:#F6F0E7;margin:0 6px")}></div><div style={dcStyle("padding:10px 10px 4px;display:flex;flex-direction:column;gap:8px")}><span style={dcStyle("font-size:13px;font-weight:600;color:#454F70")}>{"Role view"}</span><div role="group" aria-label="Role view" style={dcStyle("display:flex;gap:2px;padding:3px;border-radius:12px;background:#ECE4D8")}>{(v?.roles || []).map((rl: any, $index: number) => (<React.Fragment key={$index}><button aria-pressed={(rl?.on) == null || (rl?.on) === false ? undefined : (rl?.on) === true ? '' : String(rl?.on)} onClick={(typeof (rl?.pick) === 'function' ? (rl?.pick) : undefined) as any} style={dcStyle(("flex:1;height:38px;border:0;border-radius:9px;background:" + dcStr(rl?.bg) + ";color:" + dcStr(rl?.fg) + ";font-size:14px;font-weight:600;box-shadow:" + dcStr(rl?.sh)))}>{dcStr(rl?.label)}</button></React.Fragment>))}</div></div><div style={dcStyle("padding:10px 10px 8px;display:flex;flex-direction:column;gap:8px")}><span style={dcStyle("font-size:13px;font-weight:600;color:#454F70")}>{"Language"}</span><div role="group" aria-label="Language" style={dcStyle("display:flex;gap:2px;padding:3px;border-radius:12px;background:#ECE4D8")}>{(v?.langs || []).map((lg: any, $index: number) => (<React.Fragment key={$index}><button aria-pressed={(lg?.on) == null || (lg?.on) === false ? undefined : (lg?.on) === true ? '' : String(lg?.on)} onClick={(typeof (lg?.pick) === 'function' ? (lg?.pick) : undefined) as any} lang={(lg?.code) == null || (lg?.code) === false ? undefined : (lg?.code) === true ? '' : String(lg?.code)} style={dcStyle(("flex:1;height:40px;border:0;border-radius:9px;background:" + dcStr(lg?.bg) + ";color:" + dcStr(lg?.fg) + ";font-family:" + dcStr(lg?.font) + ";font-size:" + dcStr(lg?.size) + "px;font-weight:600;box-shadow:" + dcStr(lg?.sh)))}>{dcStr(lg?.label)}</button></React.Fragment>))}</div></div><a className="row" href={dcHref(dcStr("SignIn.dc.html"))} style={dcStyle("height:52px;display:flex;align-items:center;gap:12px;padding:0 10px;border-radius:12px;color:#162660;text-decoration:none;font-size:15px;font-weight:600")} onClick={dcLinkClick(dcStr("SignIn.dc.html"), undefined)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#454F70" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.users) == null || (v?.ic?.users) === false ? undefined : (v?.ic?.users) === true ? '' : String(v?.ic?.users)} /></svg>{"Switch staff"}</a><button className="row" onClick={(typeof (v?.openBranch) === 'function' ? (v?.openBranch) : undefined) as any} style={dcStyle("height:52px;display:flex;align-items:center;gap:12px;padding:0 10px;border:0;border-radius:12px;background:transparent;text-align:left;font-size:15px;font-weight:600")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#454F70" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.store) == null || (v?.ic?.store) === false ? undefined : (v?.ic?.store) === true ? '' : String(v?.ic?.store)} /></svg>{"Switch branch"}</button><button type="button" className="row" onClick={(typeof (v?.signOut) === 'function' ? (v?.signOut) : undefined) as any} style={dcStyle("width:100%;height:52px;display:flex;align-items:center;gap:12px;padding:0 10px;border:0;border-radius:12px;background:transparent;color:#B42318;text-align:left;font-size:15px;font-weight:600")}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.logout) == null || (v?.ic?.logout) === false ? undefined : (v?.ic?.logout) === true ? '' : String(v?.ic?.logout)} /></svg>{"Sign out"}</button></div></div></>) : null}{Boolean(v?.branchOpen) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:40")}><button aria-label="Close branches" tabIndex={-1} onClick={(typeof (v?.closeAll) === 'function' ? (v?.closeAll) : undefined) as any} style={dcStyle("position:absolute;inset:0;border:0;background:rgba(12,20,50,.16)")}></button><div role="dialog" aria-labelledby="br-t" style={dcStyle(("position:absolute;" + dcStr(v?.branchPos) + ";width:" + dcStr(v?.menuW) + ";background:#ffffff;border:1px solid #E9E1D5;border-radius:18px;box-shadow:0 18px 48px rgba(12,20,50,.22);padding:14px;display:flex;flex-direction:column;gap:8px;animation:zup .2s ease-out;font-family:Outfit,sans-serif"))}><span id="br-t" style={dcStyle("font-size:13px;font-weight:600;color:#454F70;padding:0 4px")}>{"Your branches"}</span>{(v?.branches || []).map((b: any, $index: number) => (<React.Fragment key={$index}><button className="opt" onClick={(typeof (b?.pick) === 'function' ? (b?.pick) : undefined) as any} aria-current={(b?.current) == null || (b?.current) === false ? undefined : (b?.current) === true ? '' : String(b?.current)} style={dcStyle(("min-height:56px;display:flex;align-items:center;gap:12px;padding:8px 12px;border:" + dcStr(b?.border) + ";border-radius:14px;background:" + dcStr(b?.bg) + ";text-align:left"))}><span style={dcStyle(("width:36px;height:36px;flex:none;border-radius:999px;background:" + dcStr(b?.ring) + ";color:#162660;display:flex;align-items:center;justify-content:center"))}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.store) == null || (v?.ic?.store) === false ? undefined : (v?.ic?.store) === true ? '' : String(v?.ic?.store)} /></svg></span><span style={dcStyle("flex:1;display:flex;flex-direction:column;gap:1px")}><span style={dcStyle("font-size:15px;font-weight:600")}>{dcStr(b?.name)}</span><span style={dcStyle("font-size:13px;color:#5B6585")}>{dcStr(b?.sub)}</span></span></button></React.Fragment>))}<span style={dcStyle("padding:2px 4px 0;font-size:13px;line-height:1.5;color:#5B6585")}>{"Switching signs you in again, so one branch’s totals never mix with another’s."}</span></div></div></>) : null}{Boolean(v?.switchOpen) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:45;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(12,20,50,.45);animation:zfade .15s ease-out")}><div role="dialog" aria-modal="true" aria-labelledby="sw-t" style={dcStyle("width:440px;max-width:100%;background:#ffffff;border-radius:20px;box-shadow:0 18px 48px rgba(12,20,50,.3);padding:22px;display:flex;flex-direction:column;gap:14px;font-family:Outfit,sans-serif;animation:zsheet .2s ease-out")}><span style={dcStyle("width:48px;height:48px;border-radius:999px;background:#F6F0E7;color:#162660;display:flex;align-items:center;justify-content:center")}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(v?.ic?.store) == null || (v?.ic?.store) === false ? undefined : (v?.ic?.store) === true ? '' : String(v?.ic?.store)} /></svg></span><div style={dcStyle("display:flex;flex-direction:column;gap:4px")}><h2 id="sw-t" style={dcStyle("margin:0;font-family:Outfit,sans-serif;font-size:22px;font-weight:700")}>{("Switch to " + dcStr(v?.switchName) + "?")}</h2><span style={dcStyle("font-size:15px;line-height:1.55;color:#454F70")}>{"You’ll sign in again for that branch. Each branch keeps its own sales, cash and stock, so totals never mix."}</span></div><div style={dcStyle("display:flex;gap:10px")}><button className="bs" onClick={(typeof (v?.cancelSwitch) === 'function' ? (v?.cancelSwitch) : undefined) as any} style={dcStyle("flex:1;height:52px;border:1px solid #D9CFC0;border-radius:14px;background:#ffffff;font-size:15px;font-weight:600")}>{"Stay here"}</button><a className="bk" href={dcHref(dcStr("SignInOwnerDHA.dc.html"))} style={dcStyle("flex:1.3;height:52px;border-radius:14px;background:#162660;color:#ffffff;text-decoration:none;font-size:16px;font-weight:700;display:flex;align-items:center;justify-content:center")} onClick={dcLinkClick(dcStr("SignInOwnerDHA.dc.html"), undefined)}>{("Sign in to " + dcStr(v?.switchName))}</a></div></div></div></>) : null}{Boolean(v?.moreOpen) ? (<><div style={dcStyle("position:absolute;inset:0;z-index:40;display:flex;flex-direction:column;justify-content:flex-end")}><button aria-label="Close more" tabIndex={-1} onClick={(typeof (v?.closeAll) === 'function' ? (v?.closeAll) : undefined) as any} style={dcStyle(("position:absolute;inset:0;border:0;background:" + dcStr(v?.moreScrim)))}></button><div role="dialog" aria-label={(v?.moreLabel) == null || (v?.moreLabel) === false ? undefined : (v?.moreLabel) === true ? '' : String(v?.moreLabel)} style={dcStyle((dcStr(v?.moreBox) + ";background:#ffffff;display:flex;flex-direction:column;gap:12px;animation:zup .25s ease-out"))}>{Boolean(v?.isPhone) ? (<><span aria-hidden="true" style={dcStyle("align-self:center;width:40px;height:4px;border-radius:999px;background:#D9CFC0")}></span></>) : null}<span style={dcStyle("font-size:13px;font-weight:600;color:#454F70")}>{dcStr(v?.moreLabel)}</span><div style={dcStyle(("display:grid;grid-template-columns:repeat(" + dcStr(v?.moreCols) + ",minmax(0,1fr));gap:8px"))}>{(v?.moreItems || []).map((m: any, $index: number) => (<React.Fragment key={$index}><button className="opt" onClick={(typeof (m?.go) === 'function' ? (m?.go) : undefined) as any} style={dcStyle("min-height:84px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;border:1px solid #E9E1D5;border-radius:16px;background:#ffffff;font-size:13px;font-weight:600")}><span style={dcStyle("width:40px;height:40px;border-radius:999px;background:#F6F0E7;color:#162660;display:flex;align-items:center;justify-content:center")}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={(m?.d) == null || (m?.d) === false ? undefined : (m?.d) === true ? '' : String(m?.d)} /></svg></span>{(dcStr(m?.label) + "\n")}</button></React.Fragment>))}</div></div></div></>) : null}</div>
        <SectionHelpers activePage={v?.activePage} />
        {Boolean(v?.sectionToastOn) ? (<div role="status" style={{ position: 'fixed', left: 16, right: 16, bottom: 20, zIndex: 60, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}><span style={{ minHeight: 46, display: 'inline-flex', alignItems: 'center', gap: 10, padding: '8px 16px', borderRadius: 14, background: '#162660', color: '#ffffff', fontSize: 14, fontWeight: 600, boxShadow: '0 12px 28px rgba(12,20,50,.28)' }}>{dcStr(v?.sectionToastText)}</span></div>) : null}
      </>
    );
  }
}
