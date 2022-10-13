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

