import { Router } from 'express';
import { asyncHandler, sendOk } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { requireAnyPermission } from '../../middleware/rbac';
import * as staffService from './staff.service';

export const staffRouter = Router();
staffRouter.use(authenticate);

staffRouter.get(
  '/doctors',
  requireAnyPermission('appointments.view', 'visits.view', 'users.view'),
  asyncHandler(async (_req, res) => {
    sendOk(res, await staffService.listDoctors());
  }),
);
