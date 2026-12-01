'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { LabelMediaSize } from '@/lib/printersApi';
import {
  renderReferenceLabelSvg,
  resolveReferenceMedia,
  type LabelDesignHeader,
  type LabelDesignWeight,
  type ReferenceLabelDesign,
  type ReferenceLabelVariant,
} from '@/lib/labelDesignEngine';

export interface LabelDesignStudioDialogProps {
  open: boolean;
  initialDesign: ReferenceLabelDesign;
  shopName: string;
  initialMedia: LabelMediaSize;
  initialDpi: 203 | 300;
  contextVariants: ReferenceLabelVariant[];
  selectedVariantId?: string | null;
  saving?: boolean;
  onClose: () => void;
  onSave: (design: ReferenceLabelDesign) => Promise<void> | void;
}

const DEFAULT_DESIGN: ReferenceLabelDesign = {
  header: 'product',
  brand: '',
  weight: 'bold',
  price: false,
};

const FALLBACK_SAMPLE: ReferenceLabelVariant = {
  variantId: 'sample',
  productId: 'sample',
  name: 'Leather Oxford',
  alias: 'ART-1042',
  colour: 'Black',
  size: 'EU 40',
  code: '290448548320',
  price: 7490,
};

export default function LabelDesignStudioDialog({
  open,
  initialDesign,
  shopName,
  initialMedia,
  initialDpi,
  contextVariants,
  selectedVariantId,
  saving = false,
  onClose,
  onSave,
}: LabelDesignStudioDialogProps) {
  const [draft, setDraft] = useState<ReferenceLabelDesign>(initialDesign);
  const [previewMediaKey, setPreviewMediaKey] = useState<LabelMediaSize>(
    initialMedia === 'A4' ? '38x25' : initialMedia
  );
  const [previewDpi, setPreviewDpi] = useState<203 | 300>(initialDpi);
  const [previewVariantId, setPreviewVariantId] = useState<string>('');
  const [statusText, setStatusText] = useState('Saved to your shop label design.');
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const initialKey = useMemo(() => JSON.stringify(initialDesign), [initialDesign]);
  const isDirty = JSON.stringify(draft) !== initialKey;

  useEffect(() => {
    if (!open) return;
    setDraft({ ...initialDesign });
    setPreviewMediaKey(initialMedia === 'A4' ? '38x25' : initialMedia);
    setPreviewDpi(initialDpi);
    setConfirmDiscard(false);
    setStatusText('Saved to your shop label design.');
    if (contextVariants.length > 0) {
      const match = selectedVariantId
        ? contextVariants.find((v) => v.variantId === selectedVariantId)
        : null;
      setPreviewVariantId(match?.variantId || contextVariants[0].variantId);
    } else {
      setPreviewVariantId('');
    }
  }, [open, initialDesign, initialMedia, initialDpi, contextVariants, selectedVariantId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        if (isDirty && !confirmDiscard) {
          setConfirmDiscard(true);
          setStatusText('Unsaved changes — click Close again to discard, or Save design.');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isDirty, confirmDiscard, onClose]);

  const activeVariant: ReferenceLabelVariant = useMemo(() => {
    if (contextVariants.length > 0) {
      return (
        contextVariants.find((v) => v.variantId === previewVariantId) ||
        contextVariants[0]
      );
    }
    return FALLBACK_SAMPLE;
  }, [contextVariants, previewVariantId]);

  const previewResult = useMemo(() => {
    try {
      const media = resolveReferenceMedia(previewMediaKey, previewDpi);
      const rendered = renderReferenceLabelSvg(activeVariant, media, {
        ...draft,
        brand: draft.brand || shopName,
      });
      return {
        ok: true as const,
        dataUri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rendered.svg)}`,
        fitStatus: rendered.fitStatus,
      };
    } catch (err: any) {
      return {
        ok: false as const,
        error: err?.message || 'Could not render label preview.',
      };
    }
  }, [activeVariant, previewMediaKey, previewDpi, draft, shopName]);

  if (!open) return null;

  const requestClose = () => {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      setStatusText('Unsaved changes — press Cancel again to discard, or Save design.');
      return;
    }
    onClose();
  };

  const handleReset = () => {
    setDraft({ ...DEFAULT_DESIGN });
    setConfirmDiscard(false);
    setStatusText('Draft reset to defaults. Click Save design to apply.');
  };

  const handleSave = async () => {
    if (!previewResult.ok || saving) return;
    await onSave(draft);
  };

  const contextual = contextVariants.length > 0;

  return (
    <div
      className="orba-print-studio-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        id="orba-print-studio"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pd-title"
      >
        <div className="pd-head">
          <div>
            <span>PRINT DESIGN STUDIO</span>
            <h2 id="pd-title">Edit label design</h2>
            <p>Adjust how product barcode labels look when printed.</p>
          </div>
          <button
            type="button"
            className="pd-close"
            aria-label="Close design studio"
            onClick={requestClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="pd-body">
          <section className="pd-form">
            <p className="pd-muted">
              Product variant and permanent barcode are protected. Only the printed design is editable.
            </p>

            <label>
              Label heading
              <select
                value={draft.header}
                onChange={(e) => {
                  setConfirmDiscard(false);
                  setDraft((prev) => ({
                    ...prev,
                    header: e.target.value as LabelDesignHeader,
                  }));
                }}
              >
                <option value="product">Product name</option>
                <option value="article">Article / SKU first</option>
                <option value="brand">Shop name + product</option>
              </select>
            </label>

            <label>
              Shop name on label
              <input
                type="text"
                maxLength={40}
                value={draft.brand}
                placeholder={shopName}
                onChange={(e) => {
                  setConfirmDiscard(false);
                  setDraft((prev) => ({ ...prev, brand: e.target.value.slice(0, 40) }));
                }}
              />
            </label>

            <label>
              Heading weight
              <select
                value={draft.weight}
                onChange={(e) => {
                  setConfirmDiscard(false);
                  setDraft((prev) => ({
                    ...prev,
                    weight: e.target.value as LabelDesignWeight,
                  }));
                }}
              >
                <option value="bold">Bold</option>
                <option value="regular">Regular</option>
              </select>
            </label>

            <label className="pd-check">
              <input
                type="checkbox"
                checked={draft.price}
                onChange={(e) => {
                  setConfirmDiscard(false);
                  setDraft((prev) => ({ ...prev, price: e.target.checked }));
                }}
              />
              Show selling price (PKR)
            </label>

            <div className="pd-note">
              Barcode and human-readable number always print. Replacement labels do not change inventory.
            </div>
          </section>

          <section className="pd-preview">
            <div className="pd-previewhead">
              <div>
                <h3>Live print preview</h3>
                <p id="pd-preview-context">
                  {contextual
                    ? 'Selected merchandise · no transaction created'
                    : 'Sample only · no transaction created'}
                </p>
              </div>
              <label>
                Preview media
                <select
                  id="pd-media"
                  value={previewMediaKey}
                  onChange={(e) => setPreviewMediaKey(e.target.value as LabelMediaSize)}
                >
                  <option value="38x25">38 × 25 mm</option>
                  <option value="38.1x25.4">38.1 × 25.4 mm</option>
                  <option value="50x25">50 × 25 mm</option>
                  <option value="50x30">50 × 30 mm</option>
                </select>
              </label>
            </div>

            <label className="pd-dpi">
              Preview resolution
              <select
                id="pd-dpi"
                value={String(previewDpi)}
                onChange={(e) => setPreviewDpi(Number(e.target.value) === 300 ? 300 : 203)}
              >
                <option value="203">203</option>
                <option value="300">300</option>
              </select>
            </label>

            {contextual && (
              <label className="pd-dpi">
                Preview variant
                <select
                  id="pd-variant"
                  value={activeVariant.variantId}
                  onChange={(e) => setPreviewVariantId(e.target.value)}
                >
                  {contextVariants.slice(0, 60).map((v) => (
                    <option key={v.variantId} value={v.variantId}>
                      {[v.name, v.colour, v.size, v.code].filter(Boolean).join(' · ')}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="pd-paper" id="pd-paper">
              {previewResult.ok ? (
                <img
                  src={previewResult.dataUri}
                  alt="Live Code 128 label design preview"
                  style={{
                    width: 'min(100%, 340px)',
                    height: 'auto',
                    display: 'block',
                    margin: 'auto',
                    background: 'white',
                  }}
                />
              ) : (
                <div style={{ color: '#B42318', fontSize: '13px', textAlign: 'center', padding: '12px' }}>
                  {previewResult.error}
                </div>
              )}
            </div>

            {previewResult.ok && previewResult.fitStatus !== 'none' && (
              <p className="pd-note" id="pd-fit-warning" role="status">
                {previewResult.fitStatus === 'shortened'
                  ? 'Long text shortened with an ellipsis to fit this sticker. Full product details and barcode are unchanged.'
                  : 'Text size adjusted to fit this sticker. Barcode is unchanged.'}
              </p>
            )}

            <p className="pd-muted">
              Preview media does not change printer setup. Use Printers to set the actual paper and DPI.
            </p>
          </section>
        </div>

        <div className="pd-footer">
          <p role="status" id="pd-status">
            {statusText}
          </p>
          <div>
            <button type="button" id="pd-reset" onClick={handleReset} disabled={saving}>
              Reset draft
            </button>
            <button type="button" id="pd-cancel" onClick={requestClose} disabled={saving}>
              Cancel
            </button>
            <button
              type="button"
              id="pd-save"
              className="pd-primary"
              disabled={!previewResult.ok || saving}
              onClick={() => void handleSave()}
            >
              {saving ? 'Saving…' : 'Save design'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
