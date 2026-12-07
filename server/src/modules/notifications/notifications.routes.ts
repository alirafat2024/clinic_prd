import { Router } from 'express';
import { z } from 'zod';
import { notificationListQuerySchema, type NotificationListQuery } from '@clinic/shared';
import { asyncHandler, sendOk } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateParams, validateQuery } from '../../middleware/validate';
import * as notificationsService from './notifications.service';

export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

const idParams = z.object({ id: z.string().min(1) });

notificationsRouter.get(
  '/',
  requirePermission('notifications.view'),
  validateQuery(notificationListQuerySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await notificationsService.listNotifications(req.user!, req.query as unknown as NotificationListQuery));
  }),
);

notificationsRouter.post(
  '/read-all',
  requirePermission('notifications.view'),
  asyncHandler(async (req, res) => {
    sendOk(res, await notificationsService.markAllRead(req.user!));
  }),
);

notificationsRouter.post(
  '/:id/read',
  requirePermission('notifications.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await notificationsService.markRead(req.user!, req.params.id as string));
  }),
);
