import { Router } from 'express';
import { z } from 'zod';
import { visitCompleteSchema, visitListQuerySchema, visitStatusSchema, visitVitalSignSchema } from '@clinic/shared';
import { asyncHandler, sendOk } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import * as visitsService from './visits.service';

export const visitsRouter = Router();
visitsRouter.use(authenticate);

const idParams = z.object({ id: z.string().min(1) });
const queueQuery = z.object({ doctorId: z.string().optional() });

visitsRouter.get(
  '/queue',
  requirePermission('visits.view'),
  validateQuery(queueQuery),
  asyncHandler(async (req, res) => {
    const { doctorId } = req.query as { doctorId?: string };
    const assignedDoctorId = req.user!.role.name === 'DOCTOR' ? req.user!.id : doctorId;
    sendOk(res, await visitsService.getQueue(assignedDoctorId));
  }),
);

visitsRouter.get(
  '/queue/summary',
  requirePermission('visits.view'),
  asyncHandler(async (_req, res) => {
    sendOk(res, await visitsService.getQueueSummary());
  }),
);

visitsRouter.post(
  '/:id/vitals',
  requirePermission('nursing.create'),
  validateParams(idParams),
  validateBody(visitVitalSignSchema),
  asyncHandler(async (req, res) => {
    sendOk(
      res,
      await visitsService.recordVisitVitals(req.params.id as string, req.body as never, req.user!.id),
    );
  }),
);

visitsRouter.post(
  '/:id/complete',
  requirePermission('examinations.approve'),
  validateParams(idParams),
  validateBody(visitCompleteSchema),
  asyncHandler(async (req, res) => {
    sendOk(
      res,
      await visitsService.completeVisit(
        req.params.id as string,
        req.body.acknowledgePendingServices,
        req.user!.id,
        req.user!.role.name,
      ),
    );
  }),
);

visitsRouter.get(
  '/',
  requirePermission('visits.view'),
  validateQuery(visitListQuerySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await visitsService.listVisits(req.query as never));
  }),
);

visitsRouter.get(
  '/:id',
  requirePermission('visits.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(
      res,
      await visitsService.getVisit(
        req.params.id as string,
        req.user!.id,
        req.user!.role.name,
      ),
    );
  }),
);

visitsRouter.post(
  '/:id/status',
  requirePermission('visits.edit'),
  validateParams(idParams),
  validateBody(visitStatusSchema),
  asyncHandler(async (req, res) => {
    const { status, doctorId } = req.body as { status: never; doctorId?: string };
    sendOk(res, await visitsService.updateVisitStatus(req.params.id as string, status, req.user!.id, doctorId));
  }),
);
