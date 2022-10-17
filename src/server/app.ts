import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PGlite } from '@electric-sql/pglite';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import {
  runJavaStatementJson,
  runJavaStatementPdf,
  type RawDepositRow,
  type RawObligationRow,
} from '../engine/javaBridge.js';
import {
  CreateObligationSchema,
  CreateReceiptSchema,
  ReverseReceiptSchema,
  VIEWER_ROLES,
  hasDangerousKeys,
  type FullLeaseStatement,
  type LeaseSummary,
  type ReceiptRecord,
  type ViewerRole,
} from '../shared/contracts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../../public');

function sha256(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

async function loadLeaseArtifacts(
  db: PGlite,
  leaseId: string
): Promise<{
  lease: LeaseSummary;
  obligations: RawObligationRow[];
  receipts: ReceiptRecord[];
  deposits: RawDepositRow[];
} | null> {
  const leaseRes = await db.query<{
    lease_id: string;
    property_name: string;
    district: string;
    sector: string;
    unit_code: string;
    tenant_name: string;
    tenant_phone: string;
    landlord_name: string;
    monthly_rent_rwf: string | number;
    deposit_required_rwf: string | number;
  }>(
    `SELECT l.lease_id, p.property_name, p.district, p.sector, l.unit_code,
            l.tenant_name, l.tenant_phone, p.landlord_name,
            l.monthly_rent_rwf, l.deposit_required_rwf
       FROM leases l
       JOIN properties p ON p.property_id = l.property_id
      WHERE l.lease_id = $1`,
    [leaseId]
  );

  const row = leaseRes.rows[0];
  if (!row) return null;

  const lease: LeaseSummary = {
    leaseId: row.lease_id,
    propertyName: row.property_name,
    district: row.district,
    sector: row.sector,
    unitCode: row.unit_code,
    tenantName: row.tenant_name,
    tenantPhone: row.tenant_phone,
    landlordName: row.landlord_name,
    monthlyRentRwf: Number(row.monthly_rent_rwf),
    depositRequiredRwf: Number(row.deposit_required_rwf),
  };

  const obRes = await db.query<{
    obligation_id: string;
    period_month: string;
    due_date: string;
    amount_due_rwf: string | number;
    description: string;
  }>(
    `SELECT obligation_id, period_month, due_date, amount_due_rwf, description
       FROM rent_obligations
      WHERE lease_id = $1
      ORDER BY due_date ASC, period_month ASC`,
    [leaseId]
  );

  const recRes = await db.query<{
    receipt_id: string;
    seq_no: string | number;
    receipt_ref: string;
    entry_kind: 'PAYMENT' | 'REVERSAL';
    payment_channel: ReceiptRecord['paymentChannel'];
    amount_rwf: string | number;
    paid_at: string;
    memo: string;
    reverses_receipt_id: string | null;
  }>(
    `SELECT receipt_id, seq_no, receipt_ref, entry_kind, payment_channel, amount_rwf, paid_at, memo, reverses_receipt_id
       FROM rent_receipts
      WHERE lease_id = $1
      ORDER BY seq_no ASC`,
    [leaseId]
  );

  const depRes = await db.query<{
    deposit_event_id: string;
    event_kind: string;
    amount_rwf: string | number;
    recorded_at: string;
    note: string;
  }>(
    `SELECT deposit_event_id, event_kind, amount_rwf, recorded_at, note
       FROM security_deposit_ledger
      WHERE lease_id = $1
      ORDER BY seq_no ASC`,
    [leaseId]
  );

  return {
    lease,
    obligations: obRes.rows.map((o) => ({
      obligationId: o.obligation_id,
      periodMonth: o.period_month,
      dueDate: o.due_date,
      amountDueRwf: Number(o.amount_due_rwf),
      description: o.description,
    })),
    receipts: recRes.rows.map((r) => ({
      receiptId: r.receipt_id,
      seqNo: Number(r.seq_no),
      receiptRef: r.receipt_ref,
      entryKind: r.entry_kind,
      paymentChannel: r.payment_channel,
      amountRwf: Number(r.amount_rwf),
      paidAt: r.paid_at,
      memo: r.memo,
      reversesReceiptId: r.reverses_receipt_id,
    })),
    deposits: depRes.rows.map((d) => ({
      depositEventId: d.deposit_event_id,
      eventKind: d.event_kind,
      amountRwf: Number(d.amount_rwf),
      recordedAt: d.recorded_at,
      note: d.note,
    })),
  };
}

export function createRentLedgerApp(db: PGlite): Express {
  const app = express();
  app.disable('x-powered-by');

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use(
    express.text({
      type: 'application/json',
      limit: '16kb',
    })
  );

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (typeof req.body === 'string' && req.body.length > 0) {
      try {
        const parsed = JSON.parse(req.body) as unknown;
        if (hasDangerousKeys(parsed)) {
          res.status(400).json({
            error: 'PROTOTYPE_POLLUTION_BLOCKED',
            message: 'Dangerous prototype keys are prohibited.',
            correlationId: crypto.randomUUID(),
          });
          return;
        }
        req.body = parsed;
      } catch {
        res.status(400).json({
          error: 'MALFORMED_JSON',
          message: 'Request body must be valid JSON.',
          correlationId: crypto.randomUUID(),
        });
        return;
      }
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'rentledger-lite',
      engine: 'OpenJDK-11-FIFO-Waterfall + PostgreSQL-PLpgSQL',
    });
  });

  app.get('/api/leases', async (_req: Request, res: Response) => {
    const result = await db.query<{
      lease_id: string;
      property_name: string;
      district: string;
      sector: string;
      unit_code: string;
      tenant_name: string;
      tenant_phone: string;
      landlord_name: string;
      monthly_rent_rwf: string | number;
      deposit_required_rwf: string | number;
    }>(
      `SELECT l.lease_id, p.property_name, p.district, p.sector, l.unit_code,
              l.tenant_name, l.tenant_phone, p.landlord_name,
              l.monthly_rent_rwf, l.deposit_required_rwf
         FROM leases l
         JOIN properties p ON p.property_id = l.property_id
        ORDER BY l.lease_id ASC`
    );

    const leases: LeaseSummary[] = result.rows.map((r) => ({
      leaseId: r.lease_id,
      propertyName: r.property_name,
      district: r.district,
      sector: r.sector,
      unitCode: r.unit_code,
      tenantName: r.tenant_name,
      tenantPhone: r.tenant_phone,
      landlordName: r.landlord_name,
      monthlyRentRwf: Number(r.monthly_rent_rwf),
      depositRequiredRwf: Number(r.deposit_required_rwf),
    }));

    res.json({ leases });
  });

  app.get('/api/leases/:leaseId/statement', async (req: Request, res: Response) => {
    const leaseId = String(req.params.leaseId ?? '');
    const rawViewer = String(req.query.viewer ?? 'TENANT').toUpperCase();
    const viewerRole: ViewerRole = (VIEWER_ROLES as readonly string[]).includes(rawViewer)
      ? (rawViewer as ViewerRole)
      : 'TENANT';

    const artifacts = await loadLeaseArtifacts(db, leaseId);
    if (!artifacts) {
      res.status(404).json({ error: 'LEASE_NOT_FOUND', message: 'Lease not found.' });
      return;
    }

    const statement = runJavaStatementJson(
      artifacts.lease,
      artifacts.obligations,
      artifacts.receipts,
      artifacts.deposits
    );

    const payload: FullLeaseStatement = {
      viewerRole,
      lease: artifacts.lease,
      receipts: artifacts.receipts,
      statement,
    };
    res.json(payload);
  });

  app.get('/api/leases/:leaseId/statement.pdf', async (req: Request, res: Response) => {
    const leaseId = String(req.params.leaseId ?? '');
    const artifacts = await loadLeaseArtifacts(db, leaseId);
    if (!artifacts) {
      res.status(404).json({ error: 'LEASE_NOT_FOUND', message: 'Lease not found.' });
      return;
    }
    const pdfBytes = runJavaStatementPdf(
      artifacts.lease,
      artifacts.obligations,
      artifacts.receipts,
      artifacts.deposits
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="statement-${artifacts.lease.unitCode}.pdf"`
    );
    res.send(pdfBytes);
  });

  async function withIdempotency(
    req: Request,
    res: Response,
    handler: () => Promise<{ status: number; body: Record<string, unknown> }>
  ): Promise<void> {
    const idemKey = req.header('Idempotency-Key')?.trim();
    if (!idemKey || idemKey.length < 6 || idemKey.length > 128) {
      res.status(400).json({
        error: 'MISSING_IDEMPOTENCY_KEY',
        message: 'Mutating ledger requests require a valid Idempotency-Key header.',
        correlationId: crypto.randomUUID(),
      });
      return;
    }

    const scopedKey = `${req.method}:${req.path}:${idemKey}`;
    const reqHash = sha256(JSON.stringify(req.body ?? {}));

    const existing = await db.query<{
      request_hash: string;
      status_code: number;
      response_json: string;
    }>(`SELECT request_hash, status_code, response_json FROM idempotency_ledger WHERE idempotency_key = $1`, [
      scopedKey,
    ]);

    if (existing.rows[0]) {
      if (existing.rows[0].request_hash !== reqHash) {
        res.status(422).json({
          error: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
          message: 'Idempotency-Key was already used with a different request payload.',
          correlationId: crypto.randomUUID(),
        });
        return;
      }
      const cached = JSON.parse(existing.rows[0].response_json) as Record<string, unknown>;
      res.status(200).json({ ...cached, replayed: true });
      return;
    }

    const outcome = await handler();
    if (outcome.status >= 200 && outcome.status < 300) {
      await db.query(
        `INSERT INTO idempotency_ledger (idempotency_key, request_hash, status_code, response_json)
         VALUES ($1, $2, $3, $4)`,
        [scopedKey, reqHash, outcome.status, JSON.stringify(outcome.body)]
      );
    }
    res.status(outcome.status).json(outcome.body);
  }

  app.post('/api/leases/:leaseId/receipts', async (req: Request, res: Response) => {
    const leaseId = String(req.params.leaseId ?? '');
    const parsed = CreateReceiptSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_FAILED',
        message: 'Invalid rent receipt payload (integer RWF required).',
        issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
        correlationId: crypto.randomUUID(),
      });
      return;
    }

    await withIdempotency(req, res, async () => {
      const artifacts = await loadLeaseArtifacts(db, leaseId);
      if (!artifacts) {
        return { status: 404, body: { error: 'LEASE_NOT_FOUND', message: 'Lease not found.' } };
      }

      const receiptId = `rcp-${crypto.randomUUID().slice(0, 8)}`;
      const receiptRef = `RCT-2022-${Math.floor(100000 + Math.random() * 899999)}`;

      await db.query(
        `INSERT INTO rent_receipts
           (receipt_id, lease_id, receipt_ref, entry_kind, payment_channel, amount_rwf, paid_at, memo, reverses_receipt_id)
         VALUES ($1, $2, $3, 'PAYMENT', $4, $5, $6, $7, NULL)`,
        [
          receiptId,
          leaseId,
          receiptRef,
          parsed.data.paymentChannel,
          parsed.data.amountRwf,
          parsed.data.paidAt,
          parsed.data.memo,
        ]
      );

      const updated = (await loadLeaseArtifacts(db, leaseId))!;
      const statement = runJavaStatementJson(
        updated.lease,
        updated.obligations,
        updated.receipts,
        updated.deposits
      );

      return {
        status: 201,
        body: {
          receiptId,
          receiptRef,
          lease: updated.lease,
          receipts: updated.receipts,
          statement,
        },
      };
    });
  });

  app.post(
    '/api/leases/:leaseId/receipts/:receiptId/reverse',
    async (req: Request, res: Response) => {
      const leaseId = String(req.params.leaseId ?? '');
      const targetReceiptId = String(req.params.receiptId ?? '');
      const parsed = ReverseReceiptSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'VALIDATION_FAILED',
          message: 'Provide a valid reversal reason.',
          correlationId: crypto.randomUUID(),
        });
        return;
      }

      await withIdempotency(req, res, async () => {
        const origRes = await db.query<{
          receipt_id: string;
          entry_kind: string;
          payment_channel: string;
          amount_rwf: string | number;
        }>(
          `SELECT receipt_id, entry_kind, payment_channel, amount_rwf
             FROM rent_receipts
            WHERE lease_id = $1 AND receipt_id = $2`,
          [leaseId, targetReceiptId]
        );

        const orig = origRes.rows[0];
        if (!orig || orig.entry_kind !== 'PAYMENT') {
          return {
            status: 400,
            body: {
              error: 'INVALID_REVERSAL_TARGET',
              message: 'Only original PAYMENT receipts can be reversed.',
            },
          };
        }

        const dupCheck = await db.query(
          `SELECT 1 FROM rent_receipts WHERE reverses_receipt_id = $1`,
          [targetReceiptId]
        );
        if (dupCheck.rows.length > 0) {
          return {
            status: 409,
            body: {
              error: 'ALREADY_REVERSED',
              message: 'This receipt has already been reversed.',
            },
          };
        }

        const revId = `rev-${crypto.randomUUID().slice(0, 8)}`;
        const revRef = `REV-2022-${Math.floor(100000 + Math.random() * 899999)}`;
        const today = '2022-10-24';

        await db.query(
          `INSERT INTO rent_receipts
             (receipt_id, lease_id, receipt_ref, entry_kind, payment_channel, amount_rwf, paid_at, memo, reverses_receipt_id)
           VALUES ($1, $2, $3, 'REVERSAL', $4, $5, $6, $7, $8)`,
          [
            revId,
            leaseId,
            revRef,
            orig.payment_channel,
            Number(orig.amount_rwf),
            today,
            parsed.data.reason,
            targetReceiptId,
          ]
        );

        const updated = (await loadLeaseArtifacts(db, leaseId))!;
        const statement = runJavaStatementJson(
          updated.lease,
          updated.obligations,
          updated.receipts,
          updated.deposits
        );

        return {
          status: 201,
          body: {
            reversalReceiptId: revId,
            lease: updated.lease,
            receipts: updated.receipts,
            statement,
          },
        };
      });
    }
  );

  app.post('/api/leases/:leaseId/obligations', async (req: Request, res: Response) => {
    const leaseId = String(req.params.leaseId ?? '');
    const parsed = CreateObligationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_FAILED',
        message: 'Invalid monthly rent obligation payload.',
        correlationId: crypto.randomUUID(),
      });
      return;
    }

    await withIdempotency(req, res, async () => {
      const obligationId = `ob-${leaseId}-${parsed.data.periodMonth}`;
      try {
        await db.query(
          `INSERT INTO rent_obligations (obligation_id, lease_id, period_month, due_date, amount_due_rwf, description)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            obligationId,
            leaseId,
            parsed.data.periodMonth,
            parsed.data.dueDate,
            parsed.data.amountDueRwf,
            parsed.data.description,
          ]
        );
      } catch {
        return {
          status: 409,
          body: {
            error: 'DUPLICATE_OBLIGATION_PERIOD',
            message: 'Rent obligation for this period month already exists.',
          },
        };
      }

      const updated = (await loadLeaseArtifacts(db, leaseId))!;
      const statement = runJavaStatementJson(
        updated.lease,
        updated.obligations,
        updated.receipts,
        updated.deposits
      );

      return {
        status: 201,
        body: { obligationId, lease: updated.lease, receipts: updated.receipts, statement },
      };
    });
  });

  app.use(express.static(PUBLIC_DIR));

  app.use((err: { type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err?.type === 'entity.too.large') {
      res.status(413).json({
        error: 'PAYLOAD_TOO_LARGE',
        message: 'Payload exceeds 16KB security ceiling.',
        correlationId: crypto.randomUUID(),
      });
      return;
    }
    res.status(500).json({
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
      correlationId: crypto.randomUUID(),
    });
  });

  return app;
}
