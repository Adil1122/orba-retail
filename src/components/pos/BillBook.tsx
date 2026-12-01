'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  FileText,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Share2,
  SlidersHorizontal,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  billsApi,
  type BillDetailRecord,
  type BillListItem,
  type BillPaymentStatus,
  type BillsListResponse,
} from '@/lib/billsApi';
import {
  loadRuntimePrintConfig,
  printersApi,
  type PrintersBootstrapResponse,
} from '@/lib/printersApi';
import {
  downloadBillInvoice,
  printBillInvoiceDirect,
} from '@/lib/sellReceiptPrint';
import type { CompletedSaleRecord } from '@/lib/sellApi';

export interface BillBookProps {
  bill?: number | string | null;
  size?: 'wide' | 'medium' | 'phone';
  onNavigate?: (page: string, opts?: Record<string, any>) => void;
  [key: string]: any;
}

const PAYMENT_METHOD_OPTIONS = [
  { code: 'cash', label: 'Cash' },
  { code: 'jazzcash', label: 'JazzCash' },
  { code: 'easypaisa', label: 'EasyPaisa' },
  { code: 'raast', label: 'Raast' },
  { code: 'card', label: 'Card' },
  { code: 'bank', label: 'Bank Transfer' },
] as const;

function fmtRs(val: number): string {
  return `Rs ${Number(val || 0).toLocaleString('en-PK', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function statusPillStyle(status: BillPaymentStatus): {
  bg: string;
  fg: string;
  label: string;
} {
  if (status === 'paid') {
    return { bg: '#E8F6EE', fg: '#14532D', label: 'Paid' };
  }
  if (status === 'partial') {
    return { bg: '#FEF3C7', fg: '#92400E', label: 'Partial' };
  }
  return { bg: '#FDF0EF', fg: '#B42318', label: 'Unpaid' };
}

function billDetailToCompletedSale(b: BillDetailRecord): CompletedSaleRecord {
  return {
    id: b.id,
    billNo: b.billNo,
    billNumber: b.billNumber,
    receiptNumber: b.receiptNumber,
    receiptId: b.receiptId,
    status: b.status,
    shop: b.shop,
    staff: b.staff,
    customer: b.customer
      ? {
          id: b.customer.id,
          name: b.customer.name,
          fullName: b.customer.name,
          phone: b.customer.phone,
          khata: b.customer.khata,
          khataBalance: b.customer.khata,
          last: '',
        }
      : null,
    lines: b.lines,
    parts: b.parts,
    method: b.method,
    count: b.count,
    subtotal: b.subtotal,
    discount: b.discount,
    goods: b.goods,
    fee: b.fee,
    tax: b.tax,
    total: b.total,
    paidAmount: b.paidAmount,
    dueAmount: b.dueAmount,
    received: b.received,
    change: b.change,
    notes: b.notes,
    soldAt: b.soldAt,
    dateLabel: b.dateLabel,
    time: b.time,
  };
}

export default function BillBook({ bill: initialBillProp, size, onNavigate }: BillBookProps) {
  const isCompact = size === 'phone';

  const [listData, setListData] = useState<BillsListResponse | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  // Filters
  const [searchInput, setSearchInput] = useState(initialBillProp ? String(initialBillProp) : '');
  const [debouncedSearch, setDebouncedSearch] = useState(
    initialBillProp ? String(initialBillProp) : ''
  );
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'partial' | 'unpaid'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'cash' | 'khata' | 'digital' | 'split'>(
    'all'
  );
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'highest' | 'lowest' | 'balance'>(
    'newest'
  );
  const [page, setPage] = useState(1);

  // Selected bill detail
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [detail, setDetail] = useState<BillDetailRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Printer configuration
  const [printConfig, setPrintConfig] = useState<PrintersBootstrapResponse | null>(null);

  // Record Payment Modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payMethod, setPayMethod] = useState<string>('cash');
  const [payAmount, setPayAmount] = useState<string>('');
  const [payRef, setPayRef] = useState<string>('');
  const [payNote, setPayNote] = useState<string>('');
  const [paySaving, setPaySaving] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  // Feedback toast
  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(t);
  }, [toast]);

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 240);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Hydrate DB printer config once so receipt & invoice printing uses saved settings
  useEffect(() => {
    void loadRuntimePrintConfig().then((cfg) => {
      if (cfg) setPrintConfig(cfg);
    });
  }, []);

  const loadBills = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    const res = await billsApi.listBills({
      q: debouncedSearch || undefined,
      status: statusFilter,
      method: methodFilter,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      sort: sortBy,
      page,
      limit: 25,
    });
    setListLoading(false);
    if (!res.ok || !res.data) {
      setListError(res.error?.message || 'Could not load bills.');
      return;
    }
    setListData(res.data);

    const rows = res.data.bills || [];
    if (rows.length === 0) {
      setSelectedBillId(null);
      setDetail(null);
      return;
    }
    setSelectedBillId((prev) => {
      if (prev && rows.some((r) => r.id === prev)) return prev;
      return isCompact ? null : rows[0].id;
    });
  }, [debouncedSearch, statusFilter, methodFilter, dateFrom, dateTo, sortBy, page, isCompact]);

  useEffect(() => {
    void loadBills();
  }, [loadBills]);

  const loadBillDetail = useCallback(async (billId: string) => {
    setDetailLoading(true);
    setDetailError(null);
    const res = await billsApi.getBillDetail(billId);
    setDetailLoading(false);
    if (!res.ok || !res.data?.bill) {
      setDetailError(res.error?.message || 'Could not load bill details.');
      return;
    }
    setDetail(res.data.bill);
  }, []);

  useEffect(() => {
    if (!selectedBillId) {
      setDetail(null);
      return;
    }
    void loadBillDetail(selectedBillId);
  }, [selectedBillId, loadBillDetail]);

  const defaultPaperWidth = useMemo<58 | 80 | 210>(() => {
    const w = printConfig?.receiptSettings?.paperWidthMm;
    if (w === 58 || w === 210) return w;
    return 80;
  }, [printConfig]);

  const handlePrint = async (format: 58 | 80 | 210) => {
    if (!detail) return;
    try {
      const saleObj = billDetailToCompletedSale(detail);
      const msg = printBillInvoiceDirect(saleObj, format, true);
      showToast(msg);
      void printersApi.logPrintJob({
        printerId: printConfig?.defaultReceiptPrinter?.id || null,
        documentType: format === 210 ? 'invoice' : 'receipt',
        referenceLabel: `Bill #${detail.billNo} (${detail.receiptNumber})`,
        mediaSize: format === 210 ? 'A4' : `${format}mm`,
        copies: printConfig?.receiptSettings?.copies || 1,
        saleId: detail.id,
        status: 'dialog_opened',
      });
    } catch (err: any) {
      showToast(err?.message || 'Could not open print dialog.');
    }
  };

  const handleDownload = (format: 58 | 80 | 210) => {
    if (!detail) return;
    try {
      const saleObj = billDetailToCompletedSale(detail);
      const msg = downloadBillInvoice(saleObj, format, true);
      showToast(msg);
      void printersApi.logPrintJob({
        printerId: printConfig?.defaultReceiptPrinter?.id || null,
        documentType: format === 210 ? 'invoice' : 'receipt',
        referenceLabel: `Bill #${detail.billNo} download`,
        mediaSize: format === 210 ? 'A4' : `${format}mm`,
        copies: 1,
        saleId: detail.id,
        status: 'downloaded',
      });
    } catch (err: any) {
      showToast(err?.message || 'Could not download invoice.');
    }
  };

  const handleShare = async () => {
    if (!detail) return;
    const summaryText = [
      `${detail.shop.name} — Bill #${detail.billNo} (${detail.receiptNumber})`,
      `Date: ${detail.dateLabel} ${detail.time}`,
      `Customer: ${detail.customer ? `${detail.customer.name}${detail.customer.phone ? ` (${detail.customer.phone})` : ''}` : 'Walk-in'}`,
      `Items (${detail.count}): ${detail.lines.map((l) => `${l.name} x${l.qty}`).join(', ')}`,
      `Total: ${fmtRs(detail.total)} | Paid: ${fmtRs(detail.paidAmount)} | Balance Due: ${fmtRs(detail.dueAmount)}`,
    ].join('\n');

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `Bill #${detail.billNo} — ${detail.shop.name}`,
          text: summaryText,
        });
        showToast('Bill summary shared.');
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summaryText);
        showToast('Bill summary copied to clipboard.');
        return;
      }
      showToast('Share not supported in this browser; use Download instead.');
    } catch {
      // user cancelled share dialog
    }
  };

  const openPaymentModal = () => {
    if (!detail || detail.dueAmount <= 0) return;
    setPayMethod('cash');
    setPayAmount(String(detail.dueAmount));
    setPayRef('');
    setPayNote('');
    setPayError(null);
    setPayModalOpen(true);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setPayError(null);

    const parsed = Math.round(Number(payAmount) * 100) / 100;
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setPayError('Enter a valid payment amount greater than Rs 0.');
      return;
    }
    if (parsed > detail.dueAmount + 0.009) {
      setPayError(`Amount cannot exceed remaining balance (${fmtRs(detail.dueAmount)}).`);
      return;
    }

    setPaySaving(true);
    const res = await billsApi.recordPayment(detail.id, {
      methodCode: payMethod,
      amount: parsed,
      referenceNo: payRef.trim() || undefined,
      note: payNote.trim() || undefined,
    });
    setPaySaving(false);

    if (!res.ok || !res.data?.bill) {
      setPayError(res.error?.message || 'Could not record payment.');
      return;
    }

    setDetail(res.data.bill);
    setPayModalOpen(false);
    showToast(`Recorded ${fmtRs(parsed)} payment on Bill #${detail.billNo}.`);
    void loadBills();
  };

  const summary = listData?.summary || {
    totalBills: 0,
    totalSales: 0,
    collectedTotal: 0,
    paidBills: 0,
    partiallyPaidBills: 0,
    unpaidBills: 0,
    outstandingBalance: 0,
  };
  const bills: BillListItem[] = listData?.bills || [];
  const pagination = listData?.pagination || { page: 1, limit: 25, totalCount: 0, totalPages: 1 };

  const hasActiveFilters = Boolean(
    searchInput || statusFilter !== 'all' || methodFilter !== 'all' || dateFrom || dateTo
  );

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('all');
    setMethodFilter('all');
    setDateFrom('');
    setDateTo('');
    setSortBy('newest');
    setPage(1);
  };

  return (
    <div
      style={{
        height: '100%',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: '#F1E4D1',
        color: '#162660',
        fontFamily: "Outfit, 'Segoe UI', Roboto, system-ui, sans-serif",
        overflow: 'hidden',
      }}
    >
      {/* Header & KPI Strip */}
      <div
        style={{
          flex: 'none',
          padding: isCompact ? '14px 14px 10px' : '18px 24px 14px',
          borderBottom: '1px solid #E9E1D5',
          background: '#F8F2E9',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: isCompact ? '20px' : '24px', fontWeight: 700 }}>
              Bill Book
            </h1>
            <p style={{ margin: '2px 0 0', fontSize: '13.5px', color: '#5B6585' }}>
              {listData?.shop?.name
                ? `${listData.shop.name} · ${listData.shop.branchName} · `
                : ''}
              All sales bills, payment history, balances, and printable invoices.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {onNavigate ? (
              <button
                type="button"
                onClick={() => onNavigate('printers')}
                style={{
                  height: '38px',
                  padding: '0 13px',
                  borderRadius: '10px',
                  border: '1px solid #D9CFC0',
                  background: '#FFFFFF',
                  color: '#162660',
                  fontSize: '13px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                }}
              >
                <Printer size={15} />
                {defaultPaperWidth === 210 ? 'A4 Invoice' : `${defaultPaperWidth}mm Thermal`}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void loadBills()}
              disabled={listLoading}
              style={{
                height: '38px',
                padding: '0 13px',
                borderRadius: '10px',
                border: '1px solid #D9CFC0',
                background: '#FFFFFF',
                color: '#162660',
                fontSize: '13px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={14} />
              Refresh
            </button>
            {onNavigate ? (
              <button
                type="button"
                onClick={() => onNavigate('sell')}
                style={{
                  height: '38px',
                  padding: '0 15px',
                  borderRadius: '10px',
                  border: 0,
                  background: '#162660',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                }}
              >
                <Receipt size={15} />
                New Sale
              </button>
            ) : null}
          </div>
        </div>

        {/* KPI Cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isCompact
              ? 'repeat(2, minmax(0, 1fr))'
              : 'repeat(6, minmax(0, 1fr))',
            gap: '10px',
          }}
        >
          {[
            { label: 'Total Bills', value: String(summary.totalBills), accent: '#162660', bg: '#FFFFFF' },
            { label: 'Total Sales', value: fmtRs(summary.totalSales), accent: '#162660', bg: '#FFFFFF' },
            { label: 'Paid Bills', value: String(summary.paidBills), accent: '#14532D', bg: '#F2FBF5' },
            { label: 'Partial', value: String(summary.partiallyPaidBills), accent: '#92400E', bg: '#FFFBEB' },
            { label: 'Unpaid', value: String(summary.unpaidBills), accent: '#B42318', bg: '#FEF4F3' },
            {
              label: 'Outstanding Due',
              value: fmtRs(summary.outstandingBalance),
              accent: summary.outstandingBalance > 0 ? '#B42318' : '#14532D',
              bg: summary.outstandingBalance > 0 ? '#FEF4F3' : '#F2FBF5',
            },
          ].map((kpi) => (
            <div
              key={kpi.label}
              style={{
                padding: '10px 12px',
                borderRadius: '12px',
                background: kpi.bg,
                border: '1px solid #E9E1D5',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
              }}
            >
              <span style={{ fontSize: '11.5px', fontWeight: 600, color: '#5B6585' }}>
                {kpi.label}
              </span>
              <span
                className="num"
                style={{
                  fontSize: '17px',
                  fontWeight: 700,
                  color: kpi.accent,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {kpi.value}
              </span>
            </div>
          ))}
        </div>

        {/* Filter Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          <div
            style={{
              flex: '1 1 230px',
              minWidth: '200px',
              height: '40px',
              background: '#FFFFFF',
              border: '1px solid #D9CFC0',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '0 10px',
            }}
          >
            <Search size={16} color="#5B6585" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search bill #, receipt #, customer, phone, or ref…"
              style={{
                flex: 1,
                border: 0,
                outline: 0,
                background: 'transparent',
                fontSize: '14px',
                color: '#162660',
                fontFamily: 'inherit',
              }}
            />
            {searchInput ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchInput('')}
                style={{ border: 0, background: 'transparent', cursor: 'pointer', color: '#5B6585', display: 'flex' }}
              >
                <X size={15} />
              </button>
            ) : null}
          </div>

          {/* Payment Status Tabs */}
          <div
            style={{
              display: 'inline-flex',
              background: '#ECE4D8',
              padding: '3px',
              borderRadius: '10px',
              gap: '2px',
            }}
          >
            {(
              [
                ['all', 'All'],
                ['paid', 'Paid'],
                ['partial', 'Partial'],
                ['unpaid', 'Unpaid'],
              ] as const
            ).map(([val, label]) => {
              const active = statusFilter === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setStatusFilter(val);
                    setPage(1);
                  }}
                  style={{
                    height: '34px',
                    padding: '0 11px',
                    border: 0,
                    borderRadius: '8px',
                    background: active ? '#FFFFFF' : 'transparent',
                    color: active ? '#162660' : '#454F70',
                    fontSize: '13px',
                    fontWeight: active ? 700 : 600,
                    cursor: 'pointer',
                    boxShadow: active ? '0 1px 2px rgba(22,38,96,0.1)' : 'none',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <select
            aria-label="Filter by payment method"
            value={methodFilter}
            onChange={(e) => {
              setMethodFilter(e.target.value as any);
              setPage(1);
            }}
            style={{
              height: '40px',
              padding: '0 10px',
              borderRadius: '10px',
              border: '1px solid #D9CFC0',
              background: '#FFFFFF',
              color: '#162660',
              fontSize: '13px',
              fontWeight: 600,
              fontFamily: 'inherit',
            }}
          >
            <option value="all">All Methods</option>
            <option value="cash">Cash</option>
            <option value="khata">Khata / Credit</option>
            <option value="digital">Digital / Bank</option>
            <option value="split">Split Payment</option>
          </select>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <Calendar size={14} color="#5B6585" />
            <input
              type="date"
              aria-label="From date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              style={{
                height: '40px',
                padding: '0 8px',
                borderRadius: '10px',
                border: '1px solid #D9CFC0',
                background: '#FFFFFF',
                color: '#162660',
                fontSize: '12.5px',
                fontFamily: 'inherit',
              }}
            />
            <span style={{ color: '#5B6585', fontSize: '12px' }}>to</span>
            <input
              type="date"
              aria-label="To date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              style={{
                height: '40px',
                padding: '0 8px',
                borderRadius: '10px',
                border: '1px solid #D9CFC0',
                background: '#FFFFFF',
                color: '#162660',
                fontSize: '12.5px',
                fontFamily: 'inherit',
              }}
            />
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <SlidersHorizontal size={14} color="#5B6585" />
            <select
              aria-label="Sort bills"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as any);
                setPage(1);
              }}
              style={{
                height: '40px',
                padding: '0 10px',
                borderRadius: '10px',
                border: '1px solid #D9CFC0',
                background: '#FFFFFF',
                color: '#162660',
                fontSize: '13px',
                fontWeight: 600,
                fontFamily: 'inherit',
              }}
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="highest">Highest Total</option>
              <option value="lowest">Lowest Total</option>
              <option value="balance">Highest Due Balance</option>
            </select>
          </div>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              style={{
                height: '40px',
                padding: '0 12px',
                borderRadius: '10px',
                border: '1px solid #D9CFC0',
                background: '#FFFFFF',
                color: '#B42318',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Clear Filters
            </button>
          ) : null}
        </div>
      </div>

      {/* Main Split Body */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: isCompact ? '1fr' : 'minmax(340px, 430px) minmax(0, 1fr)',
          overflow: 'hidden',
        }}
      >
        {/* Left Pane: Bills List */}
        {(!isCompact || !selectedBillId) ? (
          <section
            aria-label="Bills list"
            style={{
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              borderRight: isCompact ? 0 : '1px solid #E9E1D5',
              background: '#FAF6F0',
            }}
          >
            <div style={{ flex: 1, overflowY: 'auto', padding: '12px' }}>
              {listError ? (
                <div
                  role="alert"
                  style={{
                    padding: '14px',
                    borderRadius: '12px',
                    background: '#FDF0EF',
                    border: '1px solid #F4B9B4',
                    color: '#B42318',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    fontSize: '13.5px',
                  }}
                >
                  <AlertCircle size={18} />
                  <span>{listError}</span>
                </div>
              ) : listLoading ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <div
                      key={n}
                      style={{
                        height: '86px',
                        borderRadius: '14px',
                        background: '#FFFFFF',
                        border: '1px solid #E9E1D5',
                        opacity: 0.65,
                      }}
                    />
                  ))}
                </div>
              ) : bills.length === 0 ? (
                <div
                  style={{
                    padding: '36px 20px',
                    textAlign: 'center',
                    background: '#FFFFFF',
                    border: '1px dashed #C8BCAA',
                    borderRadius: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <Receipt size={28} color="#5B6585" />
                  <div style={{ fontSize: '16px', fontWeight: 700 }}>
                    {hasActiveFilters ? 'No matching bills found' : 'No bills recorded yet'}
                  </div>
                  <div style={{ fontSize: '13.5px', color: '#5B6585', maxWidth: '280px' }}>
                    {hasActiveFilters
                      ? 'Adjust your search query, payment status, or date range.'
                      : 'Completed sales from the Sell register automatically appear here.'}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {bills.map((b) => {
                    const selected = b.id === selectedBillId;
                    const pill = statusPillStyle(b.paymentStatus);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelectedBillId(b.id)}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '13px 14px',
                          borderRadius: '14px',
                          border: selected ? '2px solid #162660' : '1px solid #E9E1D5',
                          background: selected ? '#EEF5FE' : '#FFFFFF',
                          color: '#162660',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px',
                          transition: 'background 0.15s ease',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                            <span className="num" style={{ fontWeight: 700, fontSize: '15px' }}>
                              Bill #{b.billNo}
                            </span>
                            <span
                              style={{
                                fontSize: '11.5px',
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: '999px',
                                background: pill.bg,
                                color: pill.fg,
                              }}
                            >
                              {pill.label}
                            </span>
                          </div>
                          <span className="num" style={{ fontWeight: 700, fontSize: '15.5px' }}>
                            {fmtRs(b.total)}
                          </span>
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            fontSize: '13px',
                            color: '#454F70',
                          }}
                        >
                          <span
                            style={{
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              fontWeight: 600,
                            }}
                          >
                            {b.customer?.name || 'Walk-in Customer'}
                            {b.customer?.phone ? ` · ${b.customer.phone}` : ''}
                          </span>
                          <span style={{ whiteSpace: 'nowrap', color: '#5B6585' }}>
                            {b.method} · {b.itemCount} {b.itemCount === 1 ? 'item' : 'items'}
                          </span>
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            fontSize: '12px',
                            color: '#5B6585',
                          }}
                        >
                          <span>
                            {b.dateLabel} · {b.timeLabel} · {b.staff}
                          </span>
                          {b.dueAmount > 0 ? (
                            <span className="num" style={{ fontWeight: 700, color: '#B42318' }}>
                              Due {fmtRs(b.dueAmount)}
                            </span>
                          ) : (
                            <span style={{ color: '#14532D', fontWeight: 600 }}>Settled</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Pagination Footer */}
            <div
              style={{
                flex: 'none',
                padding: '10px 14px',
                borderTop: '1px solid #E9E1D5',
                background: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '13px',
                color: '#5B6585',
              }}
            >
              <span>
                Showing {bills.length} of {pagination.totalCount} bill
                {pagination.totalCount === 1 ? '' : 's'}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    border: '1px solid #D9CFC0',
                    background: '#FFFFFF',
                    color: '#162660',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: pagination.page <= 1 ? 0.45 : 1,
                    cursor: pagination.page <= 1 ? 'not-allowed' : 'pointer',
                  }}
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="num" style={{ fontWeight: 600, color: '#162660' }}>
                  {pagination.page} / {pagination.totalPages}
                </span>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    border: '1px solid #D9CFC0',
                    background: '#FFFFFF',
                    color: '#162660',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: pagination.page >= pagination.totalPages ? 0.45 : 1,
                    cursor: pagination.page >= pagination.totalPages ? 'not-allowed' : 'pointer',
                  }}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {/* Right Pane: Bill Detail & Payment History */}
        {(!isCompact || selectedBillId) ? (
          <section
            aria-label="Bill details"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              padding: isCompact ? '14px' : '20px 24px',
              background: '#F1E4D1',
            }}
          >
            {isCompact && selectedBillId ? (
              <button
                type="button"
                onClick={() => setSelectedBillId(null)}
                style={{
                  marginBottom: '12px',
                  height: '36px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  border: '1px solid #D9CFC0',
                  background: '#FFFFFF',
                  color: '#162660',
                  fontSize: '13px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                }}
              >
                <ChevronLeft size={16} /> Back to Bills
              </button>
            ) : null}

            {!selectedBillId ? (
              <div
                style={{
                  height: '100%',
                  minHeight: '300px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#5B6585',
                  gap: '10px',
                }}
              >
                <FileText size={32} />
                <div style={{ fontSize: '15px', fontWeight: 600 }}>
                  Select a bill from the list to inspect its full invoice and payment history.
                </div>
              </div>
            ) : detailLoading ? (
              <div
                style={{
                  padding: '28px',
                  borderRadius: '18px',
                  background: '#FFFFFF',
                  border: '1px solid #E9E1D5',
                  textAlign: 'center',
                  color: '#5B6585',
                }}
              >
                Loading bill details…
              </div>
            ) : detailError || !detail ? (
              <div
                role="alert"
                style={{
                  padding: '18px',
                  borderRadius: '14px',
                  background: '#FDF0EF',
                  border: '1px solid #F4B9B4',
                  color: '#B42318',
                }}
              >
                {detailError || 'Bill details unavailable.'}
              </div>
            ) : (
              <div style={{ maxWidth: '860px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Top Invoice Header Card */}
                <div
                  style={{
                    background: '#FFFFFF',
                    borderRadius: '18px',
                    border: '1px solid #E9E1D5',
                    padding: '18px 20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <h2 style={{ margin: 0, fontSize: '22px', fontWeight: 700 }}>
                          Bill #{detail.billNo}
                        </h2>
                        <span
                          style={{
                            fontSize: '12px',
                            fontWeight: 700,
                            padding: '3px 10px',
                            borderRadius: '999px',
                            background: statusPillStyle(detail.paymentStatus).bg,
                            color: statusPillStyle(detail.paymentStatus).fg,
                          }}
                        >
                          {statusPillStyle(detail.paymentStatus).label}
                        </span>
                        <span
                          className="mono"
                          style={{
                            fontSize: '12.5px',
                            color: '#5B6585',
                            background: '#F6F0E7',
                            padding: '3px 9px',
                            borderRadius: '8px',
                          }}
                        >
                          {detail.receiptNumber}
                        </span>
                      </div>
                      <div
                        style={{
                          marginTop: '6px',
                          fontSize: '13.5px',
                          color: '#5B6585',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '12px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Clock size={14} /> {detail.dateLabel} · {detail.time}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <User size={14} /> Cashier: <b style={{ color: '#162660' }}>{detail.staff}</b>
                        </span>
                      </div>
                    </div>

                    {/* Invoice Action Buttons */}
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {detail.dueAmount > 0 ? (
                        <button
                          type="button"
                          onClick={openPaymentModal}
                          style={{
                            height: '40px',
                            padding: '0 14px',
                            borderRadius: '10px',
                            border: 0,
                            background: '#14532D',
                            color: '#FFFFFF',
                            fontSize: '13.5px',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            cursor: 'pointer',
                          }}
                        >
                          <Wallet size={15} />
                          Record Payment
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => void handlePrint(defaultPaperWidth === 58 ? 58 : 80)}
                        style={{
                          height: '40px',
                          padding: '0 13px',
                          borderRadius: '10px',
                          border: 0,
                          background: '#162660',
                          color: '#FFFFFF',
                          fontSize: '13px',
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          cursor: 'pointer',
                        }}
                      >
                        <Printer size={15} />
                        Print Receipt ({defaultPaperWidth === 58 ? '58mm' : '80mm'})
                      </button>

                      <button
                        type="button"
                        onClick={() => void handlePrint(210)}
                        style={{
                          height: '40px',
                          padding: '0 12px',
                          borderRadius: '10px',
                          border: '1px solid #D9CFC0',
                          background: '#FFFFFF',
                          color: '#162660',
                          fontSize: '13px',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          cursor: 'pointer',
                        }}
                      >
                        <FileText size={14} />
                        A4 Invoice
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownload(defaultPaperWidth)}
                        style={{
                          height: '40px',
                          padding: '0 12px',
                          borderRadius: '10px',
                          border: '1px solid #D9CFC0',
                          background: '#FFFFFF',
                          color: '#162660',
                          fontSize: '13px',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          cursor: 'pointer',
                        }}
                      >
                        <Download size={14} />
                        Download
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleShare()}
                        style={{
                          height: '40px',
                          padding: '0 12px',
                          borderRadius: '10px',
                          border: '1px solid #D9CFC0',
                          background: '#FFFFFF',
                          color: '#162660',
                          fontSize: '13px',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          cursor: 'pointer',
                        }}
                      >
                        <Share2 size={14} />
                        Share
                      </button>
                    </div>
                  </div>

                  {/* Customer & Shop Summary Row */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: isCompact ? '1fr' : '1fr 1fr 1fr',
                      gap: '10px',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      background: '#FAF6F0',
                      border: '1px solid #E9E1D5',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '11.5px', color: '#5B6585', fontWeight: 600 }}>
                        Customer
                      </div>
                      <div style={{ fontSize: '14.5px', fontWeight: 700, marginTop: '2px' }}>
                        {detail.customer?.name || 'Walk-in Customer'}
                      </div>
                      {detail.customer?.phone ? (
                        <div style={{ fontSize: '12.5px', color: '#5B6585' }}>
                          {detail.customer.phone}
                        </div>
                      ) : null}
                    </div>
                    <div>
                      <div style={{ fontSize: '11.5px', color: '#5B6585', fontWeight: 600 }}>
                        Store &amp; Branch
                      </div>
                      <div style={{ fontSize: '14.5px', fontWeight: 700, marginTop: '2px' }}>
                        {detail.shop.name}
                      </div>
                      <div style={{ fontSize: '12.5px', color: '#5B6585' }}>
                        {[detail.shop.branch, detail.shop.city].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    <div style={{ textAlign: isCompact ? 'left' : 'right' }}>
                      <div style={{ fontSize: '11.5px', color: '#5B6585', fontWeight: 600 }}>
                        Balance Summary
                      </div>
                      <div className="num" style={{ fontSize: '15px', fontWeight: 700, marginTop: '2px' }}>
                        Paid {fmtRs(detail.paidAmount)} / {fmtRs(detail.total)}
                      </div>
                      <div
                        className="num"
                        style={{
                          fontSize: '13px',
                          fontWeight: 700,
                          color: detail.dueAmount > 0 ? '#B42318' : '#14532D',
                        }}
                      >
                        {detail.dueAmount > 0
                          ? `Remaining Due: ${fmtRs(detail.dueAmount)}`
                          : 'Paid in full'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Line Items Snapshot Table */}
                <div
                  style={{
                    background: '#FFFFFF',
                    borderRadius: '18px',
                    border: '1px solid #E9E1D5',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      padding: '14px 18px',
                      borderBottom: '1px solid #E9E1D5',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>
                      Purchased Items ({detail.count})
                    </h3>
                    <span style={{ fontSize: '12px', color: '#5B6585' }}>
                      Historical invoice snapshot
                    </span>
                  </div>

                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
                      <thead>
                        <tr style={{ background: '#F8F2E9', color: '#5B6585', textAlign: 'left' }}>
                          <th style={{ padding: '10px 16px', fontWeight: 600 }}>Item &amp; Variant</th>
                          <th style={{ padding: '10px 12px', fontWeight: 600, textAlign: 'right' }}>Qty</th>
                          <th style={{ padding: '10px 12px', fontWeight: 600, textAlign: 'right' }}>Unit Price</th>
                          <th style={{ padding: '10px 12px', fontWeight: 600, textAlign: 'right' }}>Discount</th>
                          <th style={{ padding: '10px 16px', fontWeight: 600, textAlign: 'right' }}>Line Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.lines.map((line) => (
                          <tr key={line.id} style={{ borderTop: '1px solid #F0EAE0' }}>
                            <td style={{ padding: '11px 16px' }}>
                              <div style={{ fontWeight: 700 }}>{line.name}</div>
                              <div style={{ fontSize: '12px', color: '#5B6585' }}>
                                {[line.variant, line.sku].filter(Boolean).join(' · ') || 'Standard'}
                              </div>
                              {line.note ? (
                                <div style={{ fontSize: '12px', color: '#2E46A0', marginTop: '2px' }}>
                                  Note: {line.note}
                                </div>
                              ) : null}
                            </td>
                            <td className="num" style={{ padding: '11px 12px', textAlign: 'right', fontWeight: 600 }}>
                              {line.qty}
                            </td>
                            <td className="num" style={{ padding: '11px 12px', textAlign: 'right' }}>
                              {fmtRs(line.price)}
                            </td>
                            <td className="num" style={{ padding: '11px 12px', textAlign: 'right', color: '#5B6585' }}>
                              {line.disc > 0 ? `-${fmtRs(line.disc)}` : '—'}
                            </td>
                            <td className="num" style={{ padding: '11px 16px', textAlign: 'right', fontWeight: 700 }}>
                              {fmtRs(line.total)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Financial Breakdown */}
                  <div
                    style={{
                      padding: '14px 18px',
                      borderTop: '1px solid #E9E1D5',
                      background: '#FAF6F0',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-end',
                      gap: '5px',
                      fontSize: '14px',
                    }}
                  >
                    <div style={{ width: '260px', maxWidth: '100%', display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#5B6585' }}>Subtotal</span>
                      <span className="num" style={{ fontWeight: 600 }}>{fmtRs(detail.subtotal)}</span>
                    </div>
                    {detail.discount > 0 ? (
                      <div style={{ width: '260px', maxWidth: '100%', display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#5B6585' }}>Total Discount</span>
                        <span className="num" style={{ fontWeight: 600, color: '#14532D' }}>
                          -{fmtRs(detail.discount)}
                        </span>
                      </div>
                    ) : null}
                    {detail.tax > 0 ? (
                      <div style={{ width: '260px', maxWidth: '100%', display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#5B6585' }}>Tax</span>
                        <span className="num" style={{ fontWeight: 600 }}>{fmtRs(detail.tax)}</span>
                      </div>
                    ) : null}
                    <div
                      style={{
                        width: '260px',
                        maxWidth: '100%',
                        display: 'flex',
                        justifyContent: 'space-between',
                        paddingTop: '8px',
                        marginTop: '4px',
                        borderTop: '1px dashed #C8BCAA',
                        fontSize: '17px',
                        fontWeight: 700,
                      }}
                    >
                      <span>Grand Total</span>
                      <span className="num">{fmtRs(detail.total)}</span>
                    </div>
                  </div>
                </div>

                {/* Payment History Card */}
                <div
                  style={{
                    background: '#FFFFFF',
                    borderRadius: '18px',
                    border: '1px solid #E9E1D5',
                    padding: '16px 18px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>
                      Payment History ({detail.parts.length})
                    </h3>
                    {detail.dueAmount > 0 ? (
                      <button
                        type="button"
                        onClick={openPaymentModal}
                        style={{
                          height: '34px',
                          padding: '0 12px',
                          borderRadius: '9px',
                          border: '1px solid #14532D',
                          background: '#E8F6EE',
                          color: '#14532D',
                          fontSize: '12.5px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        + Collect Balance ({fmtRs(detail.dueAmount)})
                      </button>
                    ) : (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '12.5px',
                          fontWeight: 700,
                          color: '#14532D',
                        }}
                      >
                        <CheckCircle2 size={15} /> Balance Cleared
                      </span>
                    )}
                  </div>

                  {detail.parts.length === 0 ? (
                    <div style={{ fontSize: '13.5px', color: '#5B6585' }}>
                      No cash or digital payments recorded yet.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {detail.parts.map((pt) => (
                        <div
                          key={pt.id}
                          style={{
                            padding: '10px 14px',
                            borderRadius: '12px',
                            background: '#FAF6F0',
                            border: '1px solid #E9E1D5',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '12px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <span
                              style={{
                                width: '34px',
                                height: '34px',
                                borderRadius: '999px',
                                background: '#FFFFFF',
                                border: '1px solid #E9E1D5',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: '#162660',
                              }}
                            >
                              {pt.methodCode === 'cash' ? <Banknote size={16} /> : <CreditCard size={16} />}
                            </span>
                            <div>
                              <div style={{ fontSize: '14px', fontWeight: 700 }}>
                                {pt.method}
                                {pt.ref ? (
                                  <span style={{ fontWeight: 500, color: '#5B6585' }}> · {pt.ref}</span>
                                ) : null}
                              </div>
                              <div style={{ fontSize: '12px', color: '#5B6585' }}>
                                {pt.paidDateLabel} · {pt.paidTimeLabel}
                              </div>
                            </div>
                          </div>
                          <div className="num" style={{ fontSize: '15px', fontWeight: 700 }}>
                            {fmtRs(pt.amount)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {detail.notes ? (
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: '#EEF5FE',
                        color: '#24398A',
                        fontSize: '13px',
                      }}
                    >
                      <b>Bill Note:</b> {detail.notes}
                    </div>
                  ) : null}
                </div>
              </div>
            )}
          </section>
        ) : null}
      </div>

      {/* Record Additional Payment Modal */}
      {payModalOpen && detail ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="record-payment-title"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 70,
            background: 'rgba(12, 20, 50, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <form
            onSubmit={handleRecordPayment}
            style={{
              width: '100%',
              maxWidth: '460px',
              background: '#FFFFFF',
              borderRadius: '20px',
              border: '1px solid #E9E1D5',
              boxShadow: '0 20px 50px rgba(12,20,50,0.28)',
              padding: '22px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 id="record-payment-title" style={{ margin: 0, fontSize: '19px', fontWeight: 700 }}>
                  Record Payment — Bill #{detail.billNo}
                </h2>
                <div style={{ fontSize: '13px', color: '#5B6585', marginTop: '2px' }}>
                  Remaining balance: <b style={{ color: '#B42318' }}>{fmtRs(detail.dueAmount)}</b>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setPayModalOpen(false)}
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '999px',
                  border: 0,
                  background: '#F6F0E7',
                  color: '#162660',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {payError ? (
              <div
                role="alert"
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: '#FDF0EF',
                  border: '1px solid #F4B9B4',
                  color: '#B42318',
                  fontSize: '13px',
                  fontWeight: 600,
                }}
              >
                {payError}
              </div>
            ) : null}

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                Payment Method
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                {PAYMENT_METHOD_OPTIONS.map((m) => {
                  const active = payMethod === m.code;
                  return (
                    <button
                      key={m.code}
                      type="button"
                      onClick={() => setPayMethod(m.code)}
                      style={{
                        height: '38px',
                        borderRadius: '10px',
                        border: active ? '2px solid #162660' : '1px solid #D9CFC0',
                        background: active ? '#EEF5FE' : '#FFFFFF',
                        color: '#162660',
                        fontSize: '13px',
                        fontWeight: active ? 700 : 600,
                        cursor: 'pointer',
                      }}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label htmlFor="bill-pay-amount" style={{ fontSize: '12.5px', fontWeight: 700 }}>
                  Amount Received (PKR)
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setPayAmount(String(Math.round((detail.dueAmount / 2) * 100) / 100))}
                    style={{
                      border: '1px solid #D9CFC0',
                      background: '#FAF6F0',
                      borderRadius: '6px',
                      padding: '2px 8px',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      color: '#162660',
                      cursor: 'pointer',
                    }}
                  >
                    50%
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayAmount(String(detail.dueAmount))}
                    style={{
                      border: '1px solid #162660',
                      background: '#EEF5FE',
                      borderRadius: '6px',
                      padding: '2px 8px',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: '#162660',
                      cursor: 'pointer',
                    }}
                  >
                    Full Balance
                  </button>
                </div>
              </div>
              <input
                id="bill-pay-amount"
                type="number"
                step="0.01"
                min="1"
                max={detail.dueAmount}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                style={{
                  width: '100%',
                  height: '44px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  border: '1px solid #D9CFC0',
                  fontSize: '16px',
                  fontWeight: 700,
                  color: '#162660',
                  fontFamily: 'inherit',
                }}
              />
            </div>

            <div>
              <label htmlFor="bill-pay-ref" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                Transaction Reference (optional)
              </label>
              <input
                id="bill-pay-ref"
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="e.g., TID-99210 or receipt slip #"
                style={{
                  width: '100%',
                  height: '40px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  border: '1px solid #D9CFC0',
                  fontSize: '14px',
                  color: '#162660',
                  fontFamily: 'inherit',
                }}
              />
            </div>

            <div>
              <label htmlFor="bill-pay-note" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                Note (optional)
              </label>
              <input
                id="bill-pay-note"
                type="text"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="Optional note for this payment"
                style={{
                  width: '100%',
                  height: '40px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  border: '1px solid #D9CFC0',
                  fontSize: '14px',
                  color: '#162660',
                  fontFamily: 'inherit',
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                style={{
                  flex: 1,
                  height: '44px',
                  borderRadius: '12px',
                  border: '1px solid #D9CFC0',
                  background: '#FFFFFF',
                  color: '#162660',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={paySaving}
                style={{
                  flex: 1.4,
                  height: '44px',
                  borderRadius: '12px',
                  border: 0,
                  background: '#162660',
                  color: '#FFFFFF',
                  fontSize: '14.5px',
                  fontWeight: 700,
                  cursor: paySaving ? 'not-allowed' : 'pointer',
                  opacity: paySaving ? 0.7 : 1,
                }}
              >
                {paySaving ? 'Saving Payment…' : 'Confirm Payment'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Floating Toast */}
      {toast ? (
        <div
          role="status"
          style={{
            position: 'fixed',
            left: '16px',
            right: '16px',
            bottom: '20px',
            zIndex: 80,
            display: 'flex',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              minHeight: '44px',
              display: 'inline-flex',
              alignItems: 'center',
              padding: '8px 16px',
              borderRadius: '12px',
              background: '#162660',
              color: '#FFFFFF',
              fontSize: '13.5px',
              fontWeight: 600,
              boxShadow: '0 12px 28px rgba(12,20,50,0.28)',
            }}
          >
            {toast}
          </span>
        </div>
      ) : null}
    </div>
  );
}
