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
