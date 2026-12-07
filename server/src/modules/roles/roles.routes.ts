import { Router } from 'express';
import { z } from 'zod';
import { createRoleSchema, updateRoleSchema } from '@clinic/shared';
import { asyncHandler, sendCreated, sendNoContent, sendOk } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody, validateParams } from '../../middleware/validate';
import * as rolesService from './roles.service';

export const rolesRouter = Router();

rolesRouter.use(authenticate);

const idParams = z.object({ id: z.string().min(1) });

rolesRouter.get(
  '/',
  requirePermission('roles.view'),
  asyncHandler(async (_req, res) => {
    sendOk(res, await rolesService.listRoles());
  }),
);

rolesRouter.get(
  '/permissions',
  requirePermission('roles.view'),
  asyncHandler(async (_req, res) => {
    sendOk(res, await rolesService.listPermissionCatalog());
  }),
);

rolesRouter.post(
  '/',
  requirePermission('roles.create'),
  validateBody(createRoleSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as {
      name: string;
      label: string;
      description?: string;
      permissions: string[];
    };
    sendCreated(res, await rolesService.createRole(body, req.user!.id));
  }),
);

rolesRouter.patch(
  '/:id',
  requirePermission('roles.edit'),
  validateParams(idParams),
  validateBody(updateRoleSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as { label?: string; description?: string; permissions?: string[] };
    sendOk(res, await rolesService.updateRole(req.params.id as string, body, req.user!.id));
  }),
);

rolesRouter.delete(
  '/:id',
  requirePermission('roles.cancel'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    await rolesService.deleteRole(req.params.id as string, req.user!.id);
    sendNoContent(res);
  }),
);
