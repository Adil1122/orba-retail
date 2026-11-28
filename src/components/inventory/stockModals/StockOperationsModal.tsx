'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { stockApi } from '@/lib/stockApi';
import {
  StockModalShell,
  modalInputStyle,
  modalLabelStyle,
  primaryBtnStyle,
  secondaryBtnStyle,
} from './StockModalShell';

interface StockOperationsModalProps {
  open: boolean;
  initialTab?: 'adjust' | 'quarantine' | 'reservations' | 'count' | 'transfer' | 'history';
  initialVariantId?: string | null;
  products: any[];
  branches: Array<{ id: string; name: string; isMain?: boolean }>;
  activeBranchId?: string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: (msg?: string) => void;
}

export function StockOperationsModal({
  open,
  initialTab = 'adjust',
  initialVariantId,
  products,
  branches,
  activeBranchId,
  canWrite,
  onClose,
  onChanged,
}: StockOperationsModalProps) {
  const [tab, setTab] = useState<'adjust' | 'quarantine' | 'reservations' | 'count' | 'transfer' | 'history'>(initialTab);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Shared variant list flattened from products
  const allVariants = useMemo(() => {
    const out: any[] = [];
    for (const p of products) {
      for (const v of p.variants || []) {
        out.push({
          ...v,
          productName: p.name,
          productSku: p.sku,
          fullLabel: `${p.name} (${p.sku}) · ${v.variantName}`,
        });
      }
    }
    return out;
  }, [products]);

  // Adjust / Quarantine / Reserve form state
  const [selectedVarId, setSelectedVarId] = useState('');
  const [operation, setOperation] = useState('add');
  const [qty, setQty] = useState('1');
  const [reason, setReason] = useState('');

  // Count state
  const [countItems, setCountItems] = useState<Record<string, number>>({});
  const [countNotes, setCountNotes] = useState('');

  // Transfer state
  const [toBranchId, setToBranchId] = useState('');
  const [transferVarId, setTransferVarId] = useState('');
  const [transferQty, setTransferQty] = useState('1');
  const [transferNotes, setTransferNotes] = useState('');

  // Loaded operational records
  const [movements, setMovements] = useState<any[]>([]);
  const [reservations, setReservations] = useState<any[]>([]);
  const [quarantine, setQuarantine] = useState<any[]>([]);
  const [counts, setCounts] = useState<any[]>([]);
  const [transfers, setTransfers] = useState<any[]>([]);

  const loadOperationalData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [mRes, rqRes, cRes, tRes] = await Promise.all([
      stockApi.listMovements({ limit: 80 }, activeBranchId),
      stockApi.listReservationsAndQuarantine(activeBranchId),
      stockApi.listStockCounts(activeBranchId),
      stockApi.listTransfers(),
    ]);
    setLoading(false);
    if (mRes.ok) setMovements(mRes.data.movements || []);
    if (rqRes.ok) {
      setReservations(rqRes.data.reservations || []);
      setQuarantine(rqRes.data.quarantine || []);
    }
    if (cRes.ok) setCounts(cRes.data.counts || []);
    if (tRes.ok) setTransfers(tRes.data.transfers || []);
  }, [activeBranchId]);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setError(null);
    setReason('');
    setQty('1');
    void loadOperationalData();

    const firstVarId = initialVariantId || allVariants[0]?.id || '';
    setSelectedVarId(firstVarId);
    setTransferVarId(firstVarId);

    const otherBranch = branches.find((b) => b.id !== activeBranchId);
    setToBranchId(otherBranch?.id || '');
  }, [open, initialTab, initialVariantId, allVariants, branches, activeBranchId, loadOperationalData]);

  const runAdjustment = async (opOverride?: string, varOverride?: string, qtyOverride?: number, reasonOverride?: string) => {
    setError(null);
    const vId = varOverride || selectedVarId;
    const op = opOverride || operation;
    const q = qtyOverride !== undefined ? qtyOverride : parseInt(qty || '0', 10);
    const r = (reasonOverride ?? reason).trim();

    if (!vId) {
      setError('Select a product variant.');
      return;
    }
    if (!r) {
      setError('Enter a clear reason for the audit log.');
      return;
    }

    setSaving(true);
    const res = await stockApi.adjustStock(
      { variantId: vId, operation: op, quantity: Math.max(0, q || 0), reason: r },
      activeBranchId
    );
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Stock operation failed.');
      return;
    }
    setReason('');
    await loadOperationalData();
    onChanged('Stock updated & logged in movement history');
  };

  const handleCommitStockCount = async () => {
    setError(null);
    const entries = Object.entries(countItems).map(([variantId, countedQty]) => ({
      variantId,
      countedQty,
    }));
    if (entries.length === 0) {
      setError('Enter counted quantities for at least one variant below.');
      return;
    }
    setSaving(true);
    const res = await stockApi.createStockCount(
      {
        scopeMode: 'spot',
        notes: countNotes.trim() || 'Spot stocktake',
        commitNow: true,
        items: entries,
      },
      activeBranchId
    );
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not reconcile stock count.');
      return;
    }
    setCountItems({});
    setCountNotes('');
    await loadOperationalData();
    onChanged(`Stock count ${res.data.countNumber} committed (${res.data.reconciledItems} adjustments)`);
  };

  const handleCreateTransfer = async () => {
    setError(null);
    if (!toBranchId) {
      setError('Select a destination branch.');
      return;
    }
    if (!transferVarId) {
      setError('Select a variant to transfer.');
      return;
    }
    const q = Math.max(1, parseInt(transferQty || '1', 10) || 1);
    setSaving(true);
    const res = await stockApi.createTransfer({
      fromBranchId: activeBranchId,
      toBranchId,
      notes: transferNotes.trim() || undefined,
      items: [{ variantId: transferVarId, quantity: q }],
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error?.message || 'Could not complete branch transfer.');
      return;
    }
    setTransferNotes('');
    await loadOperationalData();
    onChanged(`Transfer ${res.data.transferNumber} completed`);
  };

  return (
    <StockModalShell
      open={open}
      onClose={onClose}
      title="Stock Operations"
      subtitle="Auditable adjustments, damaged/quarantine disposition, customer reservations, stocktakes, inter-branch transfers, and full movement ledger."
      maxWidth={940}
      footer={
        <button type="button" style={secondaryBtnStyle} onClick={onClose}>
          Close
        </button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', borderBottom: '1px solid #E9E1D5', paddingBottom: '10px' }}>
          {(
            [
              ['adjust', 'Adjust Stock'],
              ['quarantine', `Damaged / Quarantine (${quarantine.length})`],
              ['reservations', `Reservations (${reservations.length})`],
              ['count', 'Stock Count'],
              ['transfer', 'Branch Transfer'],
              ['history', `History (${movements.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setError(null);
                if (id === 'quarantine') setOperation('quarantine');
                else if (id === 'reservations') setOperation('reserve');
                else if (id === 'adjust') setOperation('add');
              }}
              style={{
                height: '36px',
                padding: '0 12px',
                borderRadius: '9px',
                border: tab === id ? '2px solid #162660' : '1px solid #D9CFC0',
                background: tab === id ? '#162660' : '#FFFFFF',
                color: tab === id ? '#FFFFFF' : '#162660',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {error ? (
          <div
            role="alert"
            style={{
              padding: '10px 14px',
              borderRadius: '10px',
              background: '#FDF0EF',
              border: '1px solid #F4B9B4',
              color: '#B42318',
              fontSize: '13.5px',
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        ) : null}

        {tab === 'adjust' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <label style={modalLabelStyle}>Product Variant</label>
              <select style={modalInputStyle} value={selectedVarId} onChange={(e) => setSelectedVarId(e.target.value)}>
                {allVariants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.fullLabel} — On hand: {v.onHand}, Avail: {v.available}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px 1.4fr', gap: '10px' }}>
              <div>
                <label style={modalLabelStyle}>Operation</label>
                <select style={modalInputStyle} value={operation} onChange={(e) => setOperation(e.target.value)}>
                  <option value="add">Add Stock (+)</option>
                  <option value="deduct">Deduct Stock (−)</option>
                  <option value="set">Set Exact On-Hand Count (=)</option>
                </select>
              </div>
              <div>
                <label style={modalLabelStyle}>Quantity</label>
                <input type="number" min="0" style={modalInputStyle} value={qty} onChange={(e) => setQty(e.target.value)} />
              </div>
              <div>
                <label style={modalLabelStyle}>Reason *</label>
                <input
                  style={modalInputStyle}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Found in store room, Shrinkage, Display pair"
                />
              </div>
            </div>
            {canWrite ? (
              <div>
                <button type="button" style={primaryBtnStyle} onClick={() => runAdjustment()} disabled={saving}>
                  {saving ? 'Applying…' : 'Apply Stock Adjustment'}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {tab === 'quarantine' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {canWrite ? (
              <div
                style={{
                  padding: '12px',
                  borderRadius: '12px',
                  background: '#FAF6F0',
                  border: '1px solid #E9E1D5',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '14px' }}>Move Damaged / Defective Stock to Quarantine</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 90px 1.3fr auto', gap: '8px', alignItems: 'end' }}>
                  <div>
                    <label style={modalLabelStyle}>Variant</label>
                    <select style={modalInputStyle} value={selectedVarId} onChange={(e) => setSelectedVarId(e.target.value)}>
                      {allVariants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.fullLabel} (Avail: {v.available})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={modalLabelStyle}>Qty</label>
                    <input type="number" min="1" style={modalInputStyle} value={qty} onChange={(e) => setQty(e.target.value)} />
                  </div>
                  <div>
                    <label style={modalLabelStyle}>Defect / Damage Reason *</label>
                    <input style={modalInputStyle} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Scuffed toe, broken zipper" />
                  </div>
                  <button
                    type="button"
                    style={primaryBtnStyle}
                    onClick={() => runAdjustment('quarantine')}
                    disabled={saving}
                  >
                    Quarantine
                  </button>
                </div>
              </div>
            ) : null}

            {quarantine.length === 0 ? (
              <div style={{ padding: '18px', textAlign: 'center', color: '#5B6585' }}>No items currently in damaged/quarantine.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {quarantine.map((q) => (
                  <div
                    key={q.variantId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: '1px solid #E9E1D5',
                    }}
                  >
                    <div>
                      <b>{q.productName}</b> · {q.variantLabel}
                      <div style={{ fontSize: '12px', color: '#B42318', fontWeight: 600 }}>
                        Quarantined: {q.quarantined} unit(s)
                      </div>
                    </div>
                    {canWrite ? (
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          style={{ ...secondaryBtnStyle, height: '32px', fontSize: '12px' }}
                          onClick={() =>
                            runAdjustment('release_quarantine', q.variantId, q.quarantined, 'Repaired & returned to sellable stock')
                          }
                          disabled={saving}
                        >
                          Return to Sellable
                        </button>
                        <button
                          type="button"
                          style={{ ...secondaryBtnStyle, height: '32px', fontSize: '12px', color: '#B42318' }}
                          onClick={() =>
                            runAdjustment('writeoff_quarantine', q.variantId, q.quarantined, 'Written off damaged inventory')
                          }
                          disabled={saving}
                        >
                          Write Off
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {tab === 'reservations' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {canWrite ? (
              <div
                style={{
                  padding: '12px',
                  borderRadius: '12px',
                  background: '#FAF6F0',
                  border: '1px solid #E9E1D5',
                  display: 'grid',
                  gridTemplateColumns: '1.5fr 90px 1.3fr auto',
                  gap: '8px',
                  alignItems: 'end',
                }}
              >
                <div>
                  <label style={modalLabelStyle}>Variant to Hold / Reserve</label>
                  <select style={modalInputStyle} value={selectedVarId} onChange={(e) => setSelectedVarId(e.target.value)}>
                    {allVariants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.fullLabel} (Avail: {v.available})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={modalLabelStyle}>Qty</label>
                  <input type="number" min="1" style={modalInputStyle} value={qty} onChange={(e) => setQty(e.target.value)} />
                </div>
                <div>
                  <label style={modalLabelStyle}>Customer / Hold Note *</label>
                  <input style={modalInputStyle} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. WhatsApp order #42" />
                </div>
                <button type="button" style={primaryBtnStyle} onClick={() => runAdjustment('reserve')} disabled={saving}>
                  Hold Stock
                </button>
              </div>
            ) : null}

            {reservations.length === 0 ? (
              <div style={{ padding: '18px', textAlign: 'center', color: '#5B6585' }}>No active stock holds or reservations.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {reservations.map((r) => (
                  <div
                    key={r.variantId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: '1px solid #E9E1D5',
                    }}
                  >
                    <div>
                      <b>{r.productName}</b> · {r.variantLabel}
                      <div style={{ fontSize: '12px', color: '#2E46A0', fontWeight: 600 }}>
                        Reserved: {r.reserved} unit(s)
                      </div>
                    </div>
                    {canWrite ? (
                      <button
                        type="button"
                        style={{ ...secondaryBtnStyle, height: '32px', fontSize: '12px' }}
                        onClick={() => runAdjustment('release_reserve', r.variantId, r.reserved, 'Reservation released')}
                        disabled={saving}
                      >
                        Release Hold
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {tab === 'count' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ fontSize: '13px', color: '#5B6585' }}>
              Enter physical counted quantities for any variants you checked. Variances are reconciled and logged automatically.
            </div>
            <div style={{ maxHeight: '260px', overflowY: 'auto', border: '1px solid #E9E1D5', borderRadius: '10px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ background: '#F6F0E7', textAlign: 'left' }}>
                    <th style={{ padding: '8px 10px' }}>Variant</th>
                    <th style={{ padding: '8px 10px', textAlign: 'right' }}>System On-Hand</th>
                    <th style={{ padding: '8px 10px', width: '130px' }}>Counted Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {allVariants.slice(0, 40).map((v) => (
                    <tr key={v.id} style={{ borderTop: '1px solid #E9E1D5' }}>
                      <td style={{ padding: '7px 10px' }}>{v.fullLabel}</td>
                      <td style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 700 }}>{v.onHand}</td>
                      <td style={{ padding: '6px 10px' }}>
                        <input
                          type="number"
                          min="0"
                          placeholder={String(v.onHand)}
                          value={countItems[v.id] ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCountItems((prev) => {
                              const next = { ...prev };
                              if (val === '') delete next[v.id];
                              else next[v.id] = Math.max(0, parseInt(val, 10) || 0);
                              return next;
                            });
                          }}
                          style={{ ...modalInputStyle, height: '32px' }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
              <input
                style={modalInputStyle}
                value={countNotes}
                onChange={(e) => setCountNotes(e.target.value)}
                placeholder="Stocktake note (e.g. Monthly shelf audit)"
              />
              {canWrite ? (
                <button type="button" style={{ ...primaryBtnStyle, flexShrink: 0 }} onClick={handleCommitStockCount} disabled={saving}>
                  {saving ? 'Reconciling…' : 'Commit Stock Count'}
                </button>
              ) : null}
            </div>

            {counts.length > 0 ? (
              <div style={{ marginTop: '6px' }}>
                <div style={{ fontWeight: 700, fontSize: '13.5px', marginBottom: '6px' }}>Recent Stock Counts</div>
                {counts.slice(0, 5).map((c) => (
                  <div key={c.id} style={{ fontSize: '12.5px', padding: '6px 0', borderTop: '1px solid #E9E1D5', color: '#454F70' }}>
                    <b>{c.countNumber}</b> · {c.itemCount} item(s) · Variance {c.totalVariance > 0 ? `+${c.totalVariance}` : c.totalVariance} ·{' '}
                    {new Date(c.createdAt).toLocaleDateString()}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {tab === 'transfer' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {branches.length < 2 ? (
              <div style={{ padding: '16px', borderRadius: '12px', background: '#FAF6F0', border: '1px solid #E9E1D5', fontSize: '13.5px', color: '#454F70' }}>
                Your business currently has 1 active branch. Add a second branch in Settings to transfer stock between branches.
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 90px 1fr auto', gap: '8px', alignItems: 'end' }}>
                <div>
                  <label style={modalLabelStyle}>Variant</label>
                  <select style={modalInputStyle} value={transferVarId} onChange={(e) => setTransferVarId(e.target.value)}>
                    {allVariants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.fullLabel} (Avail: {v.available})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={modalLabelStyle}>Destination Branch</label>
                  <select style={modalInputStyle} value={toBranchId} onChange={(e) => setToBranchId(e.target.value)}>
                    {branches
                      .filter((b) => b.id !== activeBranchId)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label style={modalLabelStyle}>Qty</label>
                  <input type="number" min="1" style={modalInputStyle} value={transferQty} onChange={(e) => setTransferQty(e.target.value)} />
                </div>
                <div>
                  <label style={modalLabelStyle}>Note</label>
                  <input style={modalInputStyle} value={transferNotes} onChange={(e) => setTransferNotes(e.target.value)} placeholder="Optional" />
                </div>
                {canWrite ? (
                  <button type="button" style={primaryBtnStyle} onClick={handleCreateTransfer} disabled={saving}>
                    Transfer
                  </button>
                ) : null}
              </div>
            )}

            {transfers.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {transfers.map((t) => (
                  <div key={t.id} style={{ padding: '10px 12px', borderRadius: '10px', border: '1px solid #E9E1D5', fontSize: '13px' }}>
                    <b>{t.transferNumber}</b> · {t.fromBranchName} → {t.toBranchName} · {t.status}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {tab === 'history' ? (
          loading ? (
            <div style={{ padding: '20px', textAlign: 'center', color: '#5B6585' }}>Loading movement history…</div>
          ) : movements.length === 0 ? (
            <div style={{ padding: '24px', textAlign: 'center', color: '#5B6585' }}>No stock movements recorded yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '380px', overflowY: 'auto' }}>
              {movements.map((m) => (
                <div
                  key={m.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '9px 12px',
                    borderRadius: '10px',
                    border: '1px solid #E9E1D5',
                    fontSize: '13px',
                  }}
                >
                  <div>
                    <b>{m.productName}</b> ({m.variantLabel}) · <span style={{ color: '#454F70' }}>{m.movementType}</span>
                    {m.reason ? <div style={{ fontSize: '12px', color: '#5B6585' }}>{m.reason}</div> : null}
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <b style={{ color: m.quantityDelta >= 0 ? '#14532D' : '#B42318' }}>
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </b>
                    <div style={{ fontSize: '11.5px', color: '#6E7794' }}>
                      {new Date(m.createdAt).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : null}
      </div>
    </StockModalShell>
  );
}
