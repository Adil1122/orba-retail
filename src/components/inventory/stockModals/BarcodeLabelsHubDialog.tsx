'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { stockApi } from '@/lib/stockApi';
import {
  productUnitPlural,
  type StockProduct,
  type StockVariant,
} from '../stockTypes';
import { SfDialogShell } from './SfDialogShell';

interface BarcodeLabelsHubDialogProps {
  open: boolean;
  products: StockProduct[];
  onClose: () => void;
  onChanged: (msg?: string) => void;
  onOpenProduct: (productId: string, variantId?: string) => void;
  onOpenReceive: (opts: { productId: string; variantId: string }) => void;
  onOpenV21Op: (tab: string, variantId?: string) => void;
  onOpenLabels: (opts: { tab?: 'pending' | 'barcodes' | 'new_batch'; productId?: string; variantId?: string }) => void;
  onOpenHistory: (productId: string, productName: string) => void;
  onAddProduct: () => void;
}

interface MatchedVariantRow {
  product: StockProduct;
  variant: StockVariant;
}

/**
 * Exact reproduction of m5Hub() (#m5-barcode / M5) & m5LinkUnknown() from
 * Orba_Retail_M14_Logic_Fixed.html, backed by real product barcodes & label batch APIs.
 */
export function BarcodeLabelsHubDialog({
  open,
  products,
  onClose,
  onChanged,
  onOpenProduct,
  onOpenReceive,
  onOpenV21Op,
  onOpenLabels,
  onOpenHistory,
  onAddProduct,
}: BarcodeLabelsHubDialogProps) {
  const [scanInput, setScanInput] = useState('');
  const [searched, setSearched] = useState(false);
  const [matches, setMatches] = useState<MatchedVariantRow[]>([]);
  const [selected, setSelected] = useState<MatchedVariantRow | null>(null);
  const [linkMode, setLinkMode] = useState(false);
  const [linkSearch, setLinkSearch] = useState('');
  const [historyMode, setHistoryMode] = useState(false);
  const [batches, setBatches] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    if (open) {
      setScanInput('');
      setSearched(false);
      setMatches([]);
      setSelected(null);
      setLinkMode(false);
      setLinkSearch('');
      setHistoryMode(false);
      setMsg(null);
      setIsError(false);
    }
  }, [open]);

  const flatRows = useMemo<MatchedVariantRow[]>(() => {
    const out: MatchedVariantRow[] = [];
    for (const p of products) {
      for (const v of p.variants) {
        out.push({ product: p, variant: v });
      }
    }
    return out;
  }, [products]);

  const handleFind = () => {
    const q = scanInput.trim().toLowerCase();
    setMsg(null);
    setIsError(false);
    setSelected(null);
    if (!q) {
      setSearched(true);
      setMatches([]);
      return;
    }
    // Exact barcode or SKU match first
    const exact = flatRows.filter(({ product, variant }) => {
      const codes = [
        variant.barcode,
        variant.sku,
        product.sku,
        ...(variant.barcodes || []).map((b) => b.barcode),
      ]
        .filter(Boolean)
        .map((c) => String(c).toLowerCase());
      return codes.includes(q);
    });
    if (exact.length === 1) {
      setMatches(exact);
      setSelected(exact[0]);
      setSearched(true);
      return;
    }
    const tokens = q.split(/\s+/);
    const fuzzy =
      exact.length > 0
        ? exact
        : flatRows.filter(({ product, variant }) => {
            const hay = [
              product.name,
              product.sku,
              variant.colourName,
              variant.sizeName,
              variant.barcode,
              variant.sku,
              ...(variant.barcodes || []).map((b) => b.barcode),
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            return tokens.every((t) => hay.includes(t));
          });
    setMatches(fuzzy.slice(0, 30));
    setSelected(fuzzy.length === 1 ? fuzzy[0] : null);
    setSearched(true);
  };

  const handleLinkToVariant = async (row: MatchedVariantRow) => {
    const code = scanInput.trim().toUpperCase();
    if (!/^[A-Z0-9._-]{4,48}$/.test(code)) {
      setMsg('Use 4–48 letters, digits, dots, hyphens or underscores.');
      setIsError(true);
      return;
    }
    setSaving(true);
    const res = await stockApi.generateOrAssignBarcode({
      variantId: row.variant.id,
      barcode: code,
      barcodeType: 'custom',
      makePrimary: false,
    });
    setSaving(false);
    if (!res.ok) {
      setMsg(res.error?.message || 'Could not link barcode.');
      setIsError(true);
      return;
    }
    setLinkMode(false);
    setSelected(row);
    setIsError(false);
    setMsg(`Linked ${code} to ${row.product.name}.`);
    onChanged('Supplier barcode linked.');
  };

  const openHistory = async () => {
    setHistoryMode(true);
    const res = await stockApi.listLabelBatches({ status: 'all' });
    if (res.ok) setBatches(res.data?.batches || []);
  };

  if (linkMode) {
    const q = linkSearch.trim().toLowerCase();
    const candidates = flatRows
      .filter(({ product, variant }) => {
        if (product.archivedAt) return false;
        if (!q) return true;
        return `${product.name} ${product.sku} ${variant.colourName || ''} ${variant.sizeName} ${variant.barcode || ''}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 40);

    return (
      <SfDialogShell
        open={open}
        id="m5-link-unknown"
        title="Link unknown barcode"
        message={msg}
        isError={isError}
        onClose={() => setLinkMode(false)}
      >
        <div className="sf-id">
          <b>{scanInput.trim().toUpperCase()}</b>
          <span>
            Find the exact size / colour or piece variant. Linking does not change inventory.
          </span>
        </div>
        <label>
          Search product
          <input
            id="m5-link-search"
            placeholder="Name, article, size or barcode"
            value={linkSearch}
            onChange={(e) => setLinkSearch(e.target.value)}
          />
        </label>
        <div id="m5-link-results" className="m5-results">
          {candidates.map((row) => (
            <button
              key={row.variant.id}
              type="button"
              disabled={saving}
              onClick={() => handleLinkToVariant(row)}
            >
              {row.product.name} · {row.product.sku} ·{' '}
              {[row.variant.colourName, row.variant.sizeName].filter(Boolean).join(' / ') ||
                'One size'}{' '}
              · {row.variant.available} available
            </button>
          ))}
        </div>
        <button type="button" id="m5-link-back" onClick={() => setLinkMode(false)}>
          Back to scanner
        </button>
      </SfDialogShell>
    );
  }

  if (historyMode) {
    return (
      <SfDialogShell
        open={open}
        id="m5-history-dialog"
        title="Barcode & print history"
        onClose={() => setHistoryMode(false)}
      >
        <div id="m5-history-list">
          {batches.length === 0 ? (
            <p className="sf-help">No label print batches recorded yet.</p>
          ) : (
            batches.slice(0, 40).map((b) => (
              <div key={b.id} className="m5-match">
                <small>
                  {b.status?.toUpperCase()} · {b.sourceType || 'manual'}
                </small>
                <b>{b.batchNumber || b.id.slice(0, 8)}</b>
                <span>
                  {b.totalRequested ?? 0} requested · {b.totalPrinted ?? 0} printed ·{' '}
                  {b.mediaSize || '50x25'} mm
                </span>
              </div>
            ))
          )}
        </div>
        <button type="button" onClick={() => setHistoryMode(false)}>
          Close history
        </button>
      </SfDialogShell>
    );
  }

  return (
    <SfDialogShell
      open={open}
      id="m5-barcode"
      title="Barcode & labels"
      message={msg}
      isError={isError}
      onClose={onClose}
    >
      <div className="m5-banner">
        <span>SCAN · FIND · ACT</span>
        <b>One barcode, the right product.</b>
        <p>Scan a product, supplier code or article number. Review before changing stock.</p>
      </div>

      <label>
        Scan or enter barcode
        <input
          id="focus-scan-code"
          autoComplete="off"
          maxLength={80}
          placeholder="Scan barcode or enter article number"
          value={scanInput}
          onChange={(e) => {
            setScanInput(e.target.value);
            setSearched(false);
            setSelected(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleFind();
            }
          }}
        />
      </label>

      <button type="button" className="sf-primary" id="focus-scan-go" onClick={handleFind}>
        Find barcode
      </button>

      <div id="m5-result" aria-live="polite">
        {selected ? (
          <div className="m5-match">
            <small>
              {selected.product.archivedAt
                ? 'ARCHIVED · restore before operations'
                : 'EXACT PRODUCT'}
            </small>
            <b>{selected.product.name}</b>
            <span>
              {[selected.product.sku, selected.variant.colourName, selected.variant.sizeName]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <code>{selected.variant.barcode || selected.variant.sku || 'No barcode assigned'}</code>
            <div className="m5-stats">
              <div>
                <small>Available</small>
                <b>
                  {selected.variant.available} {productUnitPlural(selected.product.productType)}
                </b>
              </div>
              <div>
                <small>Pending labels</small>
                <b>{selected.variant.pendingLabels}</b>
              </div>
            </div>
            <p className="sf-help">
              Supplier aliases:{' '}
              {(selected.variant.barcodes || [])
                .filter((b) => !b.isPrimary)
                .map((b) => b.barcode)
                .join(', ') || 'None linked'}
            </p>
            <div className="m5-grid">
              <button
                type="button"
                id="m5-open"
                onClick={() => {
                  onClose();
                  onOpenProduct(selected.product.id, selected.variant.id);
                }}
              >
                Product details
              </button>
              <button
                type="button"
                disabled={Boolean(selected.product.archivedAt)}
                onClick={() => {
                  onClose();
                  onOpenReceive({
                    productId: selected.product.id,
                    variantId: selected.variant.id,
                  });
                }}
              >
                Receive variant
              </button>
              <button
                type="button"
                disabled={Boolean(selected.product.archivedAt)}
                onClick={() => {
                  onClose();
                  onOpenV21Op('Stock count', selected.variant.id);
                }}
              >
                Count stock
              </button>
              <button
                type="button"
                disabled={Boolean(selected.product.archivedAt)}
                onClick={() => {
                  onClose();
                  onOpenLabels({
                    tab: 'new_batch',
                    productId: selected.product.id,
                    variantId: selected.variant.id,
                  });
                }}
              >
                Print replacement
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLabels({ tab: 'barcodes' });
                }}
              >
                Manage supplier codes
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenHistory(selected.product.id, selected.product.name);
                }}
              >
                Stock history
              </button>
            </div>
          </div>
        ) : searched && matches.length > 1 ? (
          <div className="m5-results">
            {matches.map((row) => (
              <button
                key={row.variant.id}
                type="button"
                onClick={() => setSelected(row)}
              >
                {row.product.name} · {row.product.sku} ·{' '}
                {[row.variant.colourName, row.variant.sizeName].filter(Boolean).join(' / ') ||
                  'One size'}{' '}
                · {row.variant.available} available
                {row.product.archivedAt ? ' · Archived' : ''}
              </button>
            ))}
          </div>
        ) : searched && scanInput.trim() ? (
          <div className="m5-match">
            <small>BARCODE NOT FOUND</small>
            <b>{scanInput.trim()}</b>
            <p className="sf-help">
              No existing variant matches this barcode. Link it as a supplier alias or create a new
              product.
            </p>
            <div className="m5-grid">
              <button type="button" onClick={() => setLinkMode(true)}>
                Link to existing variant
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAddProduct();
                }}
              >
                Create product
              </button>
            </div>
          </div>
        ) : searched ? (
          <p className="sf-help">Enter or scan a barcode first.</p>
        ) : null}
      </div>

      <div className="m5-section">
        <b>Label tools</b>
        <div className="m5-grid">
          <button
            type="button"
            id="m5-pending"
            onClick={() => {
              onClose();
              onOpenLabels({ tab: 'pending' });
            }}
          >
            <b>Pending labels</b>
            <small>Review and print pending received-stock stickers</small>
          </button>
          <button
            type="button"
            id="m5-replace"
            onClick={() => {
              onClose();
              onOpenLabels({
                tab: 'new_batch',
                productId: selected?.product.id,
                variantId: selected?.variant.id,
              });
            }}
          >
            <b>Print replacement</b>
            <small>Queue stickers without changing inventory</small>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLabels({ tab: 'barcodes' });
            }}
          >
            <b>Barcode registry</b>
            <small>Search, assign or generate variant barcodes</small>
          </button>
          <button type="button" onClick={openHistory}>
            <b>Label &amp; print history</b>
            <small>Review recent sticker batches and status</small>
          </button>
        </div>
      </div>
    </SfDialogShell>
  );
}
