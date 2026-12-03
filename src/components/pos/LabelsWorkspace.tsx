'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Pencil,
  Printer,
  ScanBarcode,
} from 'lucide-react';
import { stockApi } from '@/lib/stockApi';
import {
  printersApi,
  type LabelMediaSize,
  type PrintersBootstrapResponse,
} from '@/lib/printersApi';
import {
  downloadReferenceLabelDocument,
  printReferenceLabelDocument,
  renderReferenceLabelSvg,
  resolveReferenceMedia,
  type ReferenceLabelDesign,
  type ReferenceLabelJob,
  type ReferenceLabelJobLine,
  type ReferenceLabelVariant,
} from '@/lib/labelDesignEngine';
import LabelDesignStudioDialog from './labels/LabelDesignStudioDialog';
import BarcodePrintHistoryDialog from './labels/BarcodePrintHistoryDialog';

export interface LabelsWorkspaceProps {
  size?: 'wide' | 'medium' | 'phone';
  onToast?: (msg: string) => void;
  onNavigate?: (page: string, opts?: Record<string, any>) => void;
}

const REASON_SHORTCUTS = ['Damaged sticker', 'Missing sticker', 'Price update'] as const;

function sourceTypeLabel(raw: string | null | undefined): string {
  switch (String(raw || '').toLowerCase()) {
    case 'receive':
      return 'Stock receipt';
    case 'carton':
      return 'Carton intake';
    case 'price_change':
      return 'Price update';
    case 'reprint':
      return 'Replacement';
    case 'manual':
    default:
      return 'Stock batch';
  }
}

