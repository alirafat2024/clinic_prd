import { z } from 'zod';
import { BILL_ITEM_TYPES, BILL_STATUSES, CURRENCIES, PAYMENT_METHODS } from '../enums';
import { idSchema, isoDateString, optionalTrimmedString, paginationSchema } from './common';

const booleanQuery = z.enum(['true', 'false']).transform((value) => value === 'true');

export const billItemInputSchema = z.object({
  serviceId: idSchema.optional(),
  itemType: z.enum(BILL_ITEM_TYPES).default('OTHER'),
  description: z.string().trim().min(1).max(200),
  quantity: z.coerce.number().min(0.01).max(100000).default(1),
  unitPrice: z.coerce.number().min(0).max(10_000_000),
  discount: z.coerce.number().min(0).max(10_000_000).default(0),
  referenceId: idSchema.optional(),
  diagnosticServiceRequestId: idSchema.optional(),
});

export type BillItemInput = z.infer<typeof billItemInputSchema>;

export const billCreateSchema = z.object({
  patientId: idSchema,
  visitId: idSchema.optional(),
  currency: z.enum(CURRENCIES).default('AFN'),
  discountAmount: z.coerce.number().min(0).default(0),
  isEmergency: z.boolean().default(false),
  notes: optionalTrimmedString(1000),
  items: z.array(billItemInputSchema).min(1, 'At least one item is required').max(50),
});

export type BillCreateInput = z.infer<typeof billCreateSchema>;

export const billCancelSchema = z.object({
  reason: z.string().trim().min(3, 'A cancellation reason is required').max(500),
});

export type BillCancelInput = z.infer<typeof billCancelSchema>;

export const billListQuerySchema = paginationSchema.extend({
  status: z.enum(BILL_STATUSES).optional(),
  patientId: idSchema.optional(),
  currency: z.enum(CURRENCIES).optional(),
  date: isoDateString.optional(),
  unpaidOnly: booleanQuery.optional(),
});

export type BillListQuery = z.infer<typeof billListQuerySchema>;

export const paymentCreateSchema = z.object({
  /** Amount tendered in `currency` (defaults to the bill currency). */
  amount: z.coerce.number().positive('A positive amount is required').max(100_000_000),
  currency: z.enum(CURRENCIES).optional(),
  method: z.enum(PAYMENT_METHODS).default('CASH'),
  /** Value of 1 unit of `currency` expressed in the bill currency. */
  exchangeRate: z.coerce.number().positive().optional(),
  cashDrawerId: idSchema.optional(),
  reference: optionalTrimmedString(120),
  notes: optionalTrimmedString(500),
});

export type PaymentCreateInput = z.infer<typeof paymentCreateSchema>;

export const paymentListQuerySchema = paginationSchema.extend({
  patientId: idSchema.optional(),
  billId: idSchema.optional(),
  currency: z.enum(CURRENCIES).optional(),
  from: isoDateString.optional(),
  to: isoDateString.optional(),
});

export type PaymentListQuery = z.infer<typeof paymentListQuerySchema>;

export const cashDrawerCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  currency: z.enum(CURRENCIES).default('AFN'),
  openingBalance: z.coerce.number().min(0).default(0),
});

export type CashDrawerCreateInput = z.infer<typeof cashDrawerCreateSchema>;

export const cashDrawerSessionOpenSchema = z.object({
  cashDrawerId: idSchema,
  openingBalance: z.coerce.number().min(0),
  notes: optionalTrimmedString(500),
});

export type CashDrawerSessionOpenInput = z.infer<typeof cashDrawerSessionOpenSchema>;

export const cashDrawerSessionCloseSchema = z.object({
  closingBalance: z.coerce.number().min(0),
  notes: optionalTrimmedString(500),
});

export type CashDrawerSessionCloseInput = z.infer<typeof cashDrawerSessionCloseSchema>;

export const ledgerQuerySchema = z.object({
  from: isoDateString.optional(),
  to: isoDateString.optional(),
});

export type LedgerQuery = z.infer<typeof ledgerQuerySchema>;
