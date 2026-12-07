import { z } from 'zod';
import { LAB_PRIORITIES, LAB_REQUEST_STATUSES } from '../enums';
import { idSchema, isoDateString, optionalTrimmedString, paginationSchema } from './common';

const booleanQuery = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

export const labTestCreateSchema = z.object({
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(160),
  category: optionalTrimmedString(80),
  price: z.coerce.number().min(0).max(10_000_000),
  unit: optionalTrimmedString(30),
  referenceRange: optionalTrimmedString(80),
  specimenType: optionalTrimmedString(60),
  turnaroundHours: z.coerce.number().int().min(1).max(720).optional(),
  isActive: z.boolean().default(true),
});

export type LabTestCreateInput = z.infer<typeof labTestCreateSchema>;

export const labTestUpdateSchema = labTestCreateSchema.partial();

export type LabTestUpdateInput = z.infer<typeof labTestUpdateSchema>;

export const labTestListQuerySchema = paginationSchema.extend({
  isActive: booleanQuery.optional(),
  category: optionalTrimmedString(80),
});

export type LabTestListQuery = z.infer<typeof labTestListQuerySchema>;

export const labRequestCreateSchema = z.object({
  patientId: idSchema,
  visitId: idSchema.optional(),
  doctorId: idSchema.optional(),
  priority: z.enum(LAB_PRIORITIES).default('ROUTINE'),
  notes: optionalTrimmedString(500),
  items: z.array(z.object({ labTestId: idSchema })).min(1, 'Select at least one test').max(30),
});

export type LabRequestCreateInput = z.infer<typeof labRequestCreateSchema>;

export const labRequestListQuerySchema = paginationSchema.extend({
  status: z.enum(LAB_REQUEST_STATUSES).optional(),
  priority: z.enum(LAB_PRIORITIES).optional(),
  patientId: idSchema.optional(),
  date: isoDateString.optional(),
});

export type LabRequestListQuery = z.infer<typeof labRequestListQuerySchema>;

export const labCollectSchema = z.object({
  itemIds: z.array(idSchema).min(1, 'Select at least one item').max(50),
  sampleNumber: optionalTrimmedString(40),
});

export type LabCollectInput = z.infer<typeof labCollectSchema>;

export const labResultSchema = z.object({
  resultValue: z.string().trim().min(1, 'A result value is required').max(200),
  resultUnit: optionalTrimmedString(30),
  resultNotes: optionalTrimmedString(500),
  isAbnormal: z.boolean().default(false),
});

export type LabResultInput = z.infer<typeof labResultSchema>;

export const labRejectSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export type LabRejectInput = z.infer<typeof labRejectSchema>;

export const labCancelSchema = z.object({
  reason: z.string().trim().min(3, 'A cancellation reason is required').max(500),
});

export type LabCancelInput = z.infer<typeof labCancelSchema>;
