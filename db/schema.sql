-- RentLedger Lite (Oct 2022) — Append-Only Tenancy, Rent Obligations & Receipt Ledger

CREATE TABLE IF NOT EXISTS properties (
  property_id TEXT PRIMARY KEY,
  property_name TEXT NOT NULL,
  district TEXT NOT NULL,
  sector TEXT NOT NULL,
  landlord_name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS leases (
  lease_id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(property_id),
  unit_code TEXT NOT NULL,
  tenant_name TEXT NOT NULL,
  tenant_phone TEXT NOT NULL,
  monthly_rent_rwf BIGINT NOT NULL CHECK (monthly_rent_rwf > 0),
  deposit_required_rwf BIGINT NOT NULL CHECK (deposit_required_rwf >= 0),
  start_date TEXT NOT NULL,
  UNIQUE(property_id, unit_code)
);

CREATE TABLE IF NOT EXISTS rent_obligations (
  obligation_id TEXT PRIMARY KEY,
  lease_id TEXT NOT NULL REFERENCES leases(lease_id),
  period_month TEXT NOT NULL CHECK (period_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  due_date TEXT NOT NULL,
  amount_due_rwf BIGINT NOT NULL CHECK (amount_due_rwf > 0),
  description TEXT NOT NULL,
  UNIQUE(lease_id, period_month)
);

CREATE TABLE IF NOT EXISTS rent_receipts (
  receipt_id TEXT PRIMARY KEY,
  seq_no BIGSERIAL UNIQUE NOT NULL,
  lease_id TEXT NOT NULL REFERENCES leases(lease_id),
  receipt_ref TEXT UNIQUE NOT NULL,
  entry_kind TEXT NOT NULL CHECK (entry_kind IN ('PAYMENT', 'REVERSAL')),
  payment_channel TEXT NOT NULL CHECK (payment_channel IN ('MTN_MOMO', 'AIRTEL_MONEY', 'BANK_TRANSFER', 'CASH_SIGNED')),
  amount_rwf BIGINT NOT NULL CHECK (amount_rwf > 0),
  paid_at TEXT NOT NULL,
  memo TEXT NOT NULL,
  reverses_receipt_id TEXT UNIQUE REFERENCES rent_receipts(receipt_id)
);

CREATE TABLE IF NOT EXISTS security_deposit_ledger (
  deposit_event_id TEXT PRIMARY KEY,
  seq_no BIGSERIAL UNIQUE NOT NULL,
  lease_id TEXT NOT NULL REFERENCES leases(lease_id),
  event_kind TEXT NOT NULL CHECK (event_kind IN ('ESCROW_RECEIPT', 'REFUND_RELEASE', 'REVERSAL')),
  amount_rwf BIGINT NOT NULL CHECK (amount_rwf > 0),
  recorded_at TEXT NOT NULL,
  note TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS idempotency_ledger (
  idempotency_key TEXT PRIMARY KEY,
  request_hash TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  response_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION forbid_rent_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Append-only tenancy ledger violation: confirmed receipts and security deposit rows cannot be updated or deleted; post a linked REVERSAL entry instead.'
    USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_rent_receipts ON rent_receipts;
CREATE TRIGGER trg_immutable_rent_receipts
  BEFORE UPDATE OR DELETE ON rent_receipts
  FOR EACH ROW EXECUTE FUNCTION forbid_rent_ledger_mutation();

DROP TRIGGER IF EXISTS trg_immutable_deposit_ledger ON security_deposit_ledger;
CREATE TRIGGER trg_immutable_deposit_ledger
  BEFORE UPDATE OR DELETE ON security_deposit_ledger
  FOR EACH ROW EXECUTE FUNCTION forbid_rent_ledger_mutation();
