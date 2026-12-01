// @ts-nocheck
'use client';

import React from 'react';
import { dcStyle, dcStr, dcLinkClick, dcHref } from '@/lib/dcRuntime';
import {
  COPY,
  ICONS,
  NAV,
  ROLE_NAME,
  SET,
  keepSync,
  ledgerAdd,
  openBoard,
  setSectionNavigator,
  tr,
} from '@/lib/common';
import {
  defaultActivePageForRole,
  isActivePageId,
} from '@/lib/activeModules';
import AddStock from '@/components/inventory/AddStock';
import BillBook from '@/components/pos/BillBook';
import Categories from '@/components/inventory/Categories';
import Inventory from '@/components/inventory/Inventory';
import ItemEditor from '@/components/inventory/ItemEditor';
import LabelsWorkspace from '@/components/pos/LabelsWorkspace';
import Main from '@/components/dashboard/Main';
import PrintersWorkspace from '@/components/pos/PrintersWorkspace';
import SectionHelpers from '@/components/pos/SectionHelpers';

const DEFAULT_PROPS: Record<string, any> = {
  asdemo: '',
  subtab: '',
  pdemo: '',
  setsec: '',
  setsub: '',
  setdemo: '',
  role: 'owner',
  layout: 'desk',
  w: 0,
  h: 0,
  lang: 'en',
  page: 'sell',
  kit: 'clothing',
  idemo: 'empty',
  cdemo: 'list',
  sdemo: 'list',
  demo: 'none',
};

const ME: Record<string, { name: string; ini: string; bg: string; fg: string }> = {
  owner: { name: 'Shop Owner', ini: 'SO', bg: '#F1E6D6', fg: '#6B4A1E' },
  cashier: { name: 'Cashier', ini: 'CA', bg: '#EAF2FD', fg: '#24398A' },
  inventory: { name: 'Stockkeeper', ini: 'SK', bg: '#E5EDE3', fg: '#2F4A2E' },
};

const SIZES: Record<string, { W: number; H: number; top: number; side: number; pad: number }> = {
  desk: { W: 1280, H: 800, top: 64, side: 248, pad: 28 },
  tablet: { W: 1024, H: 600, top: 56, side: 84, pad: 20 },
  phone: { W: 390, H: 844, top: 56, side: 0, pad: 16 },
};

const PAGE_URLS: Record<string, string> = {
  sell: '/sell',
  bills: '/bills',
  labels: '/labels',
  printers: '/printers',
  stock: '/inventory',
  additem: '/inventory/add',
  addstock: '/inventory/add-stock',
  categories: '/inventory/categories',
};

const QUICK_JUMP_MODULES = [
  { id: 'sell', title: 'Sell (POS Register)', sub: 'Scan barcodes, build cart, and complete checkout', d: ICONS.bag },
  { id: 'stock', title: 'Stock & Inventory', sub: 'Manage articles, variants, categories, and receiving', d: ICONS.stock },
  { id: 'bills', title: 'Bill Book', sub: 'Browse saved invoices, record payments, and print receipts', d: ICONS.bills },
  { id: 'labels', title: 'Labels', sub: 'Generate barcodes, preview Code-128 stickers, and print batches', d: ICONS.barcode },
  { id: 'printers', title: 'Printers', sub: 'Configure receipt/label printers, templates, and test prints', d: ICONS.printer },
];

const STOCK_SUBPAGE_IDS = new Set(['additem', 'addstock', 'categories']);

function normalizePageId(page: string | undefined): string {
  if (!page) return '';
  return page === 'inv' ? 'stock' : page;
}

function isAllowedShellPage(page: string | undefined): boolean {
  const norm = normalizePageId(page);
  return isActivePageId(norm) || STOCK_SUBPAGE_IDS.has(norm);
}

function resolveSafeActivePage(requestedPage: string | undefined, role: string): string {
  const norm = normalizePageId(requestedPage);
  if (norm && isAllowedShellPage(norm)) {
    if (role === 'inventory' && (norm === 'sell' || norm === 'bills')) {
      return 'stock';
    }
    if (role === 'cashier' && STOCK_SUBPAGE_IDS.has(norm)) {
      return 'sell';
    }
    return norm;
  }
  return defaultActivePageForRole(role);
}

class AppBase extends React.Component<any, any> {
  static defaultProps = DEFAULT_PROPS;
  _toastTimer: any = null;

  constructor(props: any) {
    super(props);
    const p = props || {};
    const demo = p.demo || 'none';
    const initialRole = p.role || 'owner';
    const safePage = resolveSafeActivePage(p.page, initialRole);
    this.state = {
      setSec: p.setsec || null,
      sdemo: p.sdemo || 'list',
      idemo: p.idemo || 'empty',
      cdemo: p.cdemo || 'list',
      page: safePage,
      role: initialRole,
      branchName: '',
      lang: p.lang || 'en',
      menu: demo === 'menu',
      branch: demo === 'branch',
      more: demo === 'more',
      pending: 0,
      q: '',
      paid: {},
      prints: {},
      purch: { po: {}, posted: {} },
      switchTo: null,
      sectionToast: null,
    };
    this._toastTimer = null;
    this.onKey = this.onKey.bind(this);
  }

  componentDidMount() {
    if (this.props && this.props.preview) return;
    if (typeof window !== 'undefined') window.addEventListener('keydown', this.onKey);
    setSectionNavigator((page: string, opts?: any) => {
      this.onNavigateSection(page, opts);
    });
    if (this.props?.page && !isAllowedShellPage(this.props.page)) {
      this.syncUrl(this.state.page);
    }
  }

  componentDidUpdate(prevProps: any) {
    if (this.props && this.props.preview) return;
    const patch: Record<string, any> = {};
    const nextRole =
      this.props.role && this.props.role !== prevProps.role ? this.props.role : this.state.role;
    if (this.props.role && this.props.role !== prevProps.role && this.props.role !== this.state.role) {
      patch.role = this.props.role;
    }
    if (this.props.page && this.props.page !== prevProps.page) {
      const safe = resolveSafeActivePage(this.props.page, nextRole);
      if (safe !== this.state.page) {
        patch.page = safe;
      }
    }
    if (this.props.lang && this.props.lang !== prevProps.lang && this.props.lang !== this.state.lang) {
      patch.lang = this.props.lang;
    }
    if (Object.keys(patch).length) {
      this.setState(patch);
      if (patch.page) this.syncUrl(patch.page, nextRole);
    }
  }

  componentWillUnmount() {
    if (this.props && this.props.preview) return;
    if (typeof window !== 'undefined') window.removeEventListener('keydown', this.onKey);
    if (this._toastTimer) clearTimeout(this._toastTimer);
    setSectionNavigator(null);
  }

  onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') this.setState({ menu: false, branch: false, more: false, q: '' });
  }

  onNavigateSection(page: string, o?: any) {
    const opts = o || {};
    let targetPage = normalizePageId(page);
    if (targetPage === 'settings' && opts.section === 'printer') {
      targetPage = 'printers';
    }
    if (!isAllowedShellPage(targetPage)) {
      return;
    }
    const safePage = resolveSafeActivePage(targetPage, this.state.role || 'owner');
    this.setState({
      sdemo: opts.sdemo || 'list',
      idemo: opts.idemo || 'empty',
      cdemo: opts.cdemo || 'list',
      page: safePage,
      bill: opts.bill || null,
      job: opts.job || null,
      item: opts.item || null,
      start: opts.start || null,
      menu: false,
      branch: false,
      more: false,
    });
    this.syncUrl(safePage);
  }

  syncUrl(page: string, roleOverride?: string) {
    if (this.props && this.props.preview) return;
    if (typeof window === 'undefined' || !window.history || !window.history.replaceState) return;
    const curPath = window.location.pathname || '';
    if (curPath === '/' || curPath === '/login' || curPath === '/register' || curPath === '/join') return;
    const safePage = resolveSafeActivePage(page, roleOverride || this.state.role || 'owner');
    const nextPath = PAGE_URLS[safePage];
    if (nextPath && nextPath !== curPath) {
      try {
        window.history.replaceState(null, '', nextPath);
      } catch {
        // ignore history error
      }
    }
  }

  go(id: string) {
    const norm = normalizePageId(id);
    if (!isAllowedShellPage(norm)) return;
    const safe = resolveSafeActivePage(norm, this.state.role || 'owner');
    this.setState({
      page: safe,
      bill: null,
      job: null,
      cust: null,
      item: null,
      start: null,
      po: null,
      menu: false,
      branch: false,
      more: false,
    });
    this.syncUrl(safe);
  }

  renderVals() {
    const p = this.props || {};
    if (!p.preview) keepSync(this, 'App', ['paid', 'prints', 'purch', 'pending']);
    const self = this;
    const s = this.state;
    const role = s.role || p.role || 'owner';
    const lay = p.layout || 'desk';
    const lang = s.lang;
    const Z = Object.assign({}, SIZES[lay] || SIZES.desk);
    if (p.w) Z.W = +p.w;
    if (p.h) Z.H = +p.h;
    const ur = lang === 'ur';

    const authUser = !p.preview ? p.authUser : null;
    const shopName =
      authUser?.business?.name ||
      SET.shop?.name ||
      'ZYRO Retail';
    const activeBranch =
      s.branchName ||
      authUser?.branch?.name ||
      'Main branch';

    const allowed = NAV.filter((nItem: any) => nItem.roles.indexOf(role) >= 0);

    const buildNavItem = (nItem: any) => {
      const enabled = isActivePageId(nItem.id);
      const on =
        enabled &&
        (s.page === nItem.id ||
          (nItem.id === 'stock' &&
            (s.page === 'additem' || s.page === 'addstock' || s.page === 'categories')));
      return {
        id: nItem.id,
        label: tr(nItem.id, lang),
        short: COPY[nItem.id + 'Short'] ? tr(nItem.id + 'Short', lang) : tr(nItem.id, lang),
        d: nItem.d,
        href: '',
        isLink: false,
        isBtn: true,
        disabled: !enabled,
        comingSoon: !enabled,
        current: on ? 'page' : 'false',
        bg: on ? '#D0E6FD' : 'transparent',
        fg: on ? '#162660' : enabled ? '#454F70' : '#8C95A8',
        fgRail: on ? '#162660' : enabled ? '#5B6585' : '#9AA3B5',
        weight: on ? 700 : enabled ? 500 : 500,
        ring: on ? '#162660' : '#F6F0E7',
        ink: on ? '#FFFFFF' : enabled ? '#162660' : '#9AA3B5',
        fgTab: on ? '#162660' : enabled ? '#5B6585' : '#9AA3B5',
        tabRing: on ? '#D0E6FD' : 'transparent',
        tabInk: on ? '#162660' : enabled ? '#5B6585' : '#9AA3B5',
        hasBadge: false,
        badge: 0,
        go: () => {
          if (!enabled) return;
          self.go(nItem.id);
        },
      };
    };

    const mainNav = allowed.filter((nItem: any) => nItem.group === 'main').map(buildNavItem);
    const officeNav = allowed.filter((nItem: any) => nItem.group === 'office').map(buildNavItem);
    const footNav = allowed.filter((nItem: any) => nItem.group === 'foot').map(buildNavItem);

    // Keep all 5 active modules immediately accessible on tablet rail & mobile bottom bar
    const extra = mainNav.slice(7).concat(officeNav, footNav);
    const railNav = mainNav.slice(0, 7);
    if (extra.length) {
      railNav.push({
        id: 'more',
        label: tr('more', lang),
        short: tr('more', lang),
        d: ICONS.more,
        href: '',
        isLink: false,
        isBtn: true,
        disabled: false,
        comingSoon: false,
        current: extra.some((x: any) => x.id === s.page) ? 'page' : 'false',
        bg: 'transparent',
        fg: '#5B6585',
        fgRail: '#5B6585',
        weight: 500,
        ring: '#F6F0E7',
        ink: '#162660',
        fgTab: '#5B6585',
        tabRing: 'transparent',
        tabInk: '#5B6585',
        hasBadge: false,
        badge: 0,
        go: () => self.setState({ more: !self.state.more, menu: false }),
      });
    }

    const navRows = mainNav.length + officeNav.length + footNav.length;
    const activeFirst = mainNav.filter((x: any) => !x.disabled);
    const inactiveRest = mainNav.filter((x: any) => x.disabled).concat(officeNav, footNav);
    const tabs = activeFirst.slice(0, 4);
    const rest = activeFirst.slice(4).concat(inactiveRest);
    const restOn = rest.some((x: any) => !x.disabled && x.id === s.page);
    if (rest.length) {
      tabs.push({
        id: 'more',
        label: tr('more', lang),
        short: tr('more', lang),
        d: ICONS.more,
        href: '',
        isLink: false,
        isBtn: true,
        disabled: false,
        comingSoon: false,
        current: restOn ? 'page' : 'false',
        bg: 'transparent',
        fg: '#5B6585',
        fgRail: '#5B6585',
        fgTab: restOn ? '#162660' : '#5B6585',
        tabRing: restOn ? '#D0E6FD' : 'transparent',
        tabInk: restOn ? '#162660' : '#5B6585',
        ring: '#F6F0E7',
        ink: '#162660',
        weight: restOn ? 600 : 500,
        hasBadge: false,
        badge: 0,
        go: () => self.setState({ more: true, menu: false }),
      });
    }
    const moreItems = (lay === 'phone' ? rest : extra).map((x: any) => ({
      label: x.label,
      d: x.d,
      disabled: Boolean(x.disabled),
      comingSoon: Boolean(x.comingSoon),
      go: x.go,
    }));

    const pageOk =
      isAllowedShellPage(s.page) &&
      (s.page === 'additem' || s.page === 'addstock'
        ? role !== 'cashier'
        : s.page === 'categories'
          ? role !== 'cashier'
          : s.page === 'sell' || s.page === 'bills'
            ? role !== 'inventory'
            : true);

    const NA_T: Record<string, string> = {
      additem: 'Add item',
      categories: 'Categories',
      labels: 'Labels',
      printers: 'Printers',
      sell: 'Sell',
      bills: 'Bill Book',
      stock: 'Stock',
    };
    const naTitle = NA_T[s.page] || tr(s.page, 'en');
    const na = {
      title: naTitle,
      headline:
        role === 'cashier' && (s.page === 'additem' || s.page === 'stock')
          ? 'Ask the stockkeeper or the owner'
          : 'Only authorized staff can open ' + naTitle,
      body:
        role === 'cashier'
          ? 'Cashiers sell, take payments, and manage bills. Stock editing stays with owners and managers.'
          : 'Stockkeepers manage inventory, receiving, and barcode labels.',
    };

    const isSell = s.page === 'sell';
    const CW = Z.W - Z.side;
    const CH =
      Z.H -
      (lay === 'phone' ? (isSell ? 64 : 56 + 64) : isSell ? 0 : Z.top) -
      (lang !== 'en' ? 34 : 0);
    const sellLayout = lay === 'phone' ? 'phone' : CW >= 860 ? 'desk' : 'tablet';

    const me = authUser
      ? {
          ini: authUser.initials || 'ZR',
          name: authUser.fullName || 'Shop Owner',
          role: authUser.roleDisplayName || ROLE_NAME[role],
          bg: authUser.avatarBg || '#162660',
          fg: authUser.avatarFg || '#FFFFFF',
        }
      : Object.assign({ role: ROLE_NAME[role] }, ME[role] || ME.owner);

    const LANGS: Array<[string, string, string, number]> = [
      ['en', 'English', 'Outfit,sans-serif', 15],
      ['roman', 'Roman', 'Outfit,sans-serif', 15],
      ['ur', 'اردو', "'Noto Naskh Arabic',serif", 17],
    ];
    const langs = LANGS.map((l) => {
      const on = lang === l[0];
      return {
        code: l[0] === 'ur' ? 'ur' : 'en',
        label: l[1],
        font: l[2],
        size: l[3],
        on: on ? 'true' : 'false',
        bg: on ? '#ffffff' : 'transparent',
        fg: on ? '#162660' : '#454F70',
        sh: on ? '0 1px 2px rgba(22,30,60,.08)' : 'none',
        pick: () => {
          self.setState({ lang: l[0] });
          if (p.onLangChange) p.onLangChange(l[0]);
        },
      };
    });

    const ROLES: Array<[string, string]> = [
      ['owner', 'Owner'],
      ['cashier', 'Cashier'],
      ['inventory', 'Stock'],
    ];
    const roles = ROLES.map((r) => {
      const on = role === r[0];
      return {
        id: r[0],
        label: r[1],
        on: on ? 'true' : 'false',
        bg: on ? '#ffffff' : 'transparent',
        fg: on ? '#162660' : '#454F70',
        sh: on ? '0 1px 2px rgba(22,30,60,.08)' : 'none',
        pick: () => {
          const landing = defaultActivePageForRole(r[0]);
          self.setState({ role: r[0], page: landing, menu: false, branch: false, more: false });
          self.syncUrl(landing, r[0]);
        },
      };
    });

    const desk = lay === 'desk';
    const phone = lay === 'phone';
    const q = (s.q || '').trim().toLowerCase();
    const qGroups: Array<{ title: string; rows: any[] }> = [];
    if (q.length >= 2) {
      const modHits = QUICK_JUMP_MODULES.filter((m) => {
        if (role === 'inventory' && (m.id === 'sell' || m.id === 'bills')) return false;
        return m.title.toLowerCase().includes(q) || m.sub.toLowerCase().includes(q) || m.id.includes(q);
      }).map((m) => ({
        isLink: false,
        isBtn: true,
        href: '',
        d: m.d,
        title: m.title,
        sub: m.sub,
        right: 'Open',
        go: () => {
          self.setState({ q: '' });
          self.go(m.id);
        },
      }));
      if (modHits.length) {
        qGroups.push({ title: 'Active Modules', rows: modHits });
      }
    }

    const side = ur ? 'right' : 'left';
    const menuPos = desk
      ? side + ':12px;bottom:76px'
      : phone
        ? 'right:8px;top:60px'
        : side + ':92px;bottom:12px';
    const branchPos = desk
      ? side + ':12px;top:68px'
      : phone
        ? 'left:8px;top:60px'
        : side + ':92px;top:12px';
    const rootSize = p.preview
      ? 'width:' + Z.W + 'px;height:' + Z.H + 'px'
      : 'width:100%;max-width:100vw;height:100dvh;min-height:100dvh';
    const stockKit = p.kit === 'pharmacy' ? 'pharmacy' : 'shoes';

    return {
      ic: ICONS,
      W: Z.W,
      H: Z.H,
      CW,
      CH,
      rootSize,
      dir: ur ? 'rtl' : 'ltr',
      fontStack: ur ? "'Noto Naskh Arabic',Outfit,serif" : "Outfit,'Segoe UI',Roboto,system-ui,sans-serif",
      navSize: ur ? 17 : 15,
      sideH: Z.H < 800 || navRows >= 14 ? 42 : 44,
      sideGap: Z.H < 800 || navRows >= 14 ? 6 : 12,
      isDesk: desk,
      isTablet: lay === 'tablet',
      isPhone: phone,
      hasTopbar: !phone && !isSell,
      showPhoneHeader: phone && !isSell,
      topH: Z.top,
      padX: Z.pad,
      searchMax: desk ? 460 : 340,
      showFbr: desk,
      searchPh: 'Jump to Stock, Sell, Bill Book, Labels, or Printers…',
      officeLabel: tr('backOffice', lang),
      moreLabel: tr('more', lang),
      spacerMin: navRows >= 14 ? 0 : 8,
      offLbl: Z.H < 800 && navRows >= 14 ? 'none' : 'block',
      userGap: Z.H < 800 && navRows >= 14 ? 4 : 8,
      mainNav,
      officeNav,
      footNav,
      hasOffice: officeNav.length > 0,
      railNav,
      tabs,
      moreItems,
      isOwner: role === 'owner',
      pending: 0,
      hasPending: false,
      bellAria: 'Active workspace',
      showSell: s.page === 'sell' && role !== 'inventory',
      sellLayout,
      activePage: s.page,
      showBills: s.page === 'bills' && role !== 'inventory',
      showLabels: s.page === 'labels',
      showPrinters: s.page === 'printers',
      shopName,
      activeBranch,
      showAddStock: s.page === 'addstock' && role !== 'cashier',
      asdemoSel: p.asdemo || 'empty',
      showInv: s.page === 'stock',
      stockKit,
      roleInv: role === 'owner' ? 'owner' : role === 'cashier' ? 'cashier' : 'inventory',
      sdemoSel: s.sdemo,
      showAddItem: s.page === 'additem' && role !== 'cashier',
      showCats: s.page === 'categories' && role !== 'cashier',
      kitSel: p.kit || 'clothing',
      idemoSel: s.idemo,
      cdemoSel: s.cdemo,
      roleIE: role === 'owner' ? 'owner' : 'inventory',
      role,
      itemSel: s.item || null,
      startSel: s.start || 'none',
      appLang: lang,
      noAccess: !pageOk,
      na,
      goHomeNA: () => self.go(defaultActivePageForRole(role)),
      paidMap: s.paid,
      printMap: s.prints,
      onRefundPaid: (no: any, amt: any, ref: any) => {
        ledgerAdd({ kind: 'out', src: 'refund', amt, what: 'Refund · Bill ' + no, ref });
        const m = Object.assign({}, self.state.paid);
        m[no] = { amt: (m[no] ? m[no].amt : 0) + amt, ref };
        self.setState({ paid: m });
      },
      onPrint: (no: any, st: any) => {
        const m = Object.assign({}, self.state.prints);
        m[no] = st;
        self.setState({ prints: m });
      },
      roleBB: role === 'owner' ? 'owner' : 'cashier',
      billSel: s.bill || null,
      jobSel: s.job || null,
      onNav: (page: string, o?: any) => self.onNavigateSection(page, o),
      homeSize: desk && CW >= 900 ? 'wide' : phone || CW < 760 ? 'phone' : 'medium',
      onSectionToast: (t: string) => {
        self.setState({ sectionToast: t });
        if (self._toastTimer) clearTimeout(self._toastTimer);
        self._toastTimer = setTimeout(() => {
          self.setState({ sectionToast: null });
        }, 3200);
      },
      sectionToastOn: !!s.sectionToast,
      sectionToastText: s.sectionToast || '',
      phPad: 22,
      langNote: lang !== 'en',
      me,
      langs,
      roles,
      q: s.q,
      qOpen: q.length >= 2,
      qOpenStr: q.length >= 2 ? 'true' : 'false',
      qGroups,
      qNone: q.length >= 2 && !qGroups.length,
      qPos: (ur ? 'right:' : 'left:') + (Z.side + Z.pad) + 'px;top:' + (Z.top - 4) + 'px',
      qW: desk ? 'min(460px, calc(100% - 24px))' : 'min(400px, calc(100% - 24px))',
      qMaxH: Math.max(240, Z.H - Z.top - 40),
      onQ: (e: any) => self.setState({ q: e.target.value, menu: false, branch: false, more: false }),
      clearQ: () => self.setState({ q: '' }),
      menuOpen: s.menu,
      branchOpen: s.branch,
      moreOpen: s.more,
      menuStr: s.menu ? 'true' : 'false',
      branchStr: s.branch ? 'true' : 'false',
      moreScrim: phone ? 'rgba(12,20,50,.4)' : 'rgba(12,20,50,.16)',
      moreCols: phone ? 3 : 2,
      moreBox: phone
        ? 'position:relative;border-radius:22px 22px 0 0;padding:10px 16px 20px;max-height:80dvh;overflow-y:auto'
        : 'position:absolute;' +
          side +
          ':92px;bottom:12px;width:min(360px, calc(100% - 108px));border:1px solid #E9E1D5;border-radius:18px;box-shadow:0 18px 48px rgba(12,20,50,.22);padding:14px',
      menuPos,
      branchPos,
      menuW: phone ? 'calc(100% - 16px)' : '320px',
      branches: [
        {
          name: activeBranch,
          sub: 'Signed in now',
          current: 'true',
          border: '2px solid #2E46A0',
          bg: '#EEF5FE',
          ring: '#D0E6FD',
          pick: () => self.setState({ branch: false }),
        },
      ],
      toggleMenu: () => self.setState({ menu: !self.state.menu, branch: false, more: false }),
      toggleBranch: () => self.setState({ branch: !self.state.branch, menu: false, more: false }),
      openBranch: () => self.setState({ branch: true, menu: false }),
      closeAll: () => self.setState({ menu: false, branch: false, more: false }),
      signOut: (e: any) => {
        if (e && e.preventDefault) e.preventDefault();
        self.setState({ menu: false, branch: false, more: false });
        if (typeof p.onLogout === 'function') {
          p.onLogout();
        } else if (typeof window !== 'undefined') {
          window.location.assign('/login');
        } else {
          openBoard('AccountSignIn');
        }
      },
      goHome: () => self.go(defaultActivePageForRole(role)),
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

    const renderDesktopNavBtn = (nItem: any, key: number) => {
      const disabled = Boolean(nItem?.disabled);
      return (
        <button
          key={key}
          type="button"
          className={disabled ? '' : 'side'}
          disabled={disabled}
          aria-disabled={disabled ? 'true' : undefined}
          title={disabled ? 'Coming Soon' : undefined}
          onClick={disabled ? undefined : (typeof nItem?.go === 'function' ? nItem.go : undefined)}
          aria-current={!disabled && nItem?.current === 'page' ? 'page' : undefined}
          style={dcStyle(
            'height:' +
              dcStr(v?.sideH) +
              'px;flex:none;border:0;border-radius:12px;display:flex;align-items:center;gap:12px;padding:0 10px;color:' +
              dcStr(nItem?.fg) +
              ';font-size:' +
              dcStr(v?.navSize) +
              'px;font-weight:' +
              dcStr(nItem?.weight) +
              ';background:' +
              dcStr(nItem?.bg) +
              ';text-align:start;opacity:' +
              (disabled ? '0.58' : '1') +
              ';cursor:' +
              (disabled ? 'not-allowed' : 'pointer')
          )}
        >
          <span
            style={dcStyle(
              'width:32px;height:32px;flex:none;border-radius:999px;background:' +
                dcStr(nItem?.ring) +
                ';color:' +
                dcStr(nItem?.ink) +
                ';display:flex;align-items:center;justify-content:center'
            )}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={nItem?.d ? String(nItem.d) : undefined} />
            </svg>
          </span>
          <span style={dcStyle('flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis')}>
            {dcStr(nItem?.label)}
          </span>
          {disabled ? (
            <span
              style={dcStyle(
                'font-size:10px;font-weight:700;letter-spacing:.03em;padding:2px 6px;border-radius:999px;background:#F3EDE3;color:#7A8299;flex:none'
              )}
            >
              Soon
            </span>
          ) : null}
        </button>
      );
    };

    return (
      <>
        <div
          dir={v?.dir ? String(v.dir) : undefined}
          style={dcStyle(
            dcStr(v?.rootSize) +
              ';position:relative;overflow:hidden;display:flex;background:#F1E4D1;color:#162660;font-family:' +
              dcStr(v?.fontStack) +
              ';font-size:15px'
          )}
        >
          {Boolean(v?.isDesk) ? (
            <nav
              aria-label="Main"
              style={dcStyle(
                'width:248px;flex:none;background:#FFFFFF;border-inline-end:1px solid #E9E1D5;color:#454F70;display:flex;flex-direction:column;padding:16px 12px 12px'
              )}
            >
              <div style={dcStyle('display:flex;align-items:center;gap:10px;padding:0 6px 14px')}>
                <svg role="img" aria-label="ZYRO Retail POS" width="40" height="40" viewBox="0 0 64 64" style={dcStyle('flex:none;display:block;')}>
                  <rect width="64" height="64" rx="15" fill="#162660" />
                  <circle cx="30" cy="35" r="16" fill="none" stroke="#FFFFFF" strokeWidth="9.5" strokeLinecap="round" strokeDasharray="76 24.5" transform="rotate(8 30 35)" />
                  <circle cx="44.5" cy="21" r="6.6" fill="#D0E6FD" stroke="#162660" strokeWidth="1.6" />
                </svg>
                <button
                  type="button"
                  className="side"
                  onClick={typeof v?.toggleBranch === 'function' ? v.toggleBranch : undefined}
                  aria-haspopup="dialog"
                  aria-expanded={v?.branchStr ? String(v.branchStr) : undefined}
                  style={dcStyle(
                    'flex:1;min-width:0;height:48px;border:0;border-radius:12px;background:transparent;color:#162660;display:flex;align-items:center;gap:6px;padding:0 8px;text-align:start'
                  )}
                >
                  <span style={dcStyle('flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.3')}>
                    <span style={dcStyle('font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis')}>
                      {dcStr(v?.shopName)}
                    </span>
                    <span style={dcStyle('font-size:13px;color:#5B6585')}>{dcStr(v?.activeBranch)}</span>
                  </span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6585" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={v?.ic?.down ? String(v.ic.down) : undefined} />
                  </svg>
                </button>
              </div>

              <div
                className="sidescroll"
                style={dcStyle(
                  'flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:2px;margin:0 -6px;padding:0 6px;scrollbar-width:thin;scrollbar-color:#D9CFC0 transparent'
                )}
              >
                {(v?.mainNav || []).map((nItem: any, idx: number) => renderDesktopNavBtn(nItem, idx))}

                {Boolean(v?.hasOffice) ? (
                  <>
                    <div
                      style={dcStyle(
                        'display:' +
                          dcStr(v?.offLbl) +
                          ';margin:' +
                          dcStr(v?.sideGap) +
                          'px 10px 4px;font-size:13px;font-weight:600;color:#5B6585'
                      )}
                    >
                      {dcStr(v?.officeLabel)}
                    </div>
                    {(v?.officeNav || []).map((nItem: any, idx: number) =>
                      renderDesktopNavBtn(nItem, 100 + idx)
                    )}
                  </>
                ) : null}

                <div style={dcStyle('flex:1 0 ' + dcStr(v?.spacerMin) + 'px')} />
                {(v?.footNav || []).map((nItem: any, idx: number) =>
                  renderDesktopNavBtn(nItem, 200 + idx)
                )}
              </div>

              <button
                type="button"
                className="side"
                onClick={typeof v?.toggleMenu === 'function' ? v.toggleMenu : undefined}
                aria-haspopup="dialog"
                aria-expanded={v?.menuStr ? String(v.menuStr) : undefined}
                style={dcStyle(
                  'margin-top:' +
                    dcStr(v?.userGap) +
                    'px;height:56px;flex:none;border:0;border-top:1px solid #E9E1D5;border-radius:0 0 12px 12px;background:transparent;display:flex;align-items:center;gap:10px;padding:8px 6px 0;color:#162660;text-align:start'
                )}
              >
                <span
                  style={dcStyle(
                    'width:38px;height:38px;flex:none;border-radius:999px;background:' +
                      dcStr(v?.me?.bg) +
                      ';color:' +
                      dcStr(v?.me?.fg) +
                      ';display:flex;align-items:center;justify-content:center;font-family:Outfit,sans-serif;font-size:13px;font-weight:700'
                  )}
                >
                  {dcStr(v?.me?.ini)}
                </span>
                <span style={dcStyle('flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.3')}>
                  <span style={dcStyle('font-family:Outfit,sans-serif;font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis')}>
                    {dcStr(v?.me?.name)}
                  </span>
                  <span style={dcStyle('font-family:Outfit,sans-serif;font-size:13px;color:#5B6585')}>
                    {dcStr(v?.me?.role)}
                  </span>
                </span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6585" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={v?.ic?.dots ? String(v.ic.dots) : undefined} />
                </svg>
              </button>
            </nav>
          ) : null}

          {Boolean(v?.isTablet) ? (
            <nav
              aria-label="Main"
              style={dcStyle(
                'width:84px;flex:none;background:#FFFFFF;border-inline-end:1px solid #E9E1D5;display:flex;flex-direction:column;align-items:center;gap:2px;padding:12px 0 10px'
              )}
            >
              <svg role="img" aria-label="ZYRO Retail POS" width="44" height="44" viewBox="0 0 64 64" style={dcStyle('flex:none;display:block;margin-bottom:8px')}>
                <rect width="64" height="64" rx="15" fill="#162660" />
                <circle cx="30" cy="35" r="16" fill="none" stroke="#FFFFFF" strokeWidth="9.5" strokeLinecap="round" strokeDasharray="76 24.5" transform="rotate(8 30 35)" />
                <circle cx="44.5" cy="21" r="6.6" fill="#D0E6FD" stroke="#162660" strokeWidth="1.6" />
              </svg>
              {(v?.railNav || []).map((nItem: any, idx: number) => {
                const disabled = Boolean(nItem?.disabled);
                return (
                  <button
                    key={idx}
                    type="button"
                    className={disabled ? '' : 'rail'}
                    disabled={disabled}
                    aria-disabled={disabled ? 'true' : undefined}
                    title={disabled ? 'Coming Soon' : nItem?.label}
                    onClick={disabled ? undefined : (typeof nItem?.go === 'function' ? nItem.go : undefined)}
                    aria-current={!disabled && nItem?.current === 'page' ? 'page' : undefined}
                    style={dcStyle(
                      'width:72px;height:56px;flex:none;border:0;border-radius:12px;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:' +
                        dcStr(nItem?.fgRail) +
                        ';font-size:13px;font-weight:' +
                        dcStr(nItem?.weight) +
                        ';position:relative;opacity:' +
                        (disabled ? '0.52' : '1') +
                        ';cursor:' +
                        (disabled ? 'not-allowed' : 'pointer')
                    )}
                  >
                    <span
                      style={dcStyle(
                        'width:32px;height:32px;border-radius:999px;background:' +
                          dcStr(nItem?.ring) +
                          ';color:' +
                          dcStr(nItem?.ink) +
                          ';display:flex;align-items:center;justify-content:center'
                      )}
                    >
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d={nItem?.d ? String(nItem.d) : undefined} />
                      </svg>
                    </span>
                    <span style={dcStyle('max-width:70px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis')}>
                      {dcStr(nItem?.short)}
                    </span>
                  </button>
                );
              })}
              <div style={dcStyle('flex:1')} />
              <button
                type="button"
                className="rail"
                onClick={typeof v?.toggleMenu === 'function' ? v.toggleMenu : undefined}
                aria-haspopup="dialog"
                aria-label={'Staff menu · ' + dcStr(v?.me?.name)}
                style={dcStyle(
                  'width:72px;flex:none;border:0;border-radius:12px;background:transparent;padding:6px 0;display:flex;flex-direction:column;align-items:center;gap:4px;color:#454F70;font-size:13px;font-weight:600'
                )}
              >
                <span
                  style={dcStyle(
                    'width:38px;height:38px;border-radius:999px;background:' +
                      dcStr(v?.me?.bg) +
                      ';color:' +
                      dcStr(v?.me?.fg) +
                      ';display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700'
                  )}
                >
                  {dcStr(v?.me?.ini)}
                </span>
              </button>
            </nav>
          ) : null}

          <div style={dcStyle('flex:1;min-width:0;display:flex;flex-direction:column')}>
            {Boolean(v?.hasTopbar) ? (
              <header
                style={dcStyle(
                  'height:' +
                    dcStr(v?.topH) +
                    'px;flex:none;display:flex;align-items:center;gap:12px;padding:0 ' +
                    dcStr(v?.padX) +
                    'px;border-bottom:1px solid #E9E1D5;background:#F8F2E9'
                )}
              >
                <div
                  className="field"
                  style={dcStyle(
                    'flex:1;max-width:' +
                      dcStr(v?.searchMax) +
                      'px;min-width:0;height:44px;display:flex;align-items:center;gap:8px;background:#ffffff;border:1px solid #D9CFC0;border-radius:12px;padding:0 12px'
                  )}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5B6585" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={v?.ic?.search ? String(v.ic.search) : undefined} />
                  </svg>
                  <label htmlFor="app-q" className="sr">Search</label>
                  <input
                    id="app-q"
                    type="search"
                    role="combobox"
                    aria-expanded={v?.qOpenStr ? String(v.qOpenStr) : undefined}
                    aria-controls="app-q-list"
                    autoComplete="off"
                    value={dcStr(v?.q)}
                    onChange={typeof v?.onQ === 'function' ? v.onQ : undefined}
                    placeholder={v?.searchPh ? String(v.searchPh) : undefined}
                    style={dcStyle('flex:1;min-width:0;border:0;outline:0;background:transparent;font-family:inherit;font-size:15px')}
                  />
                  {Boolean(v?.qOpen) ? (
                    <button
                      type="button"
                      onClick={typeof v?.clearQ === 'function' ? v.clearQ : undefined}
                      aria-label="Clear search"
                      style={dcStyle('width:32px;height:32px;margin-right:-6px;border:0;border-radius:999px;background:#F6F0E7;display:flex;align-items:center;justify-content:center')}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#454F70" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                        <path d={v?.ic?.x ? String(v.ic.x) : undefined} />
                      </svg>
                    </button>
                  ) : null}
                </div>
                <div style={dcStyle('flex:1')} />
                <span
                  role="status"
                  aria-label="Live database connected"
                  style={dcStyle(
                    'height:32px;flex:none;display:inline-flex;align-items:center;gap:6px;padding:0 10px;border-radius:999px;background:#E8F6EE;color:#14532D;font-family:Outfit,sans-serif;font-size:13px;font-weight:600;white-space:nowrap'
                  )}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={v?.ic?.cloud ? String(v.ic.cloud) : undefined} />
                  </svg>
                  Synced
                </span>
              </header>
            ) : null}

            {Boolean(v?.showPhoneHeader) ? (
              <header style={dcStyle('height:56px;flex:none;display:flex;align-items:center;gap:8px;padding:0 8px 0 12px;background:#162660;color:#ffffff')}>
                <svg role="img" aria-label="ZYRO Retail POS" width="34" height="34" viewBox="0 0 64 64" style={dcStyle('flex:none;display:block;')}>
                  <rect width="64" height="64" rx="15" fill="#162660" />
                  <circle cx="30" cy="35" r="16" fill="none" stroke="#FFFFFF" strokeWidth="9.5" strokeLinecap="round" strokeDasharray="76 24.5" transform="rotate(8 30 35)" />
                  <circle cx="44.5" cy="21" r="6.6" fill="#D0E6FD" stroke="#162660" strokeWidth="1.6" />
                </svg>
                <button
                  type="button"
                  onClick={typeof v?.toggleBranch === 'function' ? v.toggleBranch : undefined}
                  aria-haspopup="dialog"
                  style={dcStyle('flex:1;min-width:0;height:44px;border:0;background:transparent;color:#ffffff;display:flex;align-items:center;gap:4px;padding:0 4px;text-align:start')}
                >
                  <span style={dcStyle('min-width:0;display:flex;flex-direction:column;line-height:1.25')}>
                    <span style={dcStyle('font-family:Outfit,sans-serif;font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis')}>
                      {dcStr(v?.shopName)}
                    </span>
                    <span style={dcStyle('font-family:Outfit,sans-serif;font-size:12px;color:#A9BCE0')}>
                      {dcStr(v?.activeBranch) + ' · synced'}
                    </span>
                  </span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#A9BCE0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={v?.ic?.down ? String(v.ic.down) : undefined} />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={typeof v?.toggleMenu === 'function' ? v.toggleMenu : undefined}
                  aria-haspopup="dialog"
                  aria-label={'Staff menu · ' + dcStr(v?.me?.name)}
                  style={dcStyle('width:44px;height:44px;flex:none;border:0;border-radius:999px;background:transparent;display:flex;align-items:center;justify-content:center')}
                >
                  <span
                    style={dcStyle(
                      'width:34px;height:34px;border-radius:999px;background:' +
                        dcStr(v?.me?.bg) +
                        ';color:' +
                        dcStr(v?.me?.fg) +
                        ';display:flex;align-items:center;justify-content:center;font-family:Outfit,sans-serif;font-size:13px;font-weight:700'
                    )}
                  >
                    {dcStr(v?.me?.ini)}
                  </span>
                </button>
              </header>
            ) : null}

            {Boolean(v?.langNote) ? (
              <div
                role="note"
                style={dcStyle(
                  'min-height:34px;flex:none;display:flex;align-items:center;justify-content:center;gap:8px;padding:4px 12px;background:#EAF2FD;color:#24398A;font-size:13px;font-weight:600;text-align:center'
                )}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={dcStyle('flex:none')}>
                  <path d={v?.ic?.globe ? String(v.ic.globe) : undefined} />
                </svg>
                Menus, the register and first-run setup are translated · other pages stay English
              </div>
            ) : null}

            <div dir="ltr" style={dcStyle("flex:1;min-height:0;position:relative;font-family:Outfit,'Segoe UI',Roboto,system-ui,sans-serif")}>
              {Boolean(v?.showSell) ? (
                <div className="zyro-sec-scope" style={{ position: 'absolute', inset: 0 }}>
                  <Main
                    layout={v?.sellLayout}
                    w={v?.CW}
                    h={v?.CH}
                    lang={v?.appLang}
                    authUser={this.props?.authUser}
                    onNavigate={v?.onNav}
                  />
                </div>
              ) : null}

              {Boolean(v?.showBills) ? (
                <div className="zyro-sec-scope" style={{ position: 'absolute', inset: 0 }}>
                  <BillBook
                    kit="shoes"
                    role={v?.roleBB}
                    size={v?.homeSize}
                    w={v?.CW}
                    h={v?.CH}
                    bill={v?.billSel}
                    paid={v?.paidMap}
                    prints={v?.printMap}
                    onRefundPaid={v?.onRefundPaid}
                    onPrint={v?.onPrint}
                    onNavigate={v?.onNav}
                  />
                </div>
              ) : null}

              {Boolean(v?.showLabels) ? (
                <div className="zyro-sec-scope" style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
                  <LabelsWorkspace onToast={v?.onSectionToast} onNavigate={v?.onNav} />
                </div>
              ) : null}

              {Boolean(v?.showPrinters) ? (
                <div className="zyro-sec-scope" style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
                  <PrintersWorkspace onToast={v?.onSectionToast} onNavigate={v?.onNav} />
                </div>
              ) : null}

              {Boolean(v?.showAddStock) ? (
                <div className="zyro-sec-scope" style={{ position: 'absolute', inset: 0 }}>
                  <AddStock
                    size={v?.homeSize}
                    w={v?.CW}
                    h={v?.CH}
                    demo={v?.asdemoSel}
                    authUser={this.props?.authUser}
                    onNavigate={v?.onNav}
                  />
                </div>
              ) : null}

              {Boolean(v?.showInv) ? (
                <div className="zyro-sec-scope" style={{ position: 'absolute', inset: 0 }}>
                  <Inventory
                    kit={v?.stockKit}
                    demo={v?.sdemoSel}
                    role={v?.roleInv}
                    w={v?.CW}
                    h={v?.CH}
                    authUser={this.props?.authUser}
                    onNavigate={v?.onNav}
                  />
                </div>
              ) : null}

              {Boolean(v?.showAddItem) ? (
                <div className="zyro-sec-scope" style={{ position: 'absolute', inset: 0 }}>
                  <ItemEditor
                    kit="shoes"
                    demo={v?.idemoSel}
                    role={v?.roleIE}
                    w={v?.CW}
                    h={v?.CH}
                    authUser={this.props?.authUser}
                    onNavigate={v?.onNav}
                  />
                </div>
              ) : null}

              {Boolean(v?.showCats) ? (
                <Categories
                  kit={v?.kitSel}
                  demo={v?.cdemoSel}
                  w={v?.CW}
                  h={v?.CH}
                  authUser={this.props?.authUser}
                  onNavigate={v?.onNav}
                />
              ) : null}

              {Boolean(v?.noAccess) ? (
                <div
                  style={dcStyle(
                    'position:absolute;inset:0;overflow:auto;padding:' +
                      dcStr(v?.phPad) +
                      'px ' +
                      dcStr(v?.padX) +
                      'px 28px;display:flex;flex-direction:column;gap:16px'
                  )}
                >
                  <div style={dcStyle('display:flex;flex-direction:column;gap:4px')}>
                    <span style={dcStyle('font-size:13px;font-weight:600;color:#5B6585')}>
                      {dcStr(v?.shopName) + ' · ' + dcStr(v?.activeBranch)}
                    </span>
                    <h1 style={dcStyle('margin:0;font-family:Outfit,sans-serif;font-size:26px;font-weight:700')}>
                      {dcStr(v?.na?.title)}
                    </h1>
                  </div>
                  <div
                    role="status"
                    style={dcStyle(
                      'max-width:560px;border-radius:18px;background:#ffffff;border:1px solid #E9E1D5;padding:20px;display:flex;flex-direction:column;gap:12px'
                    )}
                  >
                    <span style={dcStyle('width:52px;height:52px;border-radius:999px;background:#EAF2FD;color:#24398A;display:flex;align-items:center;justify-content:center')}>
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d={v?.ic?.lock ? String(v.ic.lock) : undefined} />
                      </svg>
                    </span>
                    <span style={dcStyle('font-size:17px;font-weight:700')}>{dcStr(v?.na?.headline)}</span>
                    <span style={dcStyle('font-size:15px;line-height:1.5;color:#454F70')}>{dcStr(v?.na?.body)}</span>
                    <button
                      type="button"
                      className="bk"
                      onClick={typeof v?.goHomeNA === 'function' ? v.goHomeNA : undefined}
                      style={dcStyle('align-self:flex-start;height:48px;padding:0 18px;border:0;border-radius:12px;background:#162660;color:#ffffff;font-size:15px;font-weight:700')}
                    >
                      Back to active workspace
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            {Boolean(v?.isPhone) ? (
              <nav aria-label="Main" style={dcStyle('height:64px;flex:none;display:flex;background:#ffffff;border-top:1px solid #E9E1D5')}>
                {(v?.tabs || []).map((tItem: any, idx: number) => {
                  const disabled = Boolean(tItem?.disabled);
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={disabled ? '' : 'tab'}
                      disabled={disabled}
                      aria-disabled={disabled ? 'true' : undefined}
                      onClick={disabled ? undefined : (typeof tItem?.go === 'function' ? tItem.go : undefined)}
                      aria-current={!disabled && tItem?.current === 'page' ? 'page' : undefined}
                      style={dcStyle(
                        'flex:1;border:0;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:' +
                          dcStr(tItem?.fgTab) +
                          ';font-size:12px;font-weight:' +
                          dcStr(tItem?.weight) +
                          ';opacity:' +
                          (disabled ? '0.52' : '1') +
                          ';cursor:' +
                          (disabled ? 'not-allowed' : 'pointer')
                      )}
                    >
                      <span
                        style={dcStyle(
                          'width:32px;height:32px;border-radius:999px;background:' +
                            dcStr(tItem?.tabRing) +
                            ';color:' +
                            dcStr(tItem?.tabInk) +
                            ';display:flex;align-items:center;justify-content:center'
                        )}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d={tItem?.d ? String(tItem.d) : undefined} />
                        </svg>
                      </span>
                      {dcStr(tItem?.label)}
                    </button>
                  );
                })}
              </nav>
            ) : null}
          </div>

          {Boolean(v?.qOpen) ? (
            <div style={dcStyle('position:absolute;inset:0;z-index:35')}>
              <button
                type="button"
                aria-label="Close search"
                tabIndex={-1}
                onClick={typeof v?.clearQ === 'function' ? v.clearQ : undefined}
                style={dcStyle('position:absolute;inset:0;border:0;background:transparent')}
              />
              <div
                id="app-q-list"
                role="listbox"
                aria-label="Quick navigation"
                style={dcStyle(
                  'position:absolute;' +
                    dcStr(v?.qPos) +
                    ';width:' +
                    dcStr(v?.qW) +
                    ';max-height:' +
                    dcStr(v?.qMaxH) +
                    'px;overflow:auto;background:#ffffff;border:1px solid #E9E1D5;border-radius:16px;box-shadow:0 18px 48px rgba(12,20,50,.22);padding:8px;animation:zup .15s ease-out;font-family:Outfit,sans-serif'
                )}
              >
                {(v?.qGroups || []).map((g: any, gIdx: number) => (
                  <React.Fragment key={gIdx}>
                    <div style={dcStyle('padding:8px 10px 4px;font-size:13px;font-weight:600;color:#5B6585')}>
                      {dcStr(g?.title)}
                    </div>
                    {(g?.rows || []).map((r: any, rIdx: number) => (
                      <button
                        key={rIdx}
                        type="button"
                        className="row"
                        role="option"
                        onClick={typeof r?.go === 'function' ? r.go : undefined}
                        style={dcStyle('width:100%;min-height:52px;display:flex;align-items:center;gap:12px;padding:6px 10px;border:0;border-radius:12px;background:#ffffff;text-align:left')}
                      >
                        <span style={dcStyle('width:36px;height:36px;flex:none;border-radius:999px;background:#F6F0E7;color:#162660;display:flex;align-items:center;justify-content:center')}>
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d={r?.d ? String(r.d) : undefined} />
                          </svg>
                        </span>
                        <span style={dcStyle('flex:1;min-width:0;display:flex;flex-direction:column;gap:1px')}>
                          <span style={dcStyle('font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis')}>
                            {dcStr(r?.title)}
                          </span>
                          <span style={dcStyle('font-size:13px;color:#5B6585')}>{dcStr(r?.sub)}</span>
                        </span>
                        <span className="num" style={dcStyle('font-size:13px;font-weight:700;color:#2E46A0')}>
                          {dcStr(r?.right)}
                        </span>
                      </button>
                    ))}
                  </React.Fragment>
                ))}
                {Boolean(v?.qNone) ? (
                  <div style={dcStyle('padding:18px 12px;display:flex;flex-direction:column;gap:4px')}>
                    <span style={dcStyle('font-size:15px;font-weight:600')}>
                      {'No active module matches “' + dcStr(v?.q) + '”'}
                    </span>
                    <span style={dcStyle('font-size:13px;color:#5B6585')}>
                      Try Stock, Sell, Bill Book, Labels, or Printers.
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {Boolean(v?.menuOpen) ? (
            <div style={dcStyle('position:absolute;inset:0;z-index:40')}>
              <button
                type="button"
                aria-label="Close menu"
                tabIndex={-1}
                onClick={typeof v?.closeAll === 'function' ? v.closeAll : undefined}
                style={dcStyle('position:absolute;inset:0;border:0;background:rgba(12,20,50,.16)')}
              />
              <div
                role="dialog"
                aria-label="Staff menu"
                style={dcStyle(
                  'position:absolute;' +
                    dcStr(v?.menuPos) +
                    ';width:' +
                    dcStr(v?.menuW) +
                    ';max-height:calc(100dvh - 80px);overflow-y:auto;background:#ffffff;border:1px solid #E9E1D5;border-radius:18px;box-shadow:0 18px 48px rgba(12,20,50,.22);padding:8px;display:flex;flex-direction:column;animation:zup .2s ease-out;font-family:Outfit,sans-serif'
                )}
              >
                <div style={dcStyle('display:flex;align-items:center;gap:12px;padding:10px 10px 12px')}>
                  <span
                    style={dcStyle(
                      'width:44px;height:44px;flex:none;border-radius:999px;background:' +
                        dcStr(v?.me?.bg) +
                        ';color:' +
                        dcStr(v?.me?.fg) +
                        ';display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:700'
                    )}
                  >
                    {dcStr(v?.me?.ini)}
                  </span>
                  <span style={dcStyle('display:flex;flex-direction:column;gap:2px;min-width:0')}>
                    <span style={dcStyle('font-size:15px;font-weight:700')}>{dcStr(v?.me?.name)}</span>
                    <span style={dcStyle('font-size:13px;color:#5B6585')}>
                      {dcStr(v?.me?.role) + ' · ' + dcStr(v?.activeBranch)}
                    </span>
                  </span>
                </div>
                <div style={dcStyle('height:1px;background:#F6F0E7;margin:0 6px')} />
                <div style={dcStyle('padding:10px 10px 4px;display:flex;flex-direction:column;gap:8px')}>
                  <span style={dcStyle('font-size:13px;font-weight:600;color:#454F70')}>Role view</span>
                  <div role="group" aria-label="Role view" style={dcStyle('display:flex;gap:2px;padding:3px;border-radius:12px;background:#ECE4D8')}>
                    {(v?.roles || []).map((rl: any, idx: number) => (
                      <button
                        key={idx}
                        type="button"
                        aria-pressed={rl?.on ? String(rl.on) : undefined}
                        onClick={typeof rl?.pick === 'function' ? rl.pick : undefined}
                        style={dcStyle(
                          'flex:1;height:38px;border:0;border-radius:9px;background:' +
                            dcStr(rl?.bg) +
                            ';color:' +
                            dcStr(rl?.fg) +
                            ';font-size:14px;font-weight:600;box-shadow:' +
                            dcStr(rl?.sh)
                        )}
                      >
                        {dcStr(rl?.label)}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={dcStyle('padding:10px 10px 8px;display:flex;flex-direction:column;gap:8px')}>
                  <span style={dcStyle('font-size:13px;font-weight:600;color:#454F70')}>Language</span>
                  <div role="group" aria-label="Language" style={dcStyle('display:flex;gap:2px;padding:3px;border-radius:12px;background:#ECE4D8')}>
                    {(v?.langs || []).map((lg: any, idx: number) => (
                      <button
                        key={idx}
                        type="button"
                        aria-pressed={lg?.on ? String(lg.on) : undefined}
                        onClick={typeof lg?.pick === 'function' ? lg.pick : undefined}
                        lang={lg?.code ? String(lg.code) : undefined}
                        style={dcStyle(
                          'flex:1;height:40px;border:0;border-radius:9px;background:' +
                            dcStr(lg?.bg) +
                            ';color:' +
                            dcStr(lg?.fg) +
                            ';font-family:' +
                            dcStr(lg?.font) +
                            ';font-size:' +
                            dcStr(lg?.size) +
                            'px;font-weight:600;box-shadow:' +
                            dcStr(lg?.sh)
                        )}
                      >
                        {dcStr(lg?.label)}
                      </button>
                    ))}
                  </div>
                </div>
                <a
                  className="row"
                  href={dcHref('SignIn.dc.html')}
                  style={dcStyle('height:52px;display:flex;align-items:center;gap:12px;padding:0 10px;border-radius:12px;color:#162660;text-decoration:none;font-size:15px;font-weight:600')}
                  onClick={dcLinkClick('SignIn.dc.html', undefined)}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#454F70" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={v?.ic?.users ? String(v.ic.users) : undefined} />
                  </svg>
                  Switch staff
                </a>
                <button
                  type="button"
                  className="row"
                  onClick={typeof v?.openBranch === 'function' ? v.openBranch : undefined}
                  style={dcStyle('height:52px;display:flex;align-items:center;gap:12px;padding:0 10px;border:0;border-radius:12px;background:transparent;text-align:left;font-size:15px;font-weight:600')}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#454F70" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={v?.ic?.store ? String(v.ic.store) : undefined} />
                  </svg>
                  Branch info
                </button>
                <button
                  type="button"
                  className="row"
                  onClick={typeof v?.signOut === 'function' ? v.signOut : undefined}
                  style={dcStyle('width:100%;height:52px;display:flex;align-items:center;gap:12px;padding:0 10px;border:0;border-radius:12px;background:transparent;color:#B42318;text-align:left;font-size:15px;font-weight:600')}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={v?.ic?.logout ? String(v.ic.logout) : undefined} />
                  </svg>
                  Sign out
                </button>
              </div>
            </div>
          ) : null}

          {Boolean(v?.branchOpen) ? (
            <div style={dcStyle('position:absolute;inset:0;z-index:40')}>
              <button
                type="button"
                aria-label="Close branches"
                tabIndex={-1}
                onClick={typeof v?.closeAll === 'function' ? v.closeAll : undefined}
                style={dcStyle('position:absolute;inset:0;border:0;background:rgba(12,20,50,.16)')}
              />
              <div
                role="dialog"
                aria-labelledby="br-t"
                style={dcStyle(
                  'position:absolute;' +
                    dcStr(v?.branchPos) +
                    ';width:' +
                    dcStr(v?.menuW) +
                    ';background:#ffffff;border:1px solid #E9E1D5;border-radius:18px;box-shadow:0 18px 48px rgba(12,20,50,.22);padding:14px;display:flex;flex-direction:column;gap:8px;animation:zup .2s ease-out;font-family:Outfit,sans-serif'
                )}
              >
                <span id="br-t" style={dcStyle('font-size:13px;font-weight:600;color:#454F70;padding:0 4px')}>
                  Active branch
                </span>
                {(v?.branches || []).map((b: any, idx: number) => (
                  <button
                    key={idx}
                    type="button"
                    className="opt"
                    onClick={typeof b?.pick === 'function' ? b.pick : undefined}
                    aria-current={b?.current ? String(b.current) : undefined}
                    style={dcStyle(
                      'min-height:56px;display:flex;align-items:center;gap:12px;padding:8px 12px;border:' +
                        dcStr(b?.border) +
                        ';border-radius:14px;background:' +
                        dcStr(b?.bg) +
                        ';text-align:left'
                    )}
                  >
                    <span
                      style={dcStyle(
                        'width:36px;height:36px;flex:none;border-radius:999px;background:' +
                          dcStr(b?.ring) +
                          ';color:#162660;display:flex;align-items:center;justify-content:center'
                      )}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d={v?.ic?.store ? String(v.ic.store) : undefined} />
                      </svg>
                    </span>
                    <span style={dcStyle('flex:1;display:flex;flex-direction:column;gap:1px')}>
                      <span style={dcStyle('font-size:15px;font-weight:600')}>{dcStr(b?.name)}</span>
                      <span style={dcStyle('font-size:13px;color:#5B6585')}>{dcStr(b?.sub)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {Boolean(v?.moreOpen) ? (
            <div style={dcStyle('position:absolute;inset:0;z-index:40;display:flex;flex-direction:column;justify-content:flex-end')}>
              <button
                type="button"
                aria-label="Close more"
                tabIndex={-1}
                onClick={typeof v?.closeAll === 'function' ? v.closeAll : undefined}
                style={dcStyle('position:absolute;inset:0;border:0;background:' + dcStr(v?.moreScrim))}
              />
              <div
                role="dialog"
                aria-label={v?.moreLabel ? String(v.moreLabel) : undefined}
                style={dcStyle(dcStr(v?.moreBox) + ';background:#ffffff;display:flex;flex-direction:column;gap:12px;animation:zup .25s ease-out')}
              >
                {Boolean(v?.isPhone) ? (
                  <span aria-hidden="true" style={dcStyle('align-self:center;width:40px;height:4px;border-radius:999px;background:#D9CFC0')} />
                ) : null}
                <span style={dcStyle('font-size:13px;font-weight:600;color:#454F70')}>{dcStr(v?.moreLabel)}</span>
                <div style={dcStyle('display:grid;grid-template-columns:repeat(' + dcStr(v?.moreCols) + ',minmax(0,1fr));gap:8px')}>
                  {(v?.moreItems || []).map((m: any, idx: number) => {
                    const disabled = Boolean(m?.disabled);
                    return (
                      <button
                        key={idx}
                        type="button"
                        className={disabled ? '' : 'opt'}
                        disabled={disabled}
                        aria-disabled={disabled ? 'true' : undefined}
                        onClick={disabled ? undefined : (typeof m?.go === 'function' ? m.go : undefined)}
                        style={dcStyle(
                          'min-height:84px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;border:1px solid #E9E1D5;border-radius:16px;background:' +
                            (disabled ? '#FAF6F0' : '#ffffff') +
                            ';color:' +
                            (disabled ? '#8C95A8' : '#162660') +
                            ';font-size:13px;font-weight:600;opacity:' +
                            (disabled ? '0.62' : '1') +
                            ';cursor:' +
                            (disabled ? 'not-allowed' : 'pointer')
                        )}
                      >
                        <span
                          style={dcStyle(
                            'width:40px;height:40px;border-radius:999px;background:#F6F0E7;color:' +
                              (disabled ? '#9AA3B5' : '#162660') +
                              ';display:flex;align-items:center;justify-content:center'
                          )}
                        >
                          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d={m?.d ? String(m.d) : undefined} />
                          </svg>
                        </span>
                        <span>{dcStr(m?.label)}</span>
                        {disabled ? (
                          <span style={dcStyle('font-size:10px;font-weight:700;padding:1px 6px;border-radius:999px;background:#F3EDE3;color:#7A8299')}>
                            Soon
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </div>
        <SectionHelpers activePage={v?.activePage} />
        {Boolean(v?.sectionToastOn) ? (
          <div
            role="status"
            style={{
              position: 'fixed',
              left: 16,
              right: 16,
              bottom: 20,
              zIndex: 60,
              display: 'flex',
              justifyContent: 'center',
              pointerEvents: 'none',
            }}
          >
            <span
              style={{
                minHeight: 46,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px 16px',
                borderRadius: 14,
                background: '#162660',
                color: '#ffffff',
                fontSize: 14,
                fontWeight: 600,
                boxShadow: '0 12px 28px rgba(12,20,50,.28)',
              }}
            >
              {dcStr(v?.sectionToastText)}
            </span>
          </div>
        ) : null}
      </>
    );
  }
}
