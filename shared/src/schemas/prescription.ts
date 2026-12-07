import { z } from 'zod';
import { MEDICINE_FORMS, PRESCRIPTION_STATUSES } from '../enums';
import { idSchema, optionalTrimmedString, paginationSchema } from './common';

export const prescriptionItemSchema = z
  .object({
    medicineId: idSchema.optional(),
    customMedicineName: optionalTrimmedString(160),
    form: z.enum(MEDICINE_FORMS).optional(),
    strength: optionalTrimmedString(60),
    dose: z.string().trim().min(1, 'A dose is required').max(80),
    route: optionalTrimmedString(40),
    frequency: z.string().trim().min(1, 'A frequency is required').max(80),
    durationDays: z.coerce.number().int().min(1).max(365).optional(),
    quantity: z.coerce.number().int().min(1).max(10000),
    instructions: optionalTrimmedString(400),
  })
  .refine((item) => Boolean(item.medicineId) !== Boolean(item.customMedicineName), {
    message: 'Provide exactly one of medicineId or customMedicineName',
    path: ['medicineId'],
  });

export type PrescriptionItemInput = z.infer<typeof prescriptionItemSchema>;

export const prescriptionCreateSchema = z.object({
  visitId: idSchema,
  notes: optionalTrimmedString(1000),
  /** Must be true to proceed when an item clashes with a recorded allergy. */
  acknowledgeAllergies: z.boolean().default(false),
  items: z.array(prescriptionItemSchema).min(1, 'At least one item is required').max(30),
});

export type PrescriptionCreateInput = z.infer<typeof prescriptionCreateSchema>;

export const prescriptionAmendSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  notes: optionalTrimmedString(1000),
  acknowledgeAllergies: z.boolean().default(false),
  items: z.array(prescriptionItemSchema).min(1).max(30),
});

export type PrescriptionAmendInput = z.infer<typeof prescriptionAmendSchema>;

export const prescriptionCancelSchema = z.object({
  reason: z.string().trim().min(3, 'A cancellation reason is required').max(500),
});

export type PrescriptionCancelInput = z.infer<typeof prescriptionCancelSchema>;

export const prescriptionListQuerySchema = paginationSchema.extend({
  status: z.enum(PRESCRIPTION_STATUSES).optional(),
  patientId: idSchema.optional(),
  doctorId: idSchema.optional(),
});

export type PrescriptionListQuery = z.infer<typeof prescriptionListQuerySchema>;

export const dispenseItemSchema = z.object({
  prescriptionItemId: idSchema,
  quantity: z.coerce.number().int().min(1),
  /** Optional explicit batch; when omitted the earliest-expiring batch is used (FEFO). */
  batchId: idSchema.optional(),
});

export type DispenseItemInput = z.infer<typeof dispenseItemSchema>;

export const dispenseSchema = z.object({
  items: z.array(dispenseItemSchema).min(1).max(30),
  notes: optionalTrimmedString(500),
});

export type DispenseInput = z.infer<typeof dispenseSchema>;