export default function LabelsWorkspace({ size, onToast, onNavigate }: LabelsWorkspaceProps) {
  const isPhone = size === 'phone';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [savingDesign, setSavingDesign] = useState(false);

  // Live backend state (Stock + Printers)
  const [printBoot, setPrintBoot] = useState<PrintersBootstrapResponse | null>(null);
  const [batches, setBatches] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [barcodes, setBarcodes] = useState<any[]>([]);

  // Reference Labels workspace state (mirrors SetPrinter oi3 state)
  const [mode, setMode] = useState<'stock' | 'quick'>('stock');
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [articleFilterId, setArticleFilterId] = useState<string>('');
  const [query, setQuery] = useState<string>('');
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [copiesStr, setCopiesStr] = useState<string>('1');
  const [reason, setReason] = useState<string>('');

  // Label design studio state (loaded from default label template in DB)
  const [labelDesign, setLabelDesign] = useState<ReferenceLabelDesign>({
    header: 'product',
    brand: '',
    weight: 'bold',
    price: false,
  });
  const [designModalOpen, setDesignModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);

  // Active job & reconciliation workflow (Step 3 · Confirm output)
  const [sessionJobs, setSessionJobs] = useState<ReferenceLabelJob[]>([]);
  const [confirmCounts, setConfirmCounts] = useState<Record<string, string>>({});
  const jobSeqRef = useRef(0);

  // Local fallback toast when parent does not provide onToast
  const [localToast, setLocalToast] = useState<string | null>(null);
  const notify = useCallback(
    (msg: string) => {
      if (onToast) onToast(msg);
      else setLocalToast(msg);
    },
    [onToast]
  );

  useEffect(() => {
    if (!localToast) return;
    const t = setTimeout(() => setLocalToast(null), 3200);
    return () => clearTimeout(t);
  }, [localToast]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [pRes, bRes, prodRes, bcRes] = await Promise.all([
      printersApi.getBootstrap(true),
      stockApi.listLabelBatches({ status: 'all' }),
      stockApi.listProducts({ status: 'active' }),
      stockApi.listBarcodes({}),
    ]);
    setLoading(false);

    if (pRes.ok && pRes.data) {
      setPrintBoot(pRes.data);
      const tpl = pRes.data.defaultLabelTemplate;
      if (tpl) {
        setLabelDesign({
          header: tpl.designHeader || 'product',
          brand: tpl.designBrand || '',
          weight: tpl.designWeight || 'bold',
          price: tpl.id === 'default-38x25' ? false : Boolean(tpl.showPrice),
        });
      }
    }

    let handoffBatchId: string | null = null;
    let handoffProductId: string | null = null;
    try {
      handoffBatchId = sessionStorage.getItem('zyro.labels.handoffBatchId');
      handoffProductId = sessionStorage.getItem('zyro.labels.handoffProductId');
      if (handoffBatchId) sessionStorage.removeItem('zyro.labels.handoffBatchId');
      if (handoffProductId) sessionStorage.removeItem('zyro.labels.handoffProductId');
    } catch {
      // ignore storage errors
    }

    if (bRes.ok) {
      const list = bRes.data?.batches || [];
      setBatches(list);
      const handoffMatch = handoffBatchId
        ? list.find((b: any) => b.id === handoffBatchId && Number(b.remainingQty || 0) > 0 && b.status !== 'cancelled')
        : null;
      const firstPending = list.find(
        (b: any) => Number(b.remainingQty || 0) > 0 && b.status !== 'cancelled'
      );
      if (handoffMatch) {
        setMode('stock');
        setSelectedBatchId(handoffMatch.id);
      } else {
        setSelectedBatchId((prev) => {
          if (prev && list.some((b: any) => b.id === prev && Number(b.remainingQty || 0) > 0 && b.status !== 'cancelled')) {
            return prev;
          }
          return firstPending?.id || '';
        });
      }
    } else {
      setError(bRes.error?.message || 'Could not load label batches.');
    }

    if (prodRes.ok) {
      const prods = prodRes.data?.products || [];
      setProducts(prods);
      if (!handoffBatchId && handoffProductId) {
        const matchedProd = prods.find((p: any) => p.id === handoffProductId);
        if (matchedProd) {
          setMode('quick');
          setArticleFilterId(matchedProd.id);
          const firstVar = Array.isArray(matchedProd.variants) ? matchedProd.variants[0] : null;
          if (firstVar?.id) setSelectedVariantId(firstVar.id);
        }
      }
    } else if (!bRes.ok) {
      setError((prev) => prev || prodRes.error?.message || 'Could not load Stock products.');
    }

    if (bcRes.ok) {
      setBarcodes(bcRes.data?.barcodes || []);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Derived printer & media configuration (reuses existing Printers module settings)
  const shopName = printBoot?.shop?.name || 'ZYRO Shop';
  const defaultLabelPrinter = printBoot?.defaultLabelPrinter || null;
  const defaultTemplate = printBoot?.defaultLabelTemplate || null;
  const activeMediaKey: LabelMediaSize =
    defaultLabelPrinter?.labelMediaSize || defaultTemplate?.mediaSize || '38x25';
  const activeDpi: 203 | 300 =
    defaultLabelPrinter?.dpi || defaultTemplate?.dpi || 203;

  const activeMedia = useMemo(
    () => resolveReferenceMedia(activeMediaKey, activeDpi),
    [activeMediaKey, activeDpi]
  );

  // Flatten all active Stock product variants into the searchable reference catalogue
  const allVariants = useMemo<ReferenceLabelVariant[]>(() => {
    const out: ReferenceLabelVariant[] = [];
    for (const p of products) {
      if (p.isActive === false || p.archivedAt) continue;
      const pVars = Array.isArray(p.variants) ? p.variants : [];
      for (const v of pVars) {
        const code = String(v.barcode || v.sku || p.sku || '').trim();
        if (!code) continue;
        out.push({
          variantId: v.id,
          productId: p.id,
          name: p.name || 'Article',
          alias: v.sku || p.sku || '',
          colour: v.colourName || '',
          size: v.sizeName || '',
          code,
          price: Number(v.sellingPrice ?? p.sellingPrice ?? 0),
          salePrice:
            v.salePrice != null
              ? Number(v.salePrice)
              : p.salePrice != null
                ? Number(p.salePrice)
                : null,
          productType: p.productType || 'shoe',
          available: Number(v.available ?? 0),
        });
      }
    }
    return out;
  }, [products]);

  const variantById = useMemo(
    () => new Map(allVariants.map((v) => [v.variantId, v])),
    [allVariants]
  );

  const pendingBatches = useMemo(
    () => batches.filter((b) => Number(b.remainingQty || 0) > 0 && b.status !== 'cancelled'),
    [batches]
  );

  const totalPendingCount = useMemo(
    () => pendingBatches.reduce((sum, b) => sum + Number(b.remainingQty || 0), 0),
    [pendingBatches]
  );

  const selectedBatch = useMemo(
    () => pendingBatches.find((b) => b.id === selectedBatchId) || null,
    [pendingBatches, selectedBatchId]
  );

  const selectedBatchLines = useMemo(() => {
    if (!selectedBatch) return [];
    return (selectedBatch.items || []).filter((it: any) => Number(it.remainingQty || 0) > 0);
  }, [selectedBatch]);

  // Quick / replacement search & matching
  const matchedVariants = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = articleFilterId
      ? allVariants.filter((v) => v.productId === articleFilterId)
      : allVariants;

    if (!q) return base;

    const exact = base.filter(
      (v) => v.code.toLowerCase() === q || v.alias.toLowerCase() === q
    );
    if (exact.length === 1) return exact;

    return base.filter((v) =>
      [v.code, v.alias, v.name, v.colour, v.size, v.productType]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [allVariants, query, articleFilterId]);

  const selectedVariant = useMemo(
    () => variantById.get(selectedVariantId) || null,
    [variantById, selectedVariantId]
  );

  // Active unreconciled label job (blocks preparing another job until reconciled, matching reference HTML)
  const activeJob = useMemo(
    () => sessionJobs.find((j) => j.status === 'awaiting') || null,
    [sessionJobs]
  );

  // Preview variant (first pending line in Stock mode, or selected variant in Quick mode)
  const previewVariant = useMemo<ReferenceLabelVariant | null>(() => {
    if (mode === 'stock') {
      const firstLine = selectedBatchLines[0];
      if (!firstLine) return null;
      const fromStock = variantById.get(firstLine.variantId);
      if (fromStock) return fromStock;
      const parts = String(firstLine.variantLabel || '')
        .split('·')
        .map((s) => s.trim())
        .filter(Boolean);
      return {
        variantId: firstLine.variantId || firstLine.id,
        productId: '',
        name: firstLine.productName || 'Item',
        alias: firstLine.sku || '',
        colour: parts[0] || '',
        size: parts[1] || '',
        code: firstLine.barcode || firstLine.sku || '000000',
        price: Number(firstLine.price || 0),
        salePrice: firstLine.salePrice != null ? Number(firstLine.salePrice) : null,
      };
    }
    return selectedVariant;
  }, [mode, selectedBatchLines, variantById, selectedVariant]);

  const effectiveDesign = useMemo<ReferenceLabelDesign>(
    () => ({
      ...labelDesign,
      brand: labelDesign.brand || shopName,
    }),
    [labelDesign, shopName]
  );

  const previewRendered = useMemo(() => {
    if (!previewVariant) return null;
    try {
      const res = renderReferenceLabelSvg(previewVariant, activeMedia, effectiveDesign);
      return {
        ok: true as const,
        src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(res.svg)}`,
        text: [previewVariant.name, previewVariant.colour, previewVariant.size, previewVariant.code]
          .filter(Boolean)
          .join(' · '),
      };
    } catch (err: any) {
      return {
        ok: false as const,
        error: err?.message || 'Could not generate preview for selected media.',
      };
    }
  }, [previewVariant, activeMedia, effectiveDesign]);

  const qtyNum = Number(copiesStr);
  const validCopies = /^\d{1,3}$/.test(copiesStr) && qtyNum >= 1 && qtyNum <= 250;

  const canPrepare = useMemo(() => {
    if (activeJob) return false;
    if (previewRendered && !previewRendered.ok) return false;
    if (mode === 'stock') {
      return Boolean(selectedBatch && Number(selectedBatch.remainingQty || 0) > 0);
    }
    return Boolean(selectedVariant && validCopies && reason.trim().length > 0);
  }, [activeJob, previewRendered, mode, selectedBatch, selectedVariant, validCopies, reason]);

  const prepareCount = useMemo(() => {
    if (mode === 'stock') {
      return Math.min(250, Number(selectedBatch?.remainingQty || 0));
    }
    return validCopies ? qtyNum : 0;
  }, [mode, selectedBatch, validCopies, qtyNum]);

  const labelReadyHint = useMemo(() => {
    if (previewRendered && !previewRendered.ok) {
      return previewRendered.error;
    }
    if (canPrepare) return 'Ready to prepare · verify the label preview.';
    if (mode === 'stock') {
      if (!selectedBatch) return 'Choose a saved stock receipt, or receive stock in Stock.';
      return 'No pending labels in this receipt.';
    }
    if (!selectedVariant) return 'Select an exact colour and size.';
    if (!validCopies) return 'Enter 1–250 copies.';
    if (!reason.trim()) return 'Enter a replacement reason.';
    return 'Review the details before preparing.';
  }, [previewRendered, canPrepare, mode, selectedBatch, selectedVariant, validCopies, reason]);

  const canConfirm = useMemo(() => {
    if (!activeJob || activeJob.browserPrintOpen || reconciling) return false;
    return activeJob.lines.every((l) => {
      const raw = confirmCounts[l.code] ?? '';
      return /^\d{1,3}$/.test(raw) && Number(raw) >= 0 && Number(raw) <= l.q;
    });
  }, [activeJob, confirmCounts, reconciling]);

  const confirmReadyHint = canConfirm
    ? 'Ready to record actual good copies.'
    : 'Enter a good-copy count for every line, no greater than requested. Leave unresolved if output is unknown.';

  // Build ReferenceLabelJob from current selection (capped at 250 per file, matching reference oi3Job)
  const buildJobFromSelection = useCallback((): ReferenceLabelJob => {
    if (activeJob) {
      throw new Error('Reconcile the previous label file first');
    }

    const lines: ReferenceLabelJobLine[] = [];
    let batchId: string | null = null;
    let batchNumber: string | null = null;
    let jobReason = '';

    if (mode === 'stock') {
      if (!selectedBatch) throw new Error('Choose a saved stock receipt first.');
      batchId = selectedBatch.id;
      batchNumber = selectedBatch.batchNumber;
      jobReason = `${selectedBatch.batchNumber} (${sourceTypeLabel(selectedBatch.sourceType)})`;

      let remainingCap = 250;
      for (const it of selectedBatchLines) {
        if (remainingCap <= 0) break;
        const q = Math.min(remainingCap, Number(it.remainingQty || 0));
        if (q <= 0) continue;
        remainingCap -= q;

        const fromStock = variantById.get(it.variantId);
        const parts = String(it.variantLabel || '')
          .split('·')
          .map((s) => s.trim())
          .filter(Boolean);
        const variantObj: ReferenceLabelVariant = fromStock || {
          variantId: it.variantId || it.id,
          productId: '',
          name: it.productName || 'Item',
          alias: it.sku || '',
          colour: parts[0] || '',
          size: parts[1] || '',
          code: it.barcode || it.sku || '000000',
          price: Number(it.price || 0),
          salePrice: it.salePrice != null ? Number(it.salePrice) : null,
        };
        const rendered = renderReferenceLabelSvg(variantObj, activeMedia, effectiveDesign);
        lines.push({
          itemId: it.id,
          variantId: variantObj.variantId,
          code: variantObj.code,
          q,
          name: variantObj.name,
          variant: [variantObj.colour, variantObj.size].filter(Boolean).join(' · ') || 'One size',
          svg: rendered.svg,
        });
      }
    } else {
      if (!selectedVariant || !validCopies || !reason.trim()) {
        throw new Error('Choose product, 1–250 copies and reason.');
      }
      jobReason = reason.trim();
      const rendered = renderReferenceLabelSvg(selectedVariant, activeMedia, effectiveDesign);
      lines.push({
        variantId: selectedVariant.variantId,
        code: selectedVariant.code,
        q: qtyNum,
        name: selectedVariant.name,
        variant:
          [selectedVariant.colour, selectedVariant.size].filter(Boolean).join(' · ') || 'One size',
        svg: rendered.svg,
      });
    }

    const total = lines.reduce((sum, l) => sum + l.q, 0);
    if (total <= 0 || total > 250) {
      throw new Error('Choose at most 250 pending labels per job.');
    }

    jobSeqRef.current += 1;
    return {
      id: `LJ-${jobSeqRef.current}`,
      batchId,
      batchNumber,
      reason: jobReason,
      media: activeMedia,
      lines,
      total,
      status: 'awaiting',
      confirmed: null,
      created: new Date().toISOString(),
      browserPrintOpen: false,
      browserNote: 'File prepared · inspect actual output before confirming',
    };
  }, [
    activeJob,
    mode,
    selectedBatch,
    selectedBatchLines,
    variantById,
    selectedVariant,
    validCopies,
    qtyNum,
    reason,
    activeMedia,
    effectiveDesign,
  ]);

  const handlePrintLabels = () => {
    if (!canPrepare) return;
    try {
      const job = buildJobFromSelection();
      job.browserPrintOpen = true;
      job.browserNote = `Select ${defaultLabelPrinter?.name || 'your label printer'} in the print dialog. Paper output unconfirmed.`;

      setSessionJobs((prev) => [...prev, job]);
      setConfirmCounts({});

      void printersApi.logPrintJob({
        printerId: defaultLabelPrinter?.id || null,
        documentType: 'label',
        referenceLabel: `${job.id} · ${job.reason}`,
        mediaSize: activeMedia.key,
        copies: job.total,
        labelBatchId: job.batchId,
        status: 'dialog_opened',
      });

      printReferenceLabelDocument(job, (endReason) => {
        setSessionJobs((prev) =>
          prev.map((j) =>
            j.id === job.id
              ? {
                  ...j,
                  browserPrintOpen: false,
                  browserNote:
                    endReason === 'error'
                      ? 'Print not opened · use Download prepared labels below'
                      : 'Print dialog closed · inspect actual labels',
                }
              : j
          )
        );
      });
    } catch (err: any) {
      notify(err?.message || 'Could not prepare labels for printing.');
    }
  };

  const handleDownloadLabels = () => {
    if (!canPrepare) return;
    try {
      const job = buildJobFromSelection();
      setSessionJobs((prev) => [...prev, job]);
      setConfirmCounts({});

      downloadReferenceLabelDocument(job);

      void printersApi.logPrintJob({
        printerId: defaultLabelPrinter?.id || null,
        documentType: 'label',
        referenceLabel: `${job.id} · ${job.reason}`,
        mediaSize: activeMedia.key,
        copies: job.total,
        labelBatchId: job.batchId,
        status: 'downloaded',
      });

      notify('Label file prepared · reconcile physical output before retry');
    } catch (err: any) {
      notify(err?.message || 'Could not prepare label file.');
    }
  };

  const handleConfirmGoodCopies = async () => {
    if (!activeJob || !canConfirm) return;
    setReconciling(true);
    try {
      const perLineCounts = activeJob.lines.map((l) => Number(confirmCounts[l.code]));
      const totalConfirmed = perLineCounts.reduce((sum, n) => sum + n, 0);
      const nextStatus: ReferenceLabelJob['status'] =
        totalConfirmed === activeJob.total
          ? 'confirmed'
          : totalConfirmed > 0
            ? 'partial'
            : 'none';

      // Persist reconciliation to backend Stock label_batches if this job came from a saved Stock receipt batch
      if (activeJob.batchId) {
        const itemCounts = activeJob.lines
          .map((l, idx) => ({ itemId: l.itemId || '', goodCopies: perLineCounts[idx] }))
          .filter((x) => Boolean(x.itemId));

        if (itemCounts.length > 0) {
          const updRes = await stockApi.updateLabelBatch(activeJob.batchId, {
            action: 'reconcile',
            itemCounts,
          });
          if (!updRes.ok) {
            throw new Error(updRes.error?.message || 'Could not save reconciled label count.');
          }
        }
      }

      // Log operator-confirmed outcome into print_jobs audit trail
      void printersApi.logPrintJob({
        printerId: defaultLabelPrinter?.id || null,
        documentType: 'label',
        referenceLabel: `${activeJob.id} · ${activeJob.reason} (${totalConfirmed}/${activeJob.total} good)`,
        mediaSize: activeJob.media.key,
        copies: Math.max(1, totalConfirmed),
        labelBatchId: activeJob.batchId,
        status: totalConfirmed > 0 ? 'completed' : 'dialog_opened',
      });

      setSessionJobs((prev) =>
        prev.map((j) =>
          j.id === activeJob.id
            ? {
                ...j,
                confirmed: totalConfirmed,
                counts: perLineCounts,
                status: nextStatus,
                reconciled: new Date().toISOString(),
              }
            : j
        )
      );
      setConfirmCounts({});
      notify(`Output reconciled · ${totalConfirmed} good copies`);
      await loadAll();
    } catch (err: any) {
      notify(err?.message || 'Could not reconcile label output.');
    } finally {
      setReconciling(false);
    }
  };

  const handleSaveLabelDesign = async (nextDesign: ReferenceLabelDesign) => {
    setSavingDesign(true);
    try {
      const tpl = defaultTemplate;
      const isPersistedTemplate =
        tpl && tpl.id && /^[0-9a-f-]{36}$/i.test(tpl.id);

      const payload = {
        name: tpl?.name || 'Standard Retail Sticker',
        mediaSize: activeMedia.key,
        labelWidthMm: activeMedia.w,
        labelHeightMm: activeMedia.h,
        dpi: activeDpi,
        barcodeFormat: 'CODE128' as const,
        marginsMm: tpl?.marginsMm ?? 1,
        showShopName: nextDesign.header === 'brand',
        showSku: nextDesign.header === 'article',
        showSize: true,
        showColor: true,
        showPrice: nextDesign.price,
        showSalePrice: nextDesign.price,
        showBarcodeText: true,
        isDefault: true,
        designHeader: nextDesign.header,
        designBrand: nextDesign.brand,
        designWeight: nextDesign.weight,
      };

      const res = isPersistedTemplate
        ? await printersApi.updateLabelTemplate(tpl.id, payload)
        : await printersApi.createLabelTemplate(payload);

      if (!res.ok) {
        // Still apply for this session if user is a cashier without printer-manage permission
        setLabelDesign(nextDesign);
        setDesignModalOpen(false);
        notify('Label design applied for this session.');
        return;
      }

      if (res.data?.bootstrap) {
        setPrintBoot(res.data.bootstrap);
      }
      setLabelDesign(nextDesign);
      setDesignModalOpen(false);
      notify('Label design saved for future jobs');
    } finally {
      setSavingDesign(false);
    }
  };

  const handleSearchChange = (value: string) => {
    const trimmed = value.slice(0, 80);
    setQuery(trimmed);
    const q = trimmed.trim().toLowerCase();
    if (!q) return;
    const base = articleFilterId
      ? allVariants.filter((v) => v.productId === articleFilterId)
      : allVariants;
    const exactHits = base.filter(
      (v) => v.code.toLowerCase() === q || v.alias.toLowerCase() === q
    );
    if (exactHits.length === 1) {
      setSelectedVariantId(exactHits[0].variantId);
    }
  };

  // Context variants passed to Edit Label Design Studio so user can preview actual selected merchandise
  const designContextVariants = useMemo<ReferenceLabelVariant[]>(() => {
    if (mode === 'stock' && selectedBatchLines.length > 0) {
      return selectedBatchLines.map((it: any) => {
        const fromStock = variantById.get(it.variantId);
        if (fromStock) return fromStock;
        const parts = String(it.variantLabel || '')
          .split('·')
          .map((s) => s.trim())
          .filter(Boolean);
        return {
          variantId: it.variantId || it.id,
          productId: '',
          name: it.productName || 'Item',
          alias: it.sku || '',
          colour: parts[0] || '',
          size: parts[1] || '',
          code: it.barcode || it.sku || '000000',
          price: Number(it.price || 0),
          salePrice: it.salePrice != null ? Number(it.salePrice) : null,
        };
      });
    }
    if (selectedVariant) {
      return [
        selectedVariant,
        ...matchedVariants.filter((v) => v.variantId !== selectedVariant.variantId).slice(0, 20),
      ];
    }
    return matchedVariants.slice(0, 20);
  }, [mode, selectedBatchLines, variantById, selectedVariant, matchedVariants]);

  // Combined recent label jobs for the bottom "Label job history" list (last 20)
  const historyRows = useMemo(() => {
    const rows: Array<{ id: string; title: string; detail: string; at: string }> = [];

    for (const j of [...sessionJobs].reverse()) {
      rows.push({
        id: `s-${j.id}`,
        title: `${j.id} · ${j.status}`,
        detail: `${j.reason} · ${j.total} requested · ${j.confirmed ?? 'unverified'} good`,
        at: j.created,
      });
    }

    const dbLabelJobs = (printBoot?.recentJobs || []).filter(
      (pj) => pj.documentType === 'label' || pj.documentType === 'test_label'
    );
    for (const pj of dbLabelJobs) {
      rows.push({
        id: `db-${pj.id}`,
        title: `${pj.referenceLabel} · ${pj.status}`,
        detail: `${pj.mediaSize} · ${pj.copies} copies · ${new Date(pj.createdAt).toLocaleString()}`,
        at: pj.createdAt,
      });
    }

    return rows.slice(0, 20);
  }, [sessionJobs, printBoot]);

  const articleFilterName = useMemo(() => {
    if (!articleFilterId) return '';
    return products.find((p) => p.id === articleFilterId)?.name || 'Selected article';
  }, [articleFilterId, products]);

  const shownMatches = matchedVariants.slice(0, articleFilterId ? 250 : 8);
  const labelPrinterButtonName = defaultLabelPrinter?.name || 'label printer';

  return (
    <div
      className="zyro-labels-page"
      style={{
        height: '100%',
        width: '100%',
        overflowY: 'auto',
        background: '#F1E4D1',
        color: '#162660',
        fontFamily: "Outfit, 'Segoe UI', Roboto, system-ui, sans-serif",
        padding: isPhone ? '14px' : '20px 20px 32px',
      }}
    >
      <div
        className="orba-service-workspace"
        data-view="labels"
        style={{
          maxWidth: '960px',
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          color: '#162660',
          fontSize: '15px',
        }}
      >
        {/* 1. Reference Service Heading (.df-service-heading) */}
        <header className="df-service-heading">
          <div className="df-service-icon">
            <ScanBarcode size={isPhone ? 22 : 24} strokeWidth={1.8} className="df-icon" aria-hidden="true" />
          </div>
          <div>
            <h1>ZYRO Labels</h1>
            <p>Prepare barcode stickers and confirm actual print output.</p>
          </div>
        </header>

        {/* 2. Labels & Printers Workspace Switcher */}
        <div
          role="group"
          aria-label="Labels and printers workspace"
          style={{
            display: 'flex',
            gap: '6px',
            background: '#F8F2E9',
            border: '1px solid #D9CFC0',
            padding: '4px',
            borderRadius: '12px',
          }}
        >
          <button
            type="button"
            aria-pressed="false"
            onClick={() => onNavigate?.('printers')}
            style={{
              flex: 1,
              minHeight: '44px',
              border: 0,
              borderRadius: '9px',
              color: '#162660',
              background: 'transparent',
              cursor: 'pointer',
            }}
          >
            <Printer size={18} strokeWidth={1.8} className="df-icon" aria-hidden="true" />
            <span>Printer setup</span>
          </button>
          <button
            type="button"
            aria-pressed="true"
            onClick={() => void loadAll()}
            style={{
              flex: 1,
              minHeight: '44px',
              border: 0,
              borderRadius: '9px',
              color: '#162660',
              background: '#D0E6FD',
              cursor: 'pointer',
            }}
          >
            <ScanBarcode size={18} strokeWidth={1.8} className="df-icon" aria-hidden="true" />
            <span>Labels workspace</span>
          </button>
        </div>

        {/* 3. Edit Label Design Row (.pd-entry-row) */}
        <div className="pd-entry-row">
          <button
            type="button"
            className="pd-entry"
            onClick={() => setDesignModalOpen(true)}
          >
            <Pencil size={18} strokeWidth={1.8} aria-hidden="true" />
            <span>Edit label design</span>
          </button>
        </div>

        {/* Error banner if API failed */}
        {error && (
          <div
            role="alert"
            style={{
              padding: '12px 14px',
              borderRadius: '12px',
              background: '#FDF0EF',
              border: '1px solid #F4B9B4',
              color: '#B42318',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '13px',
            }}
          >
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* 4. Main Product Labels Card (.orba-label-card) */}
        <section
          className="orba-label-card"
          style={{
            background: '#ffffff',
            border: '1px solid #D9CFC0',
            borderRadius: '18px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          {/* Card Header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 style={{ fontSize: '20px', margin: 0 }}>Product labels</h2>
              <div style={{ fontSize: '13px', color: '#5B6585', marginTop: '2px' }}>
                {activeMedia.label} · select the exact sticker dimensions. · {activeMedia.dpi} DPI
                {defaultLabelPrinter ? ` · ${defaultLabelPrinter.name}` : ''}
              </div>
            </div>
            <span
              style={{
                background: '#D0E6FD',
                padding: '8px 12px',
                borderRadius: '10px',
                fontSize: '13px',
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {totalPendingCount} pending
            </span>
          </div>

          {/* Instruction Note */}
          <div
            role="note"
            style={{
              background: '#F8F2E9',
              padding: '12px',
              borderRadius: '10px',
              fontSize: '13px',
              lineHeight: 1.5,
            }}
          >
            Choose your label printer and confirm the number of good copies before preparing another job.
          </div>

          {loading ? (
            <div style={{ padding: '24px 12px', textAlign: 'center', color: '#5B6585', fontSize: '14px' }}>
              Loading Stock products, pending receipts, and printer profile…
            </div>
          ) : activeJob ? (
            /* ===================== STATE A: STEP 3 · CONFIRM OUTPUT ===================== */
            <div
              style={{
                border: '1px solid #D9CFC0',
                borderRadius: '14px',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <div className="orba-service-steps">
                <span>1 · Selected</span>
                <span>2 · Prepared</span>
                <span aria-current="step">3 · Confirm output</span>
              </div>

              <b>{activeJob.id} · Confirm output</b>
              <span style={{ fontSize: '13px', color: '#5B6585' }}>
                {activeJob.total} requested · {activeJob.media.w} × {activeJob.media.h} mm · file prepared, physical output unverified
              </span>

              <span style={{ fontSize: '13px', color: '#5B6585' }}>
                {activeJob.browserNote || 'File prepared · inspect actual output before confirming'}
              </span>

              <button
                type="button"
                disabled={Boolean(activeJob.browserPrintOpen)}
                onClick={() => downloadReferenceLabelDocument(activeJob)}
                style={{
                  minHeight: '44px',
                  border: '1px solid #D9CFC0',
                  borderRadius: '10px',
                  background: '#ffffff',
                  color: '#162660',
                  fontWeight: 600,
                  cursor: activeJob.browserPrintOpen ? 'not-allowed' : 'pointer',
                }}
              >
                Download prepared labels
              </button>

              {activeJob.lines.map((line) => (
                <div
                  key={`${line.variantId}-${line.code}`}
                  style={{
                    display: 'flex',
                    gap: '10px',
                    alignItems: 'center',
                    borderTop: '1px solid #E9E1D5',
                    paddingTop: '10px',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ fontSize: '14px' }}>{line.name}</b>
                    <div
                      style={{
                        fontSize: '12px',
                        color: '#5B6585',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {line.variant} · {line.code} · requested {line.q}
                    </div>
                  </div>
                  <label style={{ fontSize: '12px', display: 'grid', gap: '4px', textAlign: 'center' }}>
                    Good copies
                    <input
                      aria-label={`Good copies ${line.code}`}
                      inputMode="numeric"
                      value={confirmCounts[line.code] ?? ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (!/^\d{0,3}$/.test(v)) return;
                        setConfirmCounts((prev) => ({ ...prev, [line.code]: v }));
                      }}
                      style={{
                        display: 'block',
                        width: '75px',
                        height: '44px',
                        border: '1px solid #D9CFC0',
                        borderRadius: '9px',
                        padding: '6px',
                        textAlign: 'center',
                        background: '#ffffff',
                        color: '#162660',
                      }}
                    />
                  </label>
                </div>
              ))}

              <div className="orba-service-guidance" role="status">
                {confirmReadyHint}
              </div>

              <button
                type="button"
                className="zyro-label-primary-btn"
                disabled={!canConfirm}
                onClick={() => void handleConfirmGoodCopies()}
                style={{
                  minHeight: '46px',
                  border: 0,
                  borderRadius: '10px',
                  background: canConfirm ? '#162660' : '#ECE4D8',
                  color: canConfirm ? '#ffffff' : '#5B6585',
                  fontWeight: 600,
                  cursor: canConfirm ? 'pointer' : 'not-allowed',
                }}
              >
                {reconciling ? 'Recording output…' : 'Confirm actual good copies'}
              </button>

              <span style={{ fontSize: '12px', color: '#5B6585' }}>
                Enter 0 if nothing printed. If output is unknown, leave this job unresolved. Do not resend automatically.
              </span>
            </div>
          ) : (
            /* ===================== STATE B: STEPS 1–2 · SELECT & PREPARE ===================== */
            <>
              <div className="orba-service-steps" aria-label="Label workflow">
                <span aria-current={!canPrepare ? 'step' : undefined}>1 · Select stock</span>
                <span aria-current={canPrepare ? 'step' : undefined}>2 · Preview &amp; prepare</span>
                <span>3 · Confirm output</span>
              </div>

              {/* Label Source Toggle: New stock | Quick / replacement */}
              <div
                role="group"
                aria-label="Label source"
                style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}
              >
                <button
                  type="button"
                  aria-pressed={mode === 'stock'}
                  onClick={() => setMode('stock')}
                  style={{
                    minHeight: '44px',
                    flex: 1,
                    border: '1px solid #D9CFC0',
                    borderRadius: '10px',
                    background: mode === 'stock' ? '#D0E6FD' : '#ffffff',
                    color: '#162660',
                    cursor: 'pointer',
                  }}
                >
                  New stock
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'quick'}
                  onClick={() => setMode('quick')}
                  style={{
                    minHeight: '44px',
                    flex: 1,
                    border: '1px solid #D9CFC0',
                    borderRadius: '10px',
                    background: mode === 'quick' ? '#D0E6FD' : '#ffffff',
                    color: '#162660',
                    cursor: 'pointer',
                  }}
                >
                  Quick / replacement
                </button>
              </div>

              {/* MODE 1: NEW STOCK (Saved Stock Receipts / Pending Label Batches) */}
              {mode === 'stock' && (
                <>
                  <label style={{ fontSize: '13px', fontWeight: 600, display: 'grid', gap: '6px' }}>
                    Saved stock receipt
                    <select
                      aria-label="Saved stock receipt"
                      value={selectedBatchId}
                      onChange={(e) => setSelectedBatchId(e.target.value)}
                      style={{
                        width: '100%',
                        display: 'block',
                        minHeight: '44px',
                        border: '1px solid #D9CFC0',
                        borderRadius: '10px',
                        background: '#ffffff',
                        color: '#162660',
                        padding: '8px',
                      }}
                    >
                      <option value="">Choose received stock</option>
                      {pendingBatches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.batchNumber} · {sourceTypeLabel(b.sourceType)} · {b.remainingQty} pending
                        </option>
                      ))}
                    </select>
                  </label>

                  {selectedBatchLines.map((line: any) => (
                    <div
                      key={line.id}
                      style={{
                        display: 'flex',
                        gap: '8px',
                        alignItems: 'center',
                        borderBottom: '1px solid #E9E1D5',
                        padding: '8px 0',
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <b style={{ fontSize: '14px' }}>{line.productName}</b>
                        <div
                          style={{
                            fontSize: '12px',
                            color: '#5B6585',
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {[line.variantLabel, line.barcode || line.sku].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                      <b style={{ fontVariantNumeric: 'tabular-nums' }}>{line.remainingQty}</b>
                    </div>
                  ))}

                  <span style={{ fontSize: '12px', color: '#5B6585' }}>
                    {!selectedBatch
                      ? 'Quantities come from the selected receipt.'
                      : Number(selectedBatch.remainingQty || 0) > 250
                        ? 'First 250 pending copies per file. Reconcile before the next batch.'
                        : `${selectedBatch.remainingQty} copies remain. Already-tagged stock generates no pending labels.`}
                  </span>
                </>
              )}

              {/* MODE 2: QUICK / REPLACEMENT (Search Live Stock Catalogue) */}
              {mode === 'quick' && (
                <>
                  {articleFilterId && (
                    <div
                      style={{
                        background: '#D0E6FD',
                        padding: '10px',
                        borderRadius: '10px',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <b style={{ flex: 1 }}>{articleFilterName} · Select size and colour</b>
                      <button
                        type="button"
                        onClick={() => {
                          setArticleFilterId('');
                          setQuery('');
                          setSelectedVariantId('');
                        }}
                        style={{
                          minHeight: '40px',
                          border: '1px solid #D9CFC0',
                          background: '#ffffff',
                          borderRadius: '8px',
                          padding: '6px 10px',
                          color: '#162660',
                          cursor: 'pointer',
                        }}
                      >
                        All products
                      </button>
                    </div>
                  )}

                  <label style={{ fontSize: '13px', fontWeight: 600, display: 'grid', gap: '6px' }}>
                    Search or scan a product
                    <input
                      aria-label="Find label product"
                      type="search"
                      value={query}
                      onChange={(e) => handleSearchChange(e.target.value)}
                      placeholder="Barcode, article, SKU, name"
                      style={{
                        display: 'block',
                        width: '100%',
                        height: '46px',
                        border: '1px solid #D9CFC0',
                        borderRadius: '10px',
                        padding: '10px',
                        background: '#ffffff',
                        color: '#162660',
                      }}
                    />
                  </label>

                  <div
                    aria-label="Matching label variants"
                    style={{
                      display: 'grid',
                      gap: '6px',
                      maxHeight: '220px',
                      overflowY: 'auto',
                      overscrollBehavior: 'contain',
                      padding: '2px',
                    }}
                  >
                    {shownMatches.map((v) => {
                      const isPicked = selectedVariantId === v.variantId;
                      return (
                        <button
                          key={v.variantId}
                          type="button"
                          aria-pressed={isPicked}
                          onClick={() => setSelectedVariantId(v.variantId)}
                          style={{
                            textAlign: 'left',
                            border: '1px solid #D9CFC0',
                            borderRadius: '10px',
                            background: isPicked ? '#D0E6FD' : '#ffffff',
                            padding: '10px',
                            minHeight: '44px',
                            color: '#162660',
                            cursor: 'pointer',
                          }}
                        >
                          <b>{v.name}</b>
                          <div style={{ fontSize: '12px', overflowWrap: 'anywhere', color: '#454F70' }}>
                            {[v.productType, v.alias, v.colour, v.size, v.code]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <span style={{ fontSize: '12px', color: '#5B6585' }}>
                    {query.trim() || articleFilterId
                      ? `${matchedVariants.length} matches · showing ${shownMatches.length} · refine search if needed`
                      : allVariants.length > 0
                        ? `Showing ${shownMatches.length} of ${allVariants.length} active Stock variants · search or scan to filter.`
                        : 'No active Stock products found yet. Add articles in Stock first.'}
                  </span>

                  {selectedVariant && (
                    <div className="polish-selected-barcode" role="status">
                      <b>Selected barcode</b>
                      <span>
                        {[selectedVariant.colour, selectedVariant.size, selectedVariant.code]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                  )}

                  <label style={{ fontSize: '13px', fontWeight: 600, display: 'grid', gap: '6px' }}>
                    Copies (1–250)
                    <input
                      aria-label="Replacement copies"
                      inputMode="numeric"
                      value={copiesStr}
                      onChange={(e) => {
                        if (/^\d{0,3}$/.test(e.target.value)) setCopiesStr(e.target.value);
                      }}
                      style={{
                        display: 'block',
                        width: '100%',
                        height: '44px',
                        border: '1px solid #D9CFC0',
                        borderRadius: '10px',
                        padding: '10px',
                        background: '#ffffff',
                        color: '#162660',
                      }}
                    />
                  </label>

                  <div
                    className="polish-label-reasons"
                    role="group"
                    aria-label="Reason shortcuts"
                  >
                    {REASON_SHORTCUTS.map((rText) => (
                      <button
                        key={rText}
                        type="button"
                        aria-pressed={reason === rText}
                        onClick={() => setReason(rText)}
                      >
                        {rText}
                      </button>
                    ))}
                  </div>

                  <label style={{ fontSize: '13px', fontWeight: 600, display: 'grid', gap: '6px' }}>
                    Reason
                    <input
                      aria-label="Replacement reason"
                      maxLength={80}
                      value={reason}
                      onChange={(e) => setReason(e.target.value.slice(0, 80))}
                      placeholder="Damaged or missing sticker"
                      style={{
                        display: 'block',
                        width: '100%',
                        height: '44px',
                        border: '1px solid #D9CFC0',
                        borderRadius: '10px',
                        padding: '10px',
                        background: '#ffffff',
                        color: '#162660',
                      }}
                    />
                  </label>
                </>
              )}

              {/* Live Scannable Code 128 Label Preview */}
              {previewRendered && previewRendered.ok && (
                <div
                  style={{
                    background: '#F8F2E9',
                    borderRadius: '12px',
                    padding: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <img
                    alt="Scannable Code 128 label preview"
                    src={previewRendered.src}
                    style={{
                      width: '152px',
                      maxWidth: '100%',
                      height: 'auto',
                      background: '#ffffff',
                      border: '1px solid #E9E1D5',
                    }}
                  />
                  <div style={{ flex: 1, minWidth: '120px', fontSize: '13px' }}>
                    <b>Actual Code 128</b>
                    <div>{previewRendered.text}</div>
                    <div style={{ color: '#5B6585' }}>
                      {activeMedia.label} · {activeMedia.dpi} DPI
                    </div>
                  </div>
                </div>
              )}

              {/* Readiness Guidance Banner */}
              <div className="orba-service-guidance" role="status">
                {labelReadyHint}
              </div>

              {/* Action Buttons (.orba-label-actions) */}
              <div className="orba-label-actions">
                <button
                  type="button"
                  disabled={!canPrepare}
                  onClick={handlePrintLabels}
                  style={{
                    minHeight: '48px',
                    border: 0,
                    borderRadius: '12px',
                    background: canPrepare ? '#162660' : '#ECE4D8',
                    color: canPrepare ? '#ffffff' : '#5B6585',
                    cursor: canPrepare ? 'pointer' : 'not-allowed',
                  }}
                >
                  <Printer size={18} strokeWidth={1.8} className="df-icon" aria-hidden="true" />
                  <span>Print labels · select {labelPrinterButtonName}</span>
                </button>
                <button
                  type="button"
                  disabled={!canPrepare}
                  onClick={handleDownloadLabels}
                  style={{
                    minHeight: '48px',
                    border: 0,
                    borderRadius: '12px',
                    background: canPrepare ? '#162660' : '#ECE4D8',
                    color: canPrepare ? '#ffffff' : '#5B6585',
                    cursor: canPrepare ? 'pointer' : 'not-allowed',
                  }}
                >
                  <Download size={18} strokeWidth={1.8} className="df-icon" aria-hidden="true" />
                  <span>Prepare and download {prepareCount} labels</span>
                </button>
              </div>
            </>
          )}

          {/* 5. Label Job History Section */}
          <div style={{ borderTop: '1px solid #E9E1D5', paddingTop: '10px' }}>
            <h3 style={{ fontSize: '16px', margin: '0 0 8px' }}>Label job history</h3>
            <button
              type="button"
              onClick={() => setHistoryModalOpen(true)}
              style={{
                minHeight: '44px',
                width: '100%',
                border: '1px solid #D9CFC0',
                borderRadius: '10px',
                background: '#ffffff',
                color: '#162660',
                fontWeight: 600,
                marginBottom: '8px',
                cursor: 'pointer',
              }}
            >
              View barcode &amp; print history
            </button>

            {historyRows.map((h) => (
              <div
                key={h.id}
                style={{
                  padding: '9px 0',
                  borderBottom: '1px solid #E9E1D5',
                  fontSize: '13px',
                }}
              >
                <b>{h.title}</b>
                <div style={{ color: '#5B6585' }}>{h.detail}</div>
              </div>
            ))}

            <span style={{ fontSize: '12px', color: '#5B6585', display: 'block', marginTop: '6px' }}>
              {historyRows.length > 0
                ? 'Last 20 label jobs. No stock movement from label jobs.'
                : 'No label jobs yet.'}
            </span>
          </div>
        </section>
      </div>

      {/* Edit Label Design Studio Dialog (#orba-print-studio) */}
      <LabelDesignStudioDialog
        open={designModalOpen}
        initialDesign={labelDesign}
        shopName={shopName}
        initialMedia={activeMedia.key}
        initialDpi={activeDpi}
        contextVariants={designContextVariants}
        selectedVariantId={previewVariant?.variantId || selectedVariantId}
        saving={savingDesign}
        onClose={() => setDesignModalOpen(false)}
        onSave={handleSaveLabelDesign}
      />

      {/* Barcode & Print History Dialog (#m5-history-dialog) */}
      <BarcodePrintHistoryDialog
        open={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        sessionJobs={sessionJobs}
        printJobs={printBoot?.recentJobs || []}
        batches={batches}
        barcodes={barcodes}
      />

      {/* Local Toast fallback */}
      {localToast && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: '18px',
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#162660',
            color: '#ffffff',
            padding: '10px 18px',
            borderRadius: '999px',
            fontSize: '13.5px',
            fontWeight: 500,
            boxShadow: '0 8px 24px rgba(17,30,80,0.28)',
            zIndex: 10050,
            maxWidth: 'calc(100vw - 24px)',
            textAlign: 'center',
          }}
        >
          {localToast}
        </div>
      )}
    </div>
  );
}
