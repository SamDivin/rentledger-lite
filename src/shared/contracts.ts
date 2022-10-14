import { z } from 'zod';

export const LOCALES = ['en', 'rw', 'fr'] as const;
export type Locale = (typeof LOCALES)[number];

export const PAYMENT_CHANNELS = [
  'MTN_MOMO',
  'AIRTEL_MONEY',
  'BANK_TRANSFER',
  'CASH_SIGNED',
] as const;
export type PaymentChannel = (typeof PAYMENT_CHANNELS)[number];

export const VIEWER_ROLES = ['TENANT', 'LANDLORD'] as const;
export type ViewerRole = (typeof VIEWER_ROLES)[number];

const SAFE_TEXT = /^[^\u0000-\u001F\u007F<>]+$/;

export function hasDangerousKeys(input: unknown, depth = 0): boolean {
  if (depth > 10) return true;
  if (input === null || typeof input !== 'object') return false;
  if (Array.isArray(input)) return input.some((x) => hasDangerousKeys(x, depth + 1));
  for (const key of Object.getOwnPropertyNames(input)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return true;
    if (hasDangerousKeys((input as Record<string, unknown>)[key], depth + 1)) return true;
  }
  return false;
}

export const CreateReceiptSchema = z
  .object({
    paymentChannel: z.enum(PAYMENT_CHANNELS),
    amountRwf: z.number().int().positive().max(500_000_000),
    paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    memo: z.string().trim().min(2).max(120).regex(SAFE_TEXT),
  })
  .strict();

export const ReverseReceiptSchema = z
  .object({
    reason: z.string().trim().min(3).max(120).regex(SAFE_TEXT),
  })
  .strict();

export const CreateObligationSchema = z
  .object({
    periodMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    amountDueRwf: z.number().int().positive().max(500_000_000),
    description: z.string().trim().min(3).max(120).regex(SAFE_TEXT),
  })
  .strict();

export interface LeaseSummary {
  leaseId: string;
  propertyName: string;
  district: string;
  sector: string;
  unitCode: string;
  tenantName: string;
  tenantPhone: string;
  landlordName: string;
  monthlyRentRwf: number;
  depositRequiredRwf: number;
}

export interface ReceiptRecord {
  receiptId: string;
  seqNo: number;
  receiptRef: string;
  entryKind: 'PAYMENT' | 'REVERSAL';
  paymentChannel: PaymentChannel;
  amountRwf: number;
  paidAt: string;
  memo: string;
  reversesReceiptId: string | null;
}

export interface JavaStatementPayload {
  engine: string;
  leaseId: string;
  totalBilledRwf: number;
  totalEffectivePaidRwf: number;
  totalArrearsRwf: number;
  unappliedCreditRwf: number;
  netBalanceRwf: number;
  depositHeldRwf: number;
  depositShortfallRwf: number;
  statementDigestHex: string;
  obligations: Array<{
    obligationId: string;
    periodMonth: string;
    dueDate: string;
    description: string;
    amountDueRwf: number;
    paidRwf: number;
    arrearsRwf: number;
    status: 'PAID' | 'PARTIAL' | 'UNPAID';
    allocations: Array<{
      receiptId: string;
      receiptRef: string;
      allocatedRwf: number;
    }>;
  }>;
  chronologicalLines: Array<{
    lineType: 'OBLIGATION' | 'PAYMENT' | 'REVERSAL';
    dateIso: string;
    reference: string;
    description: string;
    debitObligationRwf: number;
    creditPaymentRwf: number;
    runningBalanceRwf: number;
  }>;
}

export interface FullLeaseStatement {
  viewerRole: ViewerRole;
  lease: LeaseSummary;
  receipts: ReceiptRecord[];
  statement: JavaStatementPayload;
}

export function formatRwf(amount: number): string {
  return `${amount.toLocaleString('en-US')} RWF`;
}

