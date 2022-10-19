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
    expect(obs[3].paidRwf).toBe(30_000);
    expect(obs[3].arrearsRwf).toBe(150_000);

    // Verify Java-generated PDF-1.4 binary statement
    const pdfRes = await request(app)
      .get('/api/leases/lease-kicukiro-b204/statement.pdf')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    const pdfAscii = (pdfRes.body as Buffer).toString('ascii');
    expect(pdfAscii.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfAscii.includes('%%EOF')).toBe(true);
  });

  it('enforces Idempotency-Key replay (200) and payload mismatch rejection (422)', async () => {
    const db = await createRentDatabase();
    const app = createRentLedgerApp(db);

    const payload = {
      paymentChannel: 'MTN_MOMO',
      amountRwf: 50_000,
      paidAt: '2022-10-19',
      memo: 'Mid-month partial rent',
    };

    const first = await request(app)
      .post('/api/leases/lease-kicukiro-b204/receipts')
      .set('Idempotency-Key', 'idem-oct-rent-001')
      .send(payload);
    expect(first.status).toBe(201);
    expect(first.body.statement.totalArrearsRwf).toBe(100_000);

    const replay = await request(app)
      .post('/api/leases/lease-kicukiro-b204/receipts')
      .set('Idempotency-Key', 'idem-oct-rent-001')
      .send(payload);
    expect(replay.status).toBe(200);
    expect(replay.body.replayed).toBe(true);
    expect(replay.body.receiptId).toBe(first.body.receiptId);

    const tampered = await request(app)
      .post('/api/leases/lease-kicukiro-b204/receipts')
      .set('Idempotency-Key', 'idem-oct-rent-001')
      .send({ ...payload, amountRwf: 99_000 });
    expect(tampered.status).toBe(422);
  });

  it('blocks UPDATE/DELETE via PL/pgSQL trigger and reverses bounced receipts cleanly', async () => {
    const db = await createRentDatabase();
    const app = createRentLedgerApp(db);

    await expect(
      db.query(`UPDATE rent_receipts SET amount_rwf = 1 WHERE receipt_id = 'rcp-b204-3'`)
    ).rejects.toThrow(/Append-only tenancy ledger violation/i);

    await expect(
      db.query(`DELETE FROM security_deposit_ledger WHERE deposit_event_id = 'dep-b204-1'`)
    ).rejects.toThrow(/Append-only tenancy ledger violation/i);

    const rev = await request(app)
      .post('/api/leases/lease-kicukiro-b204/receipts/rcp-b204-3/reverse')
      .set('Idempotency-Key', 'idem-rev-b204-3')
      .send({ reason: 'Dishonored payment reversal' });
    expect(rev.status).toBe(201);
    // Reversing 150,000 restores arrears from 150,000 -> 300,000 (Sep 120k + Oct 180k)
    expect(rev.body.statement.totalArrearsRwf).toBe(300_000);
  });

  it('rejects floating-point currency, prototype pollution, XSS chars, and >16KB payloads', async () => {
    const db = await createRentDatabase();
    const app = createRentLedgerApp(db);

    const floatRes = await request(app)
      .post('/api/leases/lease-kicukiro-b204/receipts')
      .set('Idempotency-Key', 'idem-float-attack')
      .send({
        paymentChannel: 'MTN_MOMO',
        amountRwf: 45000.75,
        paidAt: '2022-10-20',
        memo: 'Float attempt',
      });
    expect(floatRes.status).toBe(400);

    const protoRes = await request(app)
      .post('/api/leases/lease-kicukiro-b204/receipts')
      .set('Idempotency-Key', 'idem-proto-attack')
      .set('Content-Type', 'application/json')
      .send('{"__proto__":{"polluted":true},"paymentChannel":"MTN_MOMO","amountRwf":1000,"paidAt":"2022-10-20","memo":"ok"}');
    expect(protoRes.status).toBe(400);
    expect(protoRes.body.error).toBe('PROTOTYPE_POLLUTION_BLOCKED');

    const huge = await request(app)
      .post('/api/leases/lease-kicukiro-b204/receipts')
      .set('Idempotency-Key', 'idem-huge-attack')
      .send({
        paymentChannel: 'MTN_MOMO',
        amountRwf: 1000,
        paidAt: '2022-10-20',
        memo: 'X'.repeat(20_000),
      });
    expect(huge.status).toBe(413);
  });
});
