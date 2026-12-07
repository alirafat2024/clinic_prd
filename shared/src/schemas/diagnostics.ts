import { z } from 'zod';
import { DIAGNOSTIC_SERVICE_STATUSES } from '../enums';
import { idSchema, isoDateString, optionalTrimmedString, paginationSchema } from './common';

export const diagnosticServiceCatalogSchema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(80),
  price: z.coerce.number().min(0).max(10_000_000),
  currency: z.enum(['AFN', 'USD']).default('AFN'),
  departmentId: idSchema.optional(),
  isActive: z.boolean().default(true),
});

export type DiagnosticServiceCatalogInput = z.infer<typeof diagnosticServiceCatalogSchema>;

export const diagnosticServiceCatalogUpdateSchema = diagnosticServiceCatalogSchema.partial();
export type DiagnosticServiceCatalogUpdateInput = z.infer<typeof diagnosticServiceCatalogUpdateSchema>;

export const diagnosticServiceRequestCreateSchema = z.object({
  visitId: idSchema,
  serviceId: idSchema,
  description: optionalTrimmedString(1000),
  assignedToId: idSchema.optional(),
  scheduledAt: z.coerce.date().optional(),
});

export type DiagnosticServiceRequestCreateInput = z.infer<typeof diagnosticServiceRequestCreateSchema>;

export const diagnosticServiceRequestListSchema = paginationSchema.extend({
  visitId: idSchema.optional(),
  patientId: idSchema.optional(),
  status: z.enum(DIAGNOSTIC_SERVICE_STATUSES).optional(),
  date: isoDateString.optional(),
});

export type DiagnosticServiceRequestListInput = z.infer<typeof diagnosticServiceRequestListSchema>;

export const diagnosticServiceStatusSchema = z.object({
  status: z.enum(DIAGNOSTIC_SERVICE_STATUSES),
  assignedToId: idSchema.nullable().optional(),
  scheduledAt: z.coerce.date().nullable().optional(),
  result: optionalTrimmedString(4000),
  clinicalNotes: optionalTrimmedString(2000),
  rejectionReason: optionalTrimmedString(500),
});

export type DiagnosticServiceStatusInput = z.infer<typeof diagnosticServiceStatusSchema>;
