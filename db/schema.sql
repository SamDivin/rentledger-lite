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
