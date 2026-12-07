import { z } from 'zod';
import { DIAGNOSIS_TYPES, EXAMINATION_STATUSES } from '../enums';
import { idSchema, optionalTrimmedString, paginationSchema } from './common';

/** Vitals captured against a visit/examination. */
export const vitalSignSchema = z.object({
  bloodPressure: optionalTrimmedString(20),
  pulse: z.coerce.number().int().min(0).max(400).optional(),
  temperatureC: z.coerce.number().min(20).max(50).optional(),
  weightKg: z.coerce.number().min(0).max(500).optional(),
  heightCm: z.coerce.number().min(0).max(300).optional(),
  respiratoryRate: z.coerce.number().int().min(0).max(120).optional(),
  oxygenSaturation: z.coerce.number().int().min(0).max(100).optional(),
  painScore: z.coerce.number().int().min(0).max(10).optional(),
  extra: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
});

export type VitalSignInput = z.infer<typeof vitalSignSchema>;

export const visitVitalSignSchema = vitalSignSchema;
export type VisitVitalSignInput = z.infer<typeof visitVitalSignSchema>;

export const diagnosisSchema = z.object({
  code: optionalTrimmedString(40),
  description: z.string().trim().min(1, 'A diagnosis description is required').max(300),
  type: z.enum(DIAGNOSIS_TYPES).default('PRIMARY'),
  notes: optionalTrimmedString(500),
});

export type DiagnosisInput = z.infer<typeof diagnosisSchema>;

export const examinationCreateSchema = z.object({
  visitId: idSchema,
  complaints: optionalTrimmedString(2000),
  medicalHistory: optionalTrimmedString(4000),
  findings: optionalTrimmedString(4000),
  assessment: optionalTrimmedString(4000),
  treatmentPlan: optionalTrimmedString(4000),
  followUpAt: z.coerce.date().optional(),
  followUpInstructions: optionalTrimmedString(1000),
  optionalFields: z.record(z.string().trim().max(1000)).optional(),
  diagnoses: z.array(diagnosisSchema).max(20).optional(),
  vitals: vitalSignSchema.optional(),
});

export type ExaminationCreateInput = z.infer<typeof examinationCreateSchema>;

/**
 * Only the narrative fields are editable, and only while the examination is a
 * draft. Finalised records are immutable and must be corrected via an addendum.
 */
export const examinationUpdateSchema = z.object({
  complaints: optionalTrimmedString(2000),
  medicalHistory: optionalTrimmedString(4000),
  findings: optionalTrimmedString(4000),
  assessment: optionalTrimmedString(4000),
  treatmentPlan: optionalTrimmedString(4000),
  followUpAt: z.coerce.date().nullable().optional(),
  followUpInstructions: optionalTrimmedString(1000),
  optionalFields: z.record(z.string().trim().max(1000)).optional(),
  diagnoses: z.array(diagnosisSchema).max(20).optional(),
});

export type ExaminationUpdateInput = z.infer<typeof examinationUpdateSchema>;

export const examinationAddendumSchema = z.object({
  content: z.string().trim().min(1, 'Addendum content is required').max(4000),
  reason: optionalTrimmedString(300),
});

export type ExaminationAddendumInput = z.infer<typeof examinationAddendumSchema>;

export const examinationListQuerySchema = paginationSchema.extend({
  status: z.enum(EXAMINATION_STATUSES).optional(),
  doctorId: idSchema.optional(),
  patientId: idSchema.optional(),
  visitId: idSchema.optional(),
});

export type ExaminationListQuery = z.infer<typeof examinationListQuerySchema>;
