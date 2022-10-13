import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_SQL = fs.readFileSync(path.resolve(__dirname, '../../db/schema.sql'), 'utf8');

export async function createRentDatabase(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SCHEMA_SQL);

  await db.exec(`
    INSERT INTO properties (property_id, property_name, district, sector, landlord_name) VALUES
      ('prop-kicukiro-1', 'Imena Heights Kicukiro', 'Kicukiro', 'Niboye', 'Mukamana Chantal'),
      ('prop-kimironko-2', 'Kimironko Commercial Arcade', 'Gasabo', 'Kimironko', 'Habimana Jean-Paul')
    ON CONFLICT DO NOTHING;

    INSERT INTO leases (lease_id, property_id, unit_code, tenant_name, tenant_phone, monthly_rent_rwf, deposit_required_rwf, start_date) VALUES
      ('lease-kicukiro-b204', 'prop-kicukiro-1', 'B-204', 'Niyonzima Patrick', '+250788412903', 180000, 180000, '2022-07-01'),
      ('lease-kimironko-s12', 'prop-kimironko-2', 'Shop-S12', 'Uwase Clarisse', '+250783551029', 250000, 500000, '2022-08-01')
    ON CONFLICT DO NOTHING;

    INSERT INTO rent_obligations (obligation_id, lease_id, period_month, due_date, amount_due_rwf, description) VALUES
      ('ob-b204-2022-07', 'lease-kicukiro-b204', '2022-07', '2022-07-05', 180000, 'July 2022 Residential Rent'),
      ('ob-b204-2022-08', 'lease-kicukiro-b204', '2022-08', '2022-08-05', 180000, 'August 2022 Residential Rent'),
      ('ob-b204-2022-09', 'lease-kicukiro-b204', '2022-09', '2022-09-05', 180000, 'September 2022 Residential Rent'),
      ('ob-b204-2022-10', 'lease-kicukiro-b204', '2022-10', '2022-10-05', 180000, 'October 2022 Residential Rent'),
      ('ob-s12-2022-08', 'lease-kimironko-s12', '2022-08', '2022-08-05', 250000, 'August 2022 Retail Stall Lease'),
      ('ob-s12-2022-09', 'lease-kimironko-s12', '2022-09', '2022-09-05', 250000, 'September 2022 Retail Stall Lease'),
      ('ob-s12-2022-10', 'lease-kimironko-s12', '2022-10', '2022-10-05', 250000, 'October 2022 Retail Stall Lease')
    ON CONFLICT DO NOTHING;

    INSERT INTO rent_receipts (receipt_id, lease_id, receipt_ref, entry_kind, payment_channel, amount_rwf, paid_at, memo, reverses_receipt_id) VALUES
      ('rcp-b204-1', 'lease-kicukiro-b204', 'RCT-2022-1001', 'PAYMENT', 'MTN_MOMO', 180000, '2022-07-04', 'Full July rent via MoMo', NULL),
      ('rcp-b204-2', 'lease-kicukiro-b204', 'RCT-2022-1002', 'PAYMENT', 'MTN_MOMO', 240000, '2022-08-09', 'Aug rent + 60k partial toward Sep', NULL),
      ('rcp-b204-3', 'lease-kicukiro-b204', 'RCT-2022-1003', 'PAYMENT', 'AIRTEL_MONEY', 150000, '2022-09-18', 'Clears Sep balance (120k) + 30k toward Oct', NULL),
      ('rcp-s12-1', 'lease-kimironko-s12', 'RCT-2022-2001', 'PAYMENT', 'BANK_TRANSFER', 350000, '2022-08-05', 'Aug stall rent + 100k Sep advance', NULL),
      ('rcp-s12-2', 'lease-kimironko-s12', 'RCT-2022-2002', 'PAYMENT', 'MTN_MOMO', 150000, '2022-09-10', 'Completes Sep retail rent', NULL)
    ON CONFLICT DO NOTHING;

    INSERT INTO security_deposit_ledger (deposit_event_id, lease_id, event_kind, amount_rwf, recorded_at, note) VALUES
      ('dep-b204-1', 'lease-kicukiro-b204', 'ESCROW_RECEIPT', 180000, '2022-07-01', '1-month residential security deposit'),
      ('dep-s12-1', 'lease-kimironko-s12', 'ESCROW_RECEIPT', 500000, '2022-08-01', '2-month commercial stall escrow')
    ON CONFLICT DO NOTHING;
  `);

  return db;
}
