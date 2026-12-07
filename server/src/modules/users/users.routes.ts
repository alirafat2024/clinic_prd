import { Router } from 'express';
import {
  createUserSchema,
  paginationSchema,
  resetUserPasswordSchema,
  setUserActiveSchema,
  updateUserSchema,
  type CreateUserInput,
  type UpdateUserInput,
} from '@clinic/shared';
import { z } from 'zod';
import { asyncHandler, sendCreated, sendOk } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import * as usersService from './users.service';

export const usersRouter = Router();

usersRouter.use(authenticate);

const idParams = z.object({ id: z.string().min(1) });

usersRouter.get(
  '/',
  requirePermission('users.view'),
  validateQuery(paginationSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await usersService.listUsers(req.query as never));
  }),
);

usersRouter.get(
  '/:id',
  requirePermission('users.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await usersService.getUser(req.params.id as string));
  }),
);

usersRouter.post(
  '/',
  requirePermission('users.create'),
  validateBody(createUserSchema),
  asyncHandler(async (req, res) => {
    const created = await usersService.createUser(req.body as CreateUserInput, req.user!.id);
    sendCreated(res, created);
  }),
);

usersRouter.patch(
  '/:id',
  requirePermission('users.edit'),
  validateParams(idParams),
  validateBody(updateUserSchema),
  asyncHandler(async (req, res) => {
    const updated = await usersService.updateUser(
      req.params.id as string,
      req.body as UpdateUserInput,
      req.user!.id,
    );
    sendOk(res, updated);
  }),
);

usersRouter.post(
  '/:id/active',
  requirePermission('users.cancel'),
  validateParams(idParams),
  validateBody(setUserActiveSchema),
  asyncHandler(async (req, res) => {
    const { isActive } = req.body as { isActive: boolean };
    sendOk(res, await usersService.setUserActive(req.params.id as string, isActive, req.user!.id));
  }),
);

usersRouter.post(
  '/:id/reset-password',
  requirePermission('users.edit'),
  validateParams(idParams),
  validateBody(resetUserPasswordSchema),
  asyncHandler(async (req, res) => {
    const { newPassword, mustChangePassword } = req.body as {
      newPassword: string;
      mustChangePassword: boolean;
    };
    const result = await usersService.resetUserPassword(
      req.params.id as string,
      newPassword,
      mustChangePassword,
      req.user!.id,
    );
    sendOk(res, result);
  }),
);
