'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { ReceiptPrintDesign, ReceiptSettingsProfile } from '@/lib/printersApi';
import { buildA4InvoiceHtml, buildThermalReceiptHtml } from '@/lib/sellReceiptPrint';
import { SET } from '@/lib/common';
import type { CompletedSaleRecord } from '@/lib/sellApi';

export interface ReceiptDesignStudioDialogProps {
  open: boolean;
  initialSettings: ReceiptSettingsProfile;
  shop: {
    name: string;
    branchName: string;
    address: string;
    city: string;
    phone: string;
    currency: string;
  };
  initialMedia: 58 | 80 | 210;
  saving?: boolean;
  onClose: () => void;
  onSave: (settings: ReceiptSettingsProfile) => Promise<void> | void;
}

const DEFAULT_PRINT_DESIGN: ReceiptPrintDesign = {
  name: '',
  contact: '',
  font: 'standard',
  rule: 'dashed',
  align: 'center',
  emphasis: false,
};

function withDefaults(s: ReceiptSettingsProfile): ReceiptSettingsProfile {
  return {
    ...s,
    printDesign: {
      ...DEFAULT_PRINT_DESIGN,
      ...(s.printDesign || {}),
    },
  };
}

/**
 * Builds the live preview receipt HTML mirroring the reference `pdReceipt()` + `pdSample()`
 * without mutating the persistent global `SET.rc` state.
 */
function buildPreviewReceiptHtml(
  draft: ReceiptSettingsProfile,
  shop: ReceiptDesignStudioDialogProps['shop'],
  media: '58' | '80' | 'A4'
): string {
  const pd = draft.printDesign || DEFAULT_PRINT_DESIGN;
  const effectiveName = pd.name.trim() || shop.name || 'ZYRO Shop';
  const effectiveAddr = pd.contact.trim() ? pd.contact.trim() : shop.address;
  const effectiveCity = pd.contact.trim() ? '' : shop.city;
  const effectivePhone = pd.contact.trim() ? '' : shop.phone;

  const sampleSale: CompletedSaleRecord = {
    id: 'sample-preview',
    billNo: 1043,
    billNumber: 1043,
    receiptNumber: 'RCP-1043',
    receiptId: null,
    status: 'completed',
    shop: {
      name: effectiveName,
      branch: shop.branchName || 'Main branch',
      address: effectiveAddr,
      city: effectiveCity,
      phone: effectivePhone,
      currency: shop.currency || 'PKR',
    },
    staff: 'Owner',
    customer: {
      id: 'sample-cust',
      name: 'Sample customer',
      fullName: 'Sample customer',
      phone: '',
      khata: 0,
      khataBalance: 0,
      last: '',
    },
    lines: [
      {
        id: '1',
        productId: null,
        variantId: null,
        name: 'Leather Oxford',
        variant: 'Black · EU 40',
        sku: 'ART-1042',
        price: 7490,
        originalPrice: 7490,
        qty: 1,
        disc: 0,
        total: 7490,
        note: '',
      },
    ],
    parts: [
      {
        id: 'p1',
        methodCode: 'cash',
        method: 'Cash',
        amount: 7490,
        tenderedAmount: 8000,
        ref: '',
      },
    ],
    method: 'Cash',
    count: 1,
    subtotal: 7490,
    discount: 0,
    goods: 7490,
    fee: 0,
    tax: 0,
    total: 7490,
    paidAmount: 7490,
    dueAmount: 0,
    received: 8000,
    change: 510,
    notes: '',
    soldAt: '2026-11-27T06:45:00Z',
    dateLabel: '2026-11-27',
    time: '11:45 AM',
  };

  // Temporarily render using the draft settings without leaking changes to SET.rc
  const prevRc = SET.rc ? { ...SET.rc } : {};
  let rawHtml = '';
  try {
    SET.rc = {
      ...prevRc,
      logo: draft.showLogo,
      logoImage: draft.logoImage,
      addr: draft.showAddress,
      cust: draft.showCustomer,
      powered: draft.showPoweredBy,
      lookup: draft.showLookupBarcode,
      days: draft.returnWindowDays,
      top: draft.topLine,
      foot: draft.footerText || 'Shukriya! Please visit again.',
      lang: draft.language === 'bilingual' ? 'both' : draft.language,
    };
    rawHtml =
      media === 'A4'
        ? buildA4InvoiceHtml(sampleSale, false)
        : buildThermalReceiptHtml(sampleSale, media === '58' ? 58 : 80, false);
  } finally {
    SET.rc = prevRc;
  }

  const sz = pd.font === 'compact' ? 11 : pd.font === 'large' ? 14 : 12;
  const rule = pd.rule === 'solid' ? 'solid' : 'dashed';
  const align = pd.align === 'left' ? 'left' : 'center';
  const maxMainMm = media === 'A4' ? 180 : Number(media) - 8;

  const designStyle =
    `<style id="orba-receipt-design">` +
    `header{display:none!important}` +
    `body{background:white!important;font-size:${sz}px!important}` +
    `main{max-width:${maxMainMm}mm!important;margin:0 auto!important;padding:6px!important}` +
    `main h1{font-size:${sz + 6}px!important;line-height:1.15}` +
    `main .center{text-align:${align}!important}` +
    `main .rule{border-top-style:${rule}!important;margin:${pd.font === 'compact' ? 5 : 9}px 0!important}` +
    `main .item{padding:${pd.font === 'compact' ? 3 : 5}px 0!important}` +
    `main .total{font-size:${sz + 4}px!important;border-top:${pd.emphasis ? '1px solid #111' : '0'};border-bottom:${pd.emphasis ? '1px solid #111' : '0'};padding:${pd.emphasis ? 4 : 0}px 0}` +
    `main .row strong{white-space:normal;overflow-wrap:anywhere}` +
    `main .row span{min-width:0}` +
    `main img{display:block;margin:${align === 'left' ? '0' : '0 auto'}}` +
    `</style>`;

  return rawHtml.replace('</head>', `${designStyle}</head>`);
}

