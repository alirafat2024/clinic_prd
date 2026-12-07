import { z } from 'zod';
import { APPOINTMENT_STATUSES, VISIT_PRIORITIES, VISIT_STATUSES } from '../enums';
import { idSchema, isoDateString, optionalTrimmedString, paginationSchema } from './common';
import { patientCreateSchema } from './patient';

export const appointmentCreateSchema = z
  .object({
    patientId: idSchema.optional(),
    newPatient: patientCreateSchema.optional(),
    doctorId: idSchema.optional(),
    scheduledAt: isoDateString,
    durationMinutes: z.coerce.number().int().min(5).max(240).default(15),
    reason: optionalTrimmedString(300),
    notes: optionalTrimmedString(1000),
    isEmergency: z.boolean().default(false),
  })
  .refine((data) => Boolean(data.patientId) !== Boolean(data.newPatient), {
    message: 'Provide exactly one of patientId or newPatient',
    path: ['patientId'],
  });

export type AppointmentCreateInput = z.infer<typeof appointmentCreateSchema>;

export const appointmentRescheduleSchema = z.object({
  scheduledAt: isoDateString,
  durationMinutes: z.coerce.number().int().min(5).max(240).optional(),
  doctorId: idSchema.optional(),
  reason: optionalTrimmedString(300),
});

export type AppointmentRescheduleInput = z.infer<typeof appointmentRescheduleSchema>;

export const appointmentCancelSchema = z.object({
  reason: z.string().trim().min(3, 'A cancellation reason is required').max(500),
});

export type AppointmentCancelInput = z.infer<typeof appointmentCancelSchema>;

export const appointmentStatusSchema = z.object({
  status: z.enum(APPOINTMENT_STATUSES),
  note: optionalTrimmedString(300),
});

export type AppointmentStatusInput = z.infer<typeof appointmentStatusSchema>;

export const walkInSchema = z.object({
  patientId: idSchema.optional(),
  newPatient: patientCreateSchema.optional(),
  doctorId: idSchema.optional(),
  priority: z.enum(VISIT_PRIORITIES).default('NORMAL'),
  chiefComplaint: optionalTrimmedString(500),
});

export type WalkInInput = z.infer<typeof walkInSchema>;

export const visitListQuerySchema = paginationSchema.extend({
  status: z.enum(VISIT_STATUSES).optional(),
  doctorId: idSchema.optional(),
  date: isoDateString.optional(),
});

export const appointmentListQuerySchema = paginationSchema.extend({
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  doctorId: idSchema.optional(),
  patientId: idSchema.optional(),
  date: isoDateString.optional(),
  from: isoDateString.optional(),
  to: isoDateString.optional(),
});

export type AppointmentListQuery = z.infer<typeof appointmentListQuerySchema>;

export const visitStatusSchema = z.object({
  status: z.enum(VISIT_STATUSES),
  doctorId: idSchema.optional(),
});

export type VisitStatusInput = z.infer<typeof visitStatusSchema>;

export const visitCompleteSchema = z.object({
  acknowledgePendingServices: z.boolean().default(false),
});

export type VisitCompleteInput = z.infer<typeof visitCompleteSchema>;
