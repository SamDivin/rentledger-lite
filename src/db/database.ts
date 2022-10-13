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