export default function ReceiptDesignStudioDialog({
  open,
  initialSettings,
  shop,
  initialMedia,
  saving = false,
  onClose,
  onSave,
}: ReceiptDesignStudioDialogProps) {
  const [draft, setDraft] = useState<ReceiptSettingsProfile>(() => withDefaults(initialSettings));
  const [previewMedia, setPreviewMedia] = useState<'58' | '80' | 'A4'>(
    initialMedia === 58 ? '58' : initialMedia === 210 ? 'A4' : '80'
  );
  const [statusText, setStatusText] = useState('Saved to your shop receipt design.');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [iframeHeight, setIframeHeight] = useState(440);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const normalizedInitial = useMemo(() => withDefaults(initialSettings), [initialSettings]);
  const initialKey = useMemo(() => JSON.stringify(normalizedInitial), [normalizedInitial]);
  const isDirty = JSON.stringify(draft) !== initialKey;

  useEffect(() => {
    if (!open) return;
    setDraft(withDefaults(initialSettings));
    setPreviewMedia(initialMedia === 58 ? '58' : initialMedia === 210 ? 'A4' : '80');
    setStatusText('Saved to your shop receipt design.');
    setConfirmDiscard(false);
    setConfirmReset(false);
  }, [open, initialSettings, initialMedia]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        if (isDirty && !confirmDiscard) {
          setConfirmDiscard(true);
          setStatusText('Unsaved changes — click Cancel or press Escape again to discard.');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isDirty, confirmDiscard, onClose]);

  const previewHtml = useMemo(
    () => buildPreviewReceiptHtml(draft, shop, previewMedia),
    [draft, shop, previewMedia]
  );

  if (!open) return null;

  const pd = draft.printDesign || DEFAULT_PRINT_DESIGN;

  const patchDraft = (patch: Partial<ReceiptSettingsProfile>) => {
    setConfirmDiscard(false);
    setConfirmReset(false);
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const patchDesign = (patch: Partial<ReceiptPrintDesign>) => {
    setConfirmDiscard(false);
    setConfirmReset(false);
    setDraft((prev) => ({
      ...prev,
      printDesign: {
        ...DEFAULT_PRINT_DESIGN,
        ...(prev.printDesign || {}),
        ...patch,
      },
    }));
  };

  const requestClose = () => {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      setStatusText('Unsaved changes — press Cancel again to discard, or Save design.');
      return;
    }
    onClose();
  };

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      setStatusText('Click Reset draft again to restore default receipt design.');
      return;
    }
    setDraft((prev) => ({
      ...prev,
      showLogo: true,
      logoImage: null,
      showAddress: true,
      showCustomer: true,
      showPoweredBy: true,
      showLookupBarcode: true,
      returnWindowDays: 7,
      topLine: '',
      footerText: 'Shukriya! Please visit again.',
      language: 'en',
      printDesign: { ...DEFAULT_PRINT_DESIGN },
    }));
    if (fileInputRef.current) fileInputRef.current.value = '';
    setConfirmReset(false);
    setConfirmDiscard(false);
    setStatusText('Draft reset to defaults. Click Save design to apply.');
  };

  const handleLogoUpload = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (file.type !== 'image/png' || file.size > 102400) {
      setStatusText('Choose a PNG up to 100 KB.');
      ev.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/png;base64,')) {
        const img = new Image();
        img.onload = () => {
          patchDraft({ logoImage: reader.result as string, showLogo: true });
          setStatusText('Logo ready. Save design to apply.');
        };
        img.onerror = () => {
          setStatusText('Invalid PNG image.');
        };
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    patchDraft({ logoImage: null });
    if (fileInputRef.current) fileInputRef.current.value = '';
    setStatusText('Uploaded logo removed. Save design to apply.');
  };

  const handleSave = async () => {
    if (saving) return;
    await onSave(draft);
  };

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
            <h2 id="pd-title">Edit receipt design</h2>
            <p>Customize future receipts. Existing documents stay unchanged.</p>
          </div>
          <button
            type="button"
            className="pd-close"
            aria-label="Close design editor"
            onClick={requestClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="pd-body">
          <section className="pd-form">
            <h3>Content &amp; layout</h3>

            <label>
              Printed shop name
              <input
                type="text"
                maxLength={60}
                value={pd.name}
                placeholder={shop.name || 'ZYRO Shop'}
                onChange={(e) => patchDesign({ name: e.target.value.slice(0, 60) })}
              />
            </label>

            <label>
              Printed contact / address
              <input
                type="text"
                maxLength={120}
                value={pd.contact}
                placeholder="Use shop profile"
                onChange={(e) => patchDesign({ contact: e.target.value.slice(0, 120) })}
              />
            </label>

            <label>
              Header message
              <input
                type="text"
                maxLength={100}
                value={draft.topLine}
                placeholder="Welcome to our store"
                onChange={(e) => patchDraft({ topLine: e.target.value.slice(0, 100) })}
              />
            </label>

            <label>
              Footer message
              <input
                type="text"
                maxLength={160}
                value={draft.footerText}
                placeholder="Thank you for shopping"
                onChange={(e) => patchDraft({ footerText: e.target.value.slice(0, 160) })}
              />
            </label>

            <label>
              Text size
              <select
                value={pd.font}
                onChange={(e) =>
                  patchDesign({
                    font: e.target.value as ReceiptPrintDesign['font'],
                  })
                }
              >
                <option value="compact">Compact</option>
                <option value="standard">Standard</option>
                <option value="large">Large</option>
              </select>
            </label>

            <label>
              Header / footer alignment
              <select
                value={pd.align}
                onChange={(e) =>
                  patchDesign({
                    align: e.target.value === 'left' ? 'left' : 'center',
                  })
                }
              >
                <option value="center">Centered</option>
                <option value="left">Left aligned</option>
              </select>
            </label>

            <label>
              Divider style
              <select
                value={pd.rule}
                onChange={(e) =>
                  patchDesign({
                    rule: e.target.value === 'solid' ? 'solid' : 'dashed',
                  })
                }
              >
                <option value="dashed">Dashed</option>
                <option value="solid">Solid</option>
              </select>
            </label>

            <label>
              Footer language
              <select
                value={draft.language === 'bilingual' ? 'bilingual' : 'en'}
                onChange={(e) =>
                  patchDraft({
                    language: e.target.value === 'bilingual' ? 'bilingual' : 'en',
                  })
                }
              >
                <option value="en">English</option>
                <option value="bilingual">English + Urdu</option>
              </select>
            </label>

            <label>
              Return policy days
              <input
                type="number"
                min={0}
                max={365}
                step={1}
                value={draft.returnWindowDays}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(365, parseInt(e.target.value || '0', 10) || 0));
                  patchDraft({ returnWindowDays: val });
                }}
              />
            </label>

            <label className="pd-check">
              <input
                type="checkbox"
                checked={draft.showLogo}
                onChange={(e) => patchDraft({ showLogo: e.target.checked })}
              />
              <span>Show shop logo</span>
            </label>

            <label>
              Upload PNG logo (max 100 KB)
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png"
                id="pd-logo"
                onChange={handleLogoUpload}
              />
            </label>

            <button
              type="button"
              id="pd-remove-logo"
              disabled={!draft.logoImage}
              onClick={handleRemoveLogo}
            >
              Remove uploaded logo
            </button>

            <label className="pd-check">
              <input
                type="checkbox"
                checked={draft.showAddress}
                onChange={(e) => patchDraft({ showAddress: e.target.checked })}
              />
              <span>Show contact / address</span>
            </label>

            <label className="pd-check">
              <input
                type="checkbox"
                checked={draft.showCustomer}
                onChange={(e) => patchDraft({ showCustomer: e.target.checked })}
              />
              <span>Show customer name when available</span>
            </label>

            <label className="pd-check">
              <input
                type="checkbox"
                checked={draft.showLookupBarcode}
                onChange={(e) => patchDraft({ showLookupBarcode: e.target.checked })}
              />
              <span>Show bill lookup barcode</span>
            </label>

            <label className="pd-check">
              <input
                type="checkbox"
                checked={draft.showPoweredBy}
                onChange={(e) => patchDraft({ showPoweredBy: e.target.checked })}
              />
              <span>Show Powered by ZYRO</span>
            </label>

            <label className="pd-check">
              <input
                type="checkbox"
                checked={pd.emphasis}
                onChange={(e) => patchDesign({ emphasis: e.target.checked })}
              />
              <span>Emphasize total with rules</span>
            </label>
          </section>

          <section className="pd-preview">
            <div className="pd-previewhead">
              <div>
                <h3>Live print preview</h3>
                <p id="pd-preview-context">Sample only · no transaction created</p>
              </div>
              <label>
                Preview media
                <select
                  id="pd-media"
                  value={previewMedia}
                  onChange={(e) => setPreviewMedia(e.target.value as '58' | '80' | 'A4')}
                >
                  <option value="58">58 mm</option>
                  <option value="80">80 mm</option>
                  <option value="A4">A4</option>
                </select>
              </label>
            </div>

            <div className="pd-paper" id="pd-paper">
              <iframe
                ref={iframeRef}
                title="Receipt design preview"
                sandbox="allow-same-origin"
                srcDoc={previewHtml}
                onLoad={() => {
                  try {
                    const h = iframeRef.current?.contentDocument?.documentElement?.scrollHeight;
                    if (h && Number.isFinite(h)) {
                      setIframeHeight(Math.max(380, Math.min(720, h + 8)));
                    }
                  } catch {
                    // ignore cross-frame measurement errors
                  }
                }}
                style={{
                  width: previewMedia === 'A4' ? '100%' : `${previewMedia}mm`,
                  height: `${iframeHeight}px`,
                }}
              />
            </div>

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
              {confirmReset ? 'Confirm reset' : 'Reset draft'}
            </button>
            <button type="button" id="pd-cancel" onClick={requestClose} disabled={saving}>
              Cancel
            </button>
            <button
              type="button"
              id="pd-save"
              className="pd-primary"
              disabled={saving}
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
