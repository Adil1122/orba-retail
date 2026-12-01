'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { ReferenceLabelJob } from '@/lib/labelDesignEngine';
import type { PrintJobEntry } from '@/lib/printersApi';

export interface BarcodeHistoryRecord {
  id: string;
  kind: 'print' | 'alias' | 'cancel' | 'batch';
  at: string;
  title: string;
  detail: string;
  lines: string[];
}

export interface BarcodePrintHistoryDialogProps {
  open: boolean;
  onClose: () => void;
  sessionJobs: ReferenceLabelJob[];
  printJobs: PrintJobEntry[];
  batches: any[];
  barcodes: any[];
}

export default function BarcodePrintHistoryDialog({
  open,
  onClose,
  sessionJobs,
  printJobs,
  batches,
  barcodes,
}: BarcodePrintHistoryDialogProps) {
  const [search, setSearch] = useState('');
  const [eventType, setEventType] = useState<'all' | 'print' | 'alias' | 'cancel' | 'batch'>('all');

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const records = useMemo<BarcodeHistoryRecord[]>(() => {
    const out: BarcodeHistoryRecord[] = [];

    for (const j of sessionJobs) {
      out.push({
        id: `sess-${j.id}`,
        kind: 'print',
        at: j.created,
        title: `${j.id} · ${j.status}`,
        detail: `${j.reason} · ${j.total} requested · ${j.confirmed ?? 'unverified'} good`,
        lines: j.lines.map(
          (l, idx) =>
            `${l.code} · ${l.name} · ${l.q} requested / ${j.counts?.[idx] ?? 'unverified'} good`
        ),
      });
    }

    for (const pj of printJobs) {
      if (pj.documentType !== 'label' && pj.documentType !== 'test_label') continue;
      out.push({
        id: `pj-${pj.id}`,
        kind: 'print',
        at: pj.createdAt,
        title: `${pj.referenceLabel} · ${pj.status}`,
        detail: `${pj.mediaSize} · ${pj.copies} copies`,
        lines: [],
      });
    }

    for (const b of batches) {
      const isCancelled = b.status === 'cancelled' || Number(b.cancelledQty || 0) > 0;
      if (isCancelled) {
        out.push({
          id: `can-${b.id}`,
          kind: 'cancel',
          at: b.createdAt,
          title: `Pending labels cancelled · ${b.batchNumber}`,
          detail: `${b.cancelledQty || b.requestedQty} cancelled${b.notes ? ` · ${b.notes}` : ''}`,
          lines: (b.items || []).map(
            (it: any) =>
              `${it.barcode || it.sku} · ${it.productName} · ${it.cancelledQty || 0} cancelled`
          ),
        });
      }
      out.push({
        id: `bat-${b.id}`,
        kind: 'batch',
        at: b.printedAt || b.createdAt,
        title: `${b.batchNumber} · ${b.status}`,
        detail: `${b.sourceType || 'stock'} · ${b.requestedQty} requested · ${b.printedQty} printed · ${b.remainingQty} remaining`,
        lines: (b.items || []).map(
          (it: any) =>
            `${it.barcode || it.sku} · ${it.productName}${it.variantLabel ? ` (${it.variantLabel})` : ''} · ${it.printedQty}/${it.requestedQty} printed`
        ),
      });
    }

    for (const bc of barcodes.slice(0, 60)) {
      out.push({
        id: `bc-${bc.id}`,
        kind: 'alias',
        at: bc.createdAt || new Date(0).toISOString(),
        title: `Barcode ${bc.barcodeSource === 'manual' ? 'linked' : 'assigned'}`,
        detail: `${bc.barcode} → ${bc.productName}${bc.variantLabel ? ` · ${bc.variantLabel}` : ''}`,
        lines: [],
      });
    }

    out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return out;
  }, [sessionJobs, printJobs, batches, barcodes]);

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    return records.filter((r) => {
      if (eventType !== 'all' && r.kind !== eventType) return false;
      if (!q) return true;
      return [r.title, r.detail, ...r.lines].join(' ').toUpperCase().includes(q);
    });
  }, [records, search, eventType]);

  if (!open) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: '#111E5088',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '12px',
      }}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id="m5-history-dialog"
        className="sf-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="m5-history-title"
        style={{
          display: 'grid',
          margin: 0,
          width: 'min(560px, calc(100vw - 16px))',
          maxHeight: 'calc(100dvh - 24px)',
          overflow: 'auto',
          background: '#FAF6F0',
          color: '#162660',
          border: '1px solid #D9CFC0',
          borderRadius: '18px',
          padding: '16px',
          gap: '12px',
          fontFamily: "Outfit, 'Segoe UI', Roboto, system-ui, sans-serif",
          boxShadow: '0 24px 60px rgba(17, 30, 80, 0.28)',
        }}
      >
        <div className="sf-head">
          <h2 id="m5-history-title" style={{ margin: 0, fontSize: '20px', fontWeight: 600 }}>
            Barcode &amp; print history
          </h2>
          <button
            type="button"
            className="sf-close"
            aria-label="Close history dialog"
            onClick={onClose}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '40px',
              height: '40px',
              border: '1px solid #D9CFC0',
              borderRadius: '10px',
              background: '#ffffff',
              color: '#162660',
              cursor: 'pointer',
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="sf-body" style={{ display: 'grid', gap: '12px' }}>
          <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 500 }}>
            Search history
            <input
              id="m5-history-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Barcode, product, job or reason"
            />
          </label>

          <label style={{ display: 'grid', gap: '4px', fontSize: '13px', fontWeight: 500 }}>
            Event type
            <select
              id="m5-history-type"
              value={eventType}
              onChange={(e) =>
                setEventType(e.target.value as 'all' | 'print' | 'alias' | 'cancel' | 'batch')
              }
            >
              <option value="all">All events</option>
              <option value="print">Print jobs</option>
              <option value="batch">Stock label batches</option>
              <option value="alias">Assigned barcodes</option>
              <option value="cancel">Pending label cancellations</option>
            </select>
          </label>

          <div id="m5-history-list" style={{ display: 'grid', gap: '8px', maxHeight: '340px', overflowY: 'auto' }}>
            <p className="sf-help" style={{ margin: 0 }}>
              {filtered.length} matching event{filtered.length === 1 ? '' : 's'} · latest 100 shown
            </p>
            {filtered.length === 0 ? (
              <div className="m5-match">
                <span style={{ color: '#5B6585', fontSize: '13px' }}>No matching events found.</span>
              </div>
            ) : (
              filtered.slice(0, 100).map((r) => (
                <div key={r.id} className="m5-match">
                  <small>
                    {r.at && r.at !== new Date(0).toISOString()
                      ? new Date(r.at).toLocaleString()
                      : 'Stock registry'}
                  </small>
                  <b>{r.title}</b>
                  <span>{r.detail}</span>
                  {r.lines.map((line, i) => (
                    <small key={i}>{line}</small>
                  ))}
                </div>
              ))
            )}
          </div>

          <button
            type="button"
            id="m5-history-back"
            onClick={onClose}
            style={{
              minHeight: '44px',
              borderRadius: '10px',
              border: '1px solid #D9CFC0',
              background: '#ffffff',
              color: '#162660',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Close history
          </button>

          <p className="sf-help" style={{ margin: 0 }}>
            Good copies are operator-confirmed, not hardware-verified. No print event changes inventory.
          </p>
        </div>
      </div>
    </div>
  );
}
