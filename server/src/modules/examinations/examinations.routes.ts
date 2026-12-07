import { Router } from 'express';
import { z } from 'zod';
import {
  examinationAddendumSchema,
  examinationCreateSchema,
  examinationListQuerySchema,
  examinationUpdateSchema,
  type ExaminationAddendumInput,
  type ExaminationCreateInput,
  type ExaminationListQuery,
  type ExaminationUpdateInput,
} from '@clinic/shared';
import { asyncHandler, sendCreated, sendOk } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import * as examinationsService from './examinations.service';

export const examinationsRouter = Router();
examinationsRouter.use(authenticate);

const idParams = z.object({ id: z.string().min(1) });

examinationsRouter.get(
  '/',
  requirePermission('examinations.view'),
  validateQuery(examinationListQuerySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await examinationsService.listExaminations(req.query as unknown as ExaminationListQuery));
  }),
);

examinationsRouter.post(
  '/',
  requirePermission('examinations.create'),
  validateBody(examinationCreateSchema),
  asyncHandler(async (req, res) => {
    sendCreated(res, await examinationsService.createExamination(req.body as ExaminationCreateInput, req.user!.id));
  }),
);

examinationsRouter.get(
  '/:id',
  requirePermission('examinations.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await examinationsService.getExamination(req.params.id as string));
  }),
);

examinationsRouter.patch(
  '/:id',
  requirePermission('examinations.edit'),
  validateParams(idParams),
  validateBody(examinationUpdateSchema),
  asyncHandler(async (req, res) => {
    sendOk(
      res,
      await examinationsService.updateExamination(
        req.params.id as string,
        req.body as ExaminationUpdateInput,
        req.user!.id,
      ),
    );
  }),
);

examinationsRouter.post(
  '/:id/finalize',
  requirePermission('examinations.approve'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await examinationsService.finalizeExamination(req.params.id as string, req.user!.id));
  }),
);

examinationsRouter.post(
  '/:id/addenda',
  requirePermission('examinations.edit'),
  validateParams(idParams),
  validateBody(examinationAddendumSchema),
  asyncHandler(async (req, res) => {
    sendCreated(
      res,
      await examinationsService.addAddendum(req.params.id as string, req.body as ExaminationAddendumInput, req.user!.id),
    );
  }),
);
