import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { JavaStatementPayload, LeaseSummary, ReceiptRecord } from '../shared/contracts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const JAVA_BIN_DIR = path.join(REPO_ROOT, 'java_bin');

export interface RawObligationRow {
  obligationId: string;
  periodMonth: string;
  dueDate: string;
  amountDueRwf: number;
  description: string;
}

export interface RawDepositRow {
  depositEventId: string;
  eventKind: string;
  amountRwf: number;
  recordedAt: string;
  note: string;
}

function ensureCompiled(): void {
  const classFile = path.join(JAVA_BIN_DIR, 'RentStatementEngine.class');
  if (!fs.existsSync(classFile)) {
    execFileSync('make', ['-C', path.join(REPO_ROOT, 'java_src'), 'all'], { stdio: 'pipe' });
  }
}

function cleanTab(text: string): string {
  return text.replace(/[\t\r\n]/g, ' ').trim();
}

function serializeInput(
  lease: LeaseSummary,
  obligations: RawObligationRow[],
  receipts: ReceiptRecord[],
  deposits: RawDepositRow[]
): string {
  const lines: string[] = [];
  lines.push(
    [
      'LEASE',
      cleanTab(lease.leaseId),
      cleanTab(lease.propertyName),
      cleanTab(lease.unitCode),
      cleanTab(lease.tenantName),
      cleanTab(lease.landlordName),
      String(lease.monthlyRentRwf),
      String(lease.depositRequiredRwf),
    ].join('\t')
  );

  for (const ob of obligations) {
    lines.push(
      [
        'OBLIGATION',
        cleanTab(ob.obligationId),
        cleanTab(ob.periodMonth),
        cleanTab(ob.dueDate),
        String(ob.amountDueRwf),
        cleanTab(ob.description),
      ].join('\t')
    );
  }

  for (const r of receipts) {
    lines.push(
      [
        'RECEIPT',
        cleanTab(r.receiptId),
        String(r.seqNo),
        cleanTab(r.receiptRef),
        cleanTab(r.entryKind),
        cleanTab(r.paymentChannel),
        String(r.amountRwf),
        cleanTab(r.paidAt),
        cleanTab(r.reversesReceiptId ?? ''),
        cleanTab(r.memo),
      ].join('\t')
    );
  }

  for (const d of deposits) {
    lines.push(
      [
        'DEPOSIT',
        cleanTab(d.depositEventId),
        cleanTab(d.eventKind),
        String(d.amountRwf),
        cleanTab(d.recordedAt),
        cleanTab(d.note),
      ].join('\t')
    );
  }

  return `${lines.join('\n')}\n`;
}

export function runJavaStatementJson(
  lease: LeaseSummary,
  obligations: RawObligationRow[],
  receipts: ReceiptRecord[],
  deposits: RawDepositRow[]
): JavaStatementPayload {
  ensureCompiled();
  const stdinPayload = serializeInput(lease, obligations, receipts, deposits);
  const out = execFileSync('java', ['-cp', JAVA_BIN_DIR, 'RentStatementEngine'], {
    input: stdinPayload,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  });
  return JSON.parse(out) as JavaStatementPayload;
}

export function runJavaStatementPdf(
  lease: LeaseSummary,
  obligations: RawObligationRow[],
  receipts: ReceiptRecord[],
  deposits: RawDepositRow[]
): Buffer {
  ensureCompiled();
  const stdinPayload = serializeInput(lease, obligations, receipts, deposits);
  return execFileSync('java', ['-cp', JAVA_BIN_DIR, 'RentStatementEngine', '--pdf'], {
    input: stdinPayload,
    maxBuffer: 8 * 1024 * 1024,
  });
}
