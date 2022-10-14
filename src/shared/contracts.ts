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
