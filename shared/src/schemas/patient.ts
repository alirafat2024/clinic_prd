import { z } from 'zod';
import { AGE_UNITS, ALLERGY_SEVERITIES, GENDERS } from '../enums';
import { idSchema, isoDateString, optionalTrimmedString, paginationSchema } from './common';

export const booleanQuery = z
  .enum(['true', 'false'])
  .optional()
  .transform((value) => (value === undefined ? undefined : value === 'true'));

export const allergySchema = z.object({
  allergen: z.string().trim().min(1).max(120),
  reaction: optionalTrimmedString(200),
  severity: z.enum(ALLERGY_SEVERITIES).default('UNKNOWN'),
});

export type AllergyInput = z.infer<typeof allergySchema>;

const patientBase = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  lastName: z.string().trim().min(1, 'Last name is required').max(80),
  fatherName: optionalTrimmedString(80),
  gender: z.enum(GENDERS).default('UNKNOWN'),
  dateOfBirth: isoDateString.optional(),
  approximateAge: z.coerce.number().int().min(0).max(150).optional(),
  ageUnit: z.enum(AGE_UNITS).default('YEARS'),
  phone: optionalTrimmedString(30),
  alternatePhone: optionalTrimmedString(30),
  address: optionalTrimmedString(300),
  emergencyContactName: optionalTrimmedString(120),
  emergencyContactPhone: optionalTrimmedString(30),
  notes: optionalTrimmedString(2000),
});

function requireIdentity(data: {
  dateOfBirth?: string;
  approximateAge?: number;
  phone?: string;
}) {
  return Boolean(data.dateOfBirth || data.approximateAge !== undefined || data.phone);
}

export const patientCreateSchema = patientBase
  .extend({
    allergies: z.array(allergySchema).max(50).optional(),
  })
  .refine((data) => requireIdentity(data), {
    message: 'Provide at least a date of birth, approximate age, or phone number',
    path: ['phone'],
  });

export type PatientCreateInput = z.infer<typeof patientCreateSchema>;

export const patientUpdateSchema = patientBase.partial().extend({
  isActive: z.boolean().optional(),
});

export type PatientUpdateInput = z.infer<typeof patientUpdateSchema>;

export const patientListQuerySchema = paginationSchema.extend({
  gender: z.enum(GENDERS).optional(),
  isActive: booleanQuery,
});

export type PatientListQuery = z.infer<typeof patientListQuerySchema>;

export const duplicateCheckSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: optionalTrimmedString(30),
  dateOfBirth: isoDateString.optional(),
  excludePatientId: idSchema.optional(),
});

export type DuplicateCheckInput = z.infer<typeof duplicateCheckSchema>;

export const mergePatientsSchema = z.object({
  sourcePatientId: idSchema,
  targetPatientId: idSchema,
  reason: z.string().trim().min(5).max(500),
});

export type MergePatientsInput = z.infer<typeof mergePatientsSchema>;

export interface PatientListItem {
  id: string;
  mrn: string;
  firstName: string;
  lastName: string;
  fatherName: string | null;
  gender: string;
  dateOfBirth: string | null;
  approximateAge: number | null;
  ageUnit: string;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  lastVisitAt: string | null;
}
