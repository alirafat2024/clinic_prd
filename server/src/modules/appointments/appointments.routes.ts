import { Router } from 'express';
import { z } from 'zod';
import {
  appointmentCancelSchema,
  appointmentCreateSchema,
  appointmentListQuerySchema,
  appointmentRescheduleSchema,
  appointmentStatusSchema,
  walkInSchema,
  type AppointmentCreateInput,
  type AppointmentListQuery,
  type VisitPriority,
} from '@clinic/shared';
import { asyncHandler, sendCreated, sendOk } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import * as appointmentsService from './appointments.service';

export const appointmentsRouter = Router();
appointmentsRouter.use(authenticate);

const idParams = z.object({ id: z.string().min(1) });
const calendarQuery = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  doctorId: z.string().optional(),
});

appointmentsRouter.get(
  '/',
  requirePermission('appointments.view'),
  validateQuery(appointmentListQuerySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await appointmentsService.listAppointments(req.query as unknown as AppointmentListQuery));
  }),
);

appointmentsRouter.get(
  '/calendar',
  requirePermission('appointments.view'),
  validateQuery(calendarQuery),
  asyncHandler(async (req, res) => {
    const { from, to, doctorId } = req.query as { from: string; to: string; doctorId?: string };
    sendOk(res, await appointmentsService.getCalendar(from, to, doctorId));
  }),
);

appointmentsRouter.post(
  '/',
  requirePermission('appointments.create'),
  validateBody(appointmentCreateSchema),
  asyncHandler(async (req, res) => {
    sendCreated(res, await appointmentsService.createAppointment(req.body as AppointmentCreateInput, req.user!.id));
  }),
);

appointmentsRouter.post(
  '/walk-in',
  requirePermission('visits.create'),
  validateBody(walkInSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as {
      patientId?: string;
      newPatient?: AppointmentCreateInput['newPatient'];
      doctorId?: string;
      priority: VisitPriority;
      chiefComplaint?: string;
    };
    sendCreated(res, await appointmentsService.createWalkIn(body, req.user!.id));
  }),
);

appointmentsRouter.get(
  '/:id',
  requirePermission('appointments.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await appointmentsService.getAppointment(req.params.id as string));
  }),
);

appointmentsRouter.post(
  '/:id/reschedule',
  requirePermission('appointments.edit'),
  validateParams(idParams),
  validateBody(appointmentRescheduleSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as {
      scheduledAt: string;
      durationMinutes?: number;
      doctorId?: string;
      reason?: string;
    };
    sendOk(res, await appointmentsService.rescheduleAppointment(req.params.id as string, body, req.user!.id));
  }),
);

appointmentsRouter.post(
  '/:id/cancel',
  requirePermission('appointments.cancel'),
  validateParams(idParams),
  validateBody(appointmentCancelSchema),
  asyncHandler(async (req, res) => {
    const { reason } = req.body as { reason: string };
    sendOk(res, await appointmentsService.cancelAppointment(req.params.id as string, reason, req.user!.id));
  }),
);

appointmentsRouter.post(
  '/:id/status',
  requirePermission('appointments.edit'),
  validateParams(idParams),
  validateBody(appointmentStatusSchema),
  asyncHandler(async (req, res) => {
    const { status, note } = req.body as { status: string; note?: string };
    sendOk(res, await appointmentsService.updateAppointmentStatus(req.params.id as string, status, req.user!.id, note));
  }),
);

appointmentsRouter.post(
  '/:id/check-in',
  requirePermission('visits.create'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendCreated(res, await appointmentsService.checkInAppointment(req.params.id as string, req.user!.id));
  }),
);
