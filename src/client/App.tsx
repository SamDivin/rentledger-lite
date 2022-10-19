import React, { useEffect, useState } from 'react';
import {
  LOCALES,
  PAYMENT_CHANNELS,
  RENT_I18N,
  formatRwf,
  type FullLeaseStatement,
  type LeaseSummary,
  type Locale,
  type PaymentChannel,
  type ViewerRole,
} from '../shared/contracts.js';

function makeIdemKey(): string {
  return `rl-idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function App(): React.ReactElement {
  const [locale, setLocale] = useState<Locale>('en');
  const [viewer, setViewer] = useState<ViewerRole>('TENANT');
  const [leases, setLeases] = useState<LeaseSummary[]>([]);
  const [selectedLeaseId, setSelectedLeaseId] = useState<string>('');
  const [data, setData] = useState<FullLeaseStatement | null>(null);

  const [channel, setChannel] = useState<PaymentChannel>('MTN_MOMO');
  const [amountText, setAmountText] = useState<string>('90000');
  const [paidAt, setPaidAt] = useState<string>('2022-10-20');
  const [memo, setMemo] = useState<string>('Partial October rent installment');
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  const t = RENT_I18N[locale];

  useEffect(() => {
    void loadLeases();
  }, []);

  useEffect(() => {
    if (selectedLeaseId) {
      void loadStatement(selectedLeaseId, viewer);
    }
  }, [selectedLeaseId, viewer]);

  async function loadLeases(): Promise<void> {
    const res = await fetch('./api/leases');
    if (!res.ok) return;
    const json = (await res.json()) as { leases: LeaseSummary[] };
    setLeases(json.leases);
    if (json.leases[0]) {
      setSelectedLeaseId(json.leases[0].leaseId);
    }
  }

  async function loadStatement(leaseId: string, role: ViewerRole): Promise<void> {
    const res = await fetch(`./api/leases/${leaseId}/statement?viewer=${role}`);
    if (!res.ok) return;
    const json = (await res.json()) as FullLeaseStatement;
    setData(json);
  }

  async function handlePostReceipt(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!selectedLeaseId) return;
    setErrMsg(null);
    const amt = Number(amountText.trim());
    if (!Number.isInteger(amt) || amt <= 0) {
      setErrMsg('Amount must be a positive whole integer in RWF.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`./api/leases/${selectedLeaseId}/receipts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': makeIdemKey(),
        },
        body: JSON.stringify({
          paymentChannel: channel,
          amountRwf: amt,
          paidAt,
          memo: memo.trim() || 'Rent payment receipt',
        }),
      });
      const json = (await res.json()) as { message?: string };
      if (!res.ok) {
        setErrMsg(json.message ?? 'Failed to record receipt.');
        return;
      }
      await loadStatement(selectedLeaseId, viewer);
    } finally {
      setBusy(false);
    }
  }

  async function handleReverse(receiptId: string): Promise<void> {
    if (!selectedLeaseId) return;
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await fetch(`./api/leases/${selectedLeaseId}/receipts/${receiptId}/reverse`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': makeIdemKey(),
        },
        body: JSON.stringify({ reason: 'Dishonored / disputed payment reversal' }),
      });
      if (res.ok) {
        await loadStatement(selectedLeaseId, viewer);
      }
    } finally {
      setBusy(false);
    }
  }

  const reversedIds = new Set(
    (data?.receipts ?? [])
      .filter((r) => r.reversesReceiptId !== null)
      .map((r) => r.reversesReceiptId as string)
  );

  return (
    <div>
      <header className="rl-topbar no-print">
        <div className="rl-topbar-inner">
          <div className="rl-brand">
            <div className="rl-badge-icon">JV</div>
            <div>
              <div className="rl-title">{t.title} · OCT 2022</div>
              <div className="rl-sub">{t.subtitle}</div>
            </div>
          </div>

          <div className="rl-controls">
            <div className="rl-seg" role="group" aria-label={t.viewerLabel}>
              <button
                type="button"
                className={viewer === 'TENANT' ? 'active' : ''}
                onClick={() => setViewer('TENANT')}
              >
                {t.tenantView}
              </button>
              <button
                type="button"
                className={viewer === 'LANDLORD' ? 'active' : ''}
                onClick={() => setViewer('LANDLORD')}
              >
                {t.landlordView}
              </button>
            </div>

            <div className="rl-seg" role="group" aria-label="Language">
              {LOCALES.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  className={locale === loc ? 'active' : ''}
                  onClick={() => setLocale(loc)}
                >
                  {loc.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="rl-container">
        <section className="rl-lease-bar">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
            <label htmlFor="lease-select" style={{ fontWeight: 800, fontSize: '0.84rem' }}>
              Unit Lease:
            </label>
            <select
              id="lease-select"
              className="no-print"
              value={selectedLeaseId}
              onChange={(e) => setSelectedLeaseId(e.target.value)}
              style={{ minHeight: '38px', padding: '0.35rem 0.65rem', borderRadius: '8px' }}
            >
              {leases.map((l) => (
                <option key={l.leaseId} value={l.leaseId}>
                  {l.propertyName} · {l.unitCode} ({l.tenantName})
                </option>
              ))}
            </select>
            {data && (
              <span style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
                Landlord: <strong>{data.lease.landlordName}</strong> · Tenant:{' '}
                <strong>{data.lease.tenantName}</strong> ({viewer})
              </span>
            )}
          </div>

          {data && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              <span className="rl-digest-pill" title={data.statement.statementDigestHex}>
                ✓ {t.digestVerified}: {data.statement.statementDigestHex.slice(0, 14)}…
              </span>
              <a
                className="rl-btn-outline no-print"
                href={`./api/leases/${data.lease.leaseId}/statement.pdf`}
                target="_blank"
                rel="noreferrer"
              >
                ⬇ {t.pdfBtn}
              </a>
              <button
                type="button"
                className="rl-btn-outline no-print"
                onClick={() => window.print()}
              >
                🖨 {t.printBtn}
              </button>
            </div>
          )}
        </section>

        {data && (
          <>
            <section className="rl-kpi-grid">
              <article className="rl-kpi">
                <div className="rl-kpi-label">{t.billedKpi}</div>
                <div className="rl-kpi-val">{formatRwf(data.statement.totalBilledRwf)}</div>
              </article>
              <article className="rl-kpi">
                <div className="rl-kpi-label">{t.paidKpi}</div>
                <div className="rl-kpi-val ok">{formatRwf(data.statement.totalEffectivePaidRwf)}</div>
              </article>
              <article className="rl-kpi">
                <div className="rl-kpi-label">{t.arrearsKpi}</div>
                <div className={`rl-kpi-val ${data.statement.totalArrearsRwf > 0 ? 'arrears' : 'ok'}`}>
                  {formatRwf(data.statement.totalArrearsRwf)}
                </div>
              </article>
              <article className="rl-kpi">
                <div className="rl-kpi-label">{t.depositKpi}</div>
                <div className="rl-kpi-val ok">
                  {formatRwf(data.statement.depositHeldRwf)} / {formatRwf(data.lease.depositRequiredRwf)}
                </div>
              </article>
            </section>

            <div className="rl-grid-12">
              <section className="rl-card">
                <h2>{t.waterfallTitle}</h2>
                <div className="rl-ob-list">
                  {data.statement.obligations.map((ob) => {
                    const pct = Math.min(100, Math.round((ob.paidRwf / ob.amountDueRwf) * 100));
                    return (
                      <article key={ob.obligationId} className="rl-ob-card">
                        <div className="rl-ob-head">
                          <div>
                            <strong className="mono">{ob.periodMonth}</strong> ·{' '}
                            <span>{ob.description}</span>
                            <small style={{ color: 'var(--muted)', marginLeft: '0.4rem' }}>
                              (Due {ob.dueDate})
                            </small>
                          </div>
                          <span className={`rl-status ${ob.status}`}>{ob.status}</span>
                        </div>
                        <div className="rl-progress">
                          <div className="rl-progress-fill" style={{ width: `${pct}%` }} />
                        </div>
                        <div
                          className="mono"
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: '0.78rem',
                          }}
                        >
                          <span>Due: {formatRwf(ob.amountDueRwf)}</span>
                          <span>Paid: {formatRwf(ob.paidRwf)}</span>
                          <span style={{ fontWeight: 800 }}>Arrears: {formatRwf(ob.arrearsRwf)}</span>
                        </div>
                        {ob.allocations.length > 0 && (
                          <div className="rl-slice-chips">
                            {ob.allocations.map((sl) => (
                              <span key={`${sl.receiptId}-${ob.obligationId}`} className="rl-slice-chip">
                                {sl.receiptRef} → {formatRwf(sl.allocatedRwf)}
                              </span>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>

              <aside className="rl-card no-print">
                <h2>{t.recordPaymentTitle}</h2>
                {errMsg && (
                  <p style={{ color: 'var(--crimson)', fontWeight: 700, fontSize: '0.82rem' }} role="alert">
                    {errMsg}
                  </p>
                )}
                <form className="rl-form" onSubmit={handlePostReceipt}>
                  <div className="rl-field">
                    <label htmlFor="rl-amt">Amount (Integer RWF)</label>
                    <input
                      id="rl-amt"
                      type="text"
                      inputMode="numeric"
                      className="mono"
                      value={amountText}
                      onChange={(e) => setAmountText(e.target.value.replace(/[^\d]/g, ''))}
                    />
                  </div>
                  <div className="rl-field">
                    <label htmlFor="rl-chan">Channel</label>
                    <select
                      id="rl-chan"
                      value={channel}
                      onChange={(e) => setChannel(e.target.value as PaymentChannel)}
                    >
                      {PAYMENT_CHANNELS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="rl-field">
                    <label htmlFor="rl-date">Payment Date</label>
                    <input
                      id="rl-date"
                      type="date"