export const RENT_I18N: Record<
  Locale,
  {
    title: string;
    subtitle: string;
    viewerLabel: string;
    tenantView: string;
    landlordView: string;
    digestVerified: string;
    billedKpi: string;
    paidKpi: string;
    arrearsKpi: string;
    depositKpi: string;
    waterfallTitle: string;
    recordPaymentTitle: string;
    receiptLedgerTitle: string;
    chronologicalTitle: string;
    printBtn: string;
    pdfBtn: string;
    postReceiptBtn: string;
    reverseBtn: string;
  }
> = {
  en: {
    title: 'RentLedger Lite',
    subtitle: 'OpenJDK 11 FIFO Rent Arrears Waterfall & Append-Only Tenancy Statement Engine',
    viewerLabel: 'Statement Perspective',
    tenantView: 'Tenant View',
    landlordView: 'Landlord View',
    digestVerified: 'Identical Landlord/Tenant SHA-256 Statement',
    billedKpi: 'Total Rent Billed',
    paidKpi: 'Effective Receipts',
    arrearsKpi: 'Outstanding Arrears',
    depositKpi: 'Security Deposit Escrow',
    waterfallTitle: 'Oldest-First FIFO Monthly Arrears Waterfall',
    recordPaymentTitle: 'Issue Dated Rent Receipt (Idempotent)',
    receiptLedgerTitle: 'Immutable Receipt & Reversal Register',
    chronologicalTitle: 'Certified Chronological Running Statement',
    printBtn: 'Print Statement',
    pdfBtn: 'Download Java PDF-1.4',
    postReceiptBtn: 'Issue Signed Receipt',
    reverseBtn: 'Reverse Dishonored',
  },
  rw: {
    title: 'RentLedger Lite',
    subtitle: 'Igitabo cy’Ubukode, Ibirarane (FIFO) n’Inyemezabwishyu Zidahinduka',
    viewerLabel: 'Urwego Reba',
    tenantView: 'Umukodesha',
    landlordView: 'Nyir’inzu',
    digestVerified: 'Inyandiko Ihuye 100% (SHA-256)',
    billedKpi: 'Ubukode bwose bwasabwe',
    paidKpi: 'Ubwishyu bwemejwe',
    arrearsKpi: 'Ibirarane bisigaye',
    depositKpi: 'Ingwate y’Ubukode',
    waterfallTitle: 'Uko Ubwishyu Bwishyura Ibirarane Bya Kera Mbere (FIFO)',
    recordPaymentTitle: 'Andika Inyemezabwishyu Nshya',
    receiptLedgerTitle: 'urutonde rw’Inyemezabwishyu Zidahinduka',
    chronologicalTitle: 'Incamake y’Igitabo cy’Ubukode ku Matariki',
    printBtn: 'Sohora ku Rupapuro',
    pdfBtn: 'Kuramo PDF-1.4 (Java)',
    postReceiptBtn: 'Emeza Inyemezabwishyu',
    reverseBtn: 'Subiza Inyuma',
  },
  fr: {
    title: 'RentLedger Lite',
    subtitle: 'Moteur Java 11 d’Imputation FIFO des Arriérés Locatifs & Quittances Immuables',
    viewerLabel: 'Perspective Relevé',
    tenantView: 'Vue Locataire',
    landlordView: 'Vue Bailleur',
    digestVerified: 'Relevé Locataire/Bailleur Identique (SHA-256)',
    billedKpi: 'Loyers Facturés',
    paidKpi: 'Paiements Effectifs',
    arrearsKpi: 'Arriérés Restants',
    depositKpi: 'Dépôt de Garantie',
    waterfallTitle: 'Imputation FIFO sur les Échéances les Plus Anciennes',
    recordPaymentTitle: 'Émettre une Quittance Datée (Idempotente)',
    receiptLedgerTitle: 'Registre Immuable des Quittances & Contre-Passations',
    chronologicalTitle: 'Relevé Chronologique Certifié',
    printBtn: 'Imprimer le Relevé',
    pdfBtn: 'Télécharger PDF-1.4',
    postReceiptBtn: 'Émettre la Quittance',
    reverseBtn: 'Contre-passer',
  },
};
