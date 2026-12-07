import { z } from 'zod';

/** Working-hours entry for a single weekday. */
export const workingHoursDaySchema = z.object({
  open: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM'),
  close: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM'),
  closed: z.boolean().default(false),
});

export const workingHoursSchema = z.record(z.string(), workingHoursDaySchema);

export const vitalUnitsSchema = z.object({
  temperature: z.enum(['C', 'F']).default('C'),
  weight: z.enum(['kg', 'lb']).default('kg'),
  height: z.enum(['cm', 'in']).default('cm'),
});

export const examinationFieldSchema = z.object({
  key: z.string().trim().regex(/^[A-Za-z][A-Za-z0-9_]{0,31}$/),
  label: z.string().trim().min(1).max(80),
});

export const examinationFieldsSchema = z
  .array(examinationFieldSchema)
  .max(20)
  .refine((fields) => new Set(fields.map((field) => field.key)).size === fields.length, {
    message: 'Examination field keys must be unique',
  });

export const clinicSettingUpdateSchema = z.object({
  clinicName: z.string().trim().min(1).max(160).optional(),
  logoPath: z.string().trim().max(400).optional().or(z.literal('')),
  address: z.string().trim().max(300).optional().or(z.literal('')),
  phone: z.string().trim().max(40).optional().or(z.literal('')),
  email: z.string().trim().email().max(160).optional().or(z.literal('')),
  website: z.string().trim().max(160).optional().or(z.literal('')),
  licenseNumber: z.string().trim().max(80).optional().or(z.literal('')),
  defaultCurrency: z.enum(['AFN', 'USD']).optional(),
  secondaryCurrency: z.enum(['AFN', 'USD']).optional(),
  defaultExchangeRate: z.coerce.number().positive().optional(),
  timezone: z.string().trim().min(1).max(60).optional(),
  defaultLanguage: z.enum(['fa-AF', 'ps-AF', 'en']).optional(),
  workingHours: workingHoursSchema.optional(),
  vitalUnits: vitalUnitsSchema.optional(),
  examinationFields: examinationFieldsSchema.optional(),
  patientPrefix: z.string().trim().max(10).optional(),
  invoicePrefix: z.string().trim().max(10).optional(),
  receiptPrefix: z.string().trim().max(10).optional(),
  prescriptionPrefix: z.string().trim().max(10).optional(),
  labPrefix: z.string().trim().max(10).optional(),
  visitPrefix: z.string().trim().max(10).optional(),
  purchasePrefix: z.string().trim().max(10).optional(),
  payrollPrefix: z.string().trim().max(10).optional(),
  prescriptionTemplate: z.string().max(20000).optional().or(z.literal('')),
  invoiceTemplate: z.string().max(20000).optional().or(z.literal('')),
  labReportTemplate: z.string().max(20000).optional().or(z.literal('')),
});

export type ClinicSettingUpdateInput = z.infer<typeof clinicSettingUpdateSchema>;

/** Snapshot of clinic settings returned to the client. */
export interface ClinicSettingsDto {
  id: string;
  clinicName: string;
  logoPath: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  licenseNumber: string | null;
  defaultCurrency: string;
  secondaryCurrency: string;
  defaultExchangeRate: string;
  timezone: string;
  defaultLanguage: string;
  workingHours: Record<string, { open: string; close: string; closed: boolean }> | null;
  vitalUnits: { temperature: 'C' | 'F'; weight: 'kg' | 'lb'; height: 'cm' | 'in' };
  examinationFields: Array<{ key: string; label: string }>;
  patientPrefix: string;
  invoicePrefix: string;
  receiptPrefix: string;
  prescriptionPrefix: string;
  labPrefix: string;
  visitPrefix: string;
  purchasePrefix: string;
  payrollPrefix: string;
  prescriptionTemplate: string | null;
  invoiceTemplate: string | null;
  labReportTemplate: string | null;
}
