import { Router } from 'express';
import { z } from 'zod';
import {
  prescriptionCancelSchema,
  prescriptionAmendSchema,
  prescriptionCreateSchema,
  prescriptionListQuerySchema,
  type PrescriptionCancelInput,
  type PrescriptionCreateInput,
  type PrescriptionListQuery,
} from '@clinic/shared';
import { asyncHandler, sendCreated, sendOk } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import * as prescriptionsService from './prescriptions.service';

export const prescriptionsRouter = Router();
prescriptionsRouter.use(authenticate);

const idParams = z.object({ id: z.string().min(1) });

prescriptionsRouter.get(
  '/',
  requirePermission('prescriptions.view'),
  validateQuery(prescriptionListQuerySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await prescriptionsService.listPrescriptions(req.query as unknown as PrescriptionListQuery));
  }),
);

prescriptionsRouter.post(
  '/',
  requirePermission('prescriptions.create'),
  validateBody(prescriptionCreateSchema),
  asyncHandler(async (req, res) => {
    sendCreated(res, await prescriptionsService.createPrescription(req.body as PrescriptionCreateInput, req.user!.id));
  }),
);

prescriptionsRouter.get(
  '/:id/print',
  requirePermission('prescriptions.print'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await prescriptionsService.getPrescriptionPrintData(req.params.id as string));
  }),
);

prescriptionsRouter.get(
  '/:id',
  requirePermission('prescriptions.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await prescriptionsService.getPrescription(req.params.id as string));
  }),
);

prescriptionsRouter.post(
  '/:id/amend',
  requirePermission('prescriptions.edit'),
  validateParams(idParams),
  validateBody(prescriptionAmendSchema),
  asyncHandler(async (req, res) => {
    sendOk(
      res,
      await prescriptionsService.amendPrescription(
        req.params.id as string,
        req.body as never,
        req.user!.id,
        req.user!.role.name,
      ),
    );
  }),
);

prescriptionsRouter.post(
  '/:id/cancel',
  requirePermission('prescriptions.cancel'),
  validateParams(idParams),
  validateBody(prescriptionCancelSchema),
  asyncHandler(async (req, res) => {
    const { reason } = req.body as PrescriptionCancelInput;
    sendOk(res, await prescriptionsService.cancelPrescription(req.params.id as string, reason, req.user!.id));
  }),
);
