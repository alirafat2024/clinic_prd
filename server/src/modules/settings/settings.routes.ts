import { Router } from 'express';
import { clinicSettingUpdateSchema, type ClinicSettingUpdateInput } from '@clinic/shared';
import { asyncHandler, sendOk } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { requireAnyPermission, requirePermission } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import * as settingsService from './settings.service';

export const settingsRouter = Router();
settingsRouter.use(authenticate);

settingsRouter.get(
  '/clinical-units',
  requireAnyPermission('nursing.view', 'examinations.view'),
  asyncHandler(async (_req, res) => {
    sendOk(res, await settingsService.getClinicalUnits());
  }),
);

settingsRouter.get(
  '/clinical-examination-fields',
  requirePermission('examinations.view'),
  asyncHandler(async (_req, res) => {
    sendOk(res, await settingsService.getClinicalExaminationFields());
  }),
);

settingsRouter.get(
  '/',
  requirePermission('settings.view'),
  asyncHandler(async (_req, res) => {
    sendOk(res, await settingsService.getSettings());
  }),
);

settingsRouter.patch(
  '/',
  requirePermission('settings.edit'),
  validateBody(clinicSettingUpdateSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await settingsService.updateSettings(req.body as ClinicSettingUpdateInput, req.user!.id));
  }),
);
