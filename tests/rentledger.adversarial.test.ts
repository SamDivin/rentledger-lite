import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createRentDatabase } from '../src/db/database.js';
import { createRentLedgerApp } from '../src/server/app.js';

describe('RentLedger Lite — Java 11 FIFO Arrears, PL/pgSQL Immutability & Adversarial Security', () => {
  it('proves Tenant and Landlord views produce byte-identical SHA-256 statements & oldest-first FIFO allocation', async () => {
    const db = await createRentDatabase();
    const app = createRentLedgerApp(db);

    const tenantRes = await request(app).get(
      '/api/leases/lease-kicukiro-b204/statement?viewer=TENANT'
    );
    const landlordRes = await request(app).get(
      '/api/leases/lease-kicukiro-b204/statement?viewer=LANDLORD'
    );

    expect(tenantRes.status).toBe(200);
    expect(landlordRes.status).toBe(200);
    expect(tenantRes.body.statement.statementDigestHex).toBe(
      landlordRes.body.statement.statementDigestHex
    );

    // Seeded lease-kicukiro-b204: 4 months * 180,000 = 720,000 billed; receipts 180k + 240k + 150k = 570,000 paid
    expect(tenantRes.body.statement.totalBilledRwf).toBe(720_000);
    expect(tenantRes.body.statement.totalEffectivePaidRwf).toBe(570_000);
    expect(tenantRes.body.statement.totalArrearsRwf).toBe(150_000);

    // Oldest-first FIFO: 2022-07 PAID, 2022-08 PAID, 2022-09 PAID, 2022-10 PARTIAL (30k paid, 150k arrears)
    const obs = tenantRes.body.statement.obligations;
    expect(obs[0].status).toBe('PAID');
    expect(obs[1].status).toBe('PAID');
    expect(obs[2].status).toBe('PAID');
    expect(obs[3].periodMonth).toBe('2022-10');
    expect(obs[3].status).toBe('PARTIAL');
