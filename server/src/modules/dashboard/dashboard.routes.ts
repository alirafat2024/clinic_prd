import { Router } from 'express';
import { asyncHandler, sendOk } from '../../lib/http';
import { authenticate, requirePasswordChanged } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import * as dashboardService from './dashboard.service';

export const dashboardRouter = Router();
dashboardRouter.use(authenticate, requirePasswordChanged);

dashboardRouter.get(
  '/overview',
  requirePermission('dashboard.view'),
  asyncHandler(async (req, res) => {
    sendOk(res, await dashboardService.getOverview(req.user!));
  }),
);
