import { Router } from 'express';
import { z } from 'zod';
import {
  labCancelSchema,
  labCollectSchema,
  labRequestCreateSchema,
  labRequestListQuerySchema,
  labRejectSchema,
  labResultSchema,
  labTestCreateSchema,
  labTestListQuerySchema,
  labTestUpdateSchema,
  type LabRequestCreateInput,
  type LabRequestListQuery,
  type LabResultInput,
  type LabTestCreateInput,
  type LabTestListQuery,
  type LabTestUpdateInput,
} from '@clinic/shared';
import { asyncHandler, sendCreated, sendOk } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import * as laboratoryService from './laboratory.service';

export const laboratoryRouter = Router();
laboratoryRouter.use(authenticate);

const idParams = z.object({ id: z.string().min(1) });
const testIdParams = z.object({ testId: z.string().min(1) });
const itemIdParams = z.object({ itemId: z.string().min(1) });

// --- Test catalog ---

laboratoryRouter.get(
  '/tests',
  requirePermission('laboratory.view'),
  validateQuery(labTestListQuerySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await laboratoryService.listLabTests(req.query as unknown as LabTestListQuery));
  }),
);

laboratoryRouter.post(
  '/tests',
  requirePermission('laboratory.edit'),
  validateBody(labTestCreateSchema),
  asyncHandler(async (req, res) => {
    sendCreated(res, await laboratoryService.createLabTest(req.body as LabTestCreateInput, req.user!.id));
  }),
);

laboratoryRouter.patch(
  '/tests/:testId',
  requirePermission('laboratory.edit'),
  validateParams(testIdParams),
  validateBody(labTestUpdateSchema),
  asyncHandler(async (req, res) => {
    sendOk(
      res,
      await laboratoryService.updateLabTest(req.params.testId as string, req.body as LabTestUpdateInput, req.user!.id),
    );
  }),
);

// --- Requests ---

laboratoryRouter.get(
  '/requests',
  requirePermission('laboratory.view'),
  validateQuery(labRequestListQuerySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await laboratoryService.listLabRequests(req.query as unknown as LabRequestListQuery));
  }),
);

laboratoryRouter.get(
  '/requests/:id/print',
  requirePermission('laboratory.print'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await laboratoryService.getLabReportPrintData(req.params.id as string));
  }),
);

laboratoryRouter.post(
  '/requests',
  requirePermission('laboratory.create'),
  validateBody(labRequestCreateSchema),
  asyncHandler(async (req, res) => {
    sendCreated(
      res,
      await laboratoryService.createLabRequest(
        req.body as LabRequestCreateInput,
        req.user!.id,
        req.user!.role.name,
      ),
    );
  }),
);

laboratoryRouter.get(
  '/requests/:id',
  requirePermission('laboratory.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await laboratoryService.getLabRequest(req.params.id as string));
  }),
);

laboratoryRouter.post(
  '/requests/:id/cancel',
  requirePermission('laboratory.edit'),
  validateParams(idParams),
  validateBody(labCancelSchema),
  asyncHandler(async (req, res) => {
    const { reason } = req.body as { reason: string };
    sendOk(res, await laboratoryService.cancelLabRequest(req.params.id as string, reason, req.user!.id));
  }),
);

// --- Items: sample collection, results and approval ---

laboratoryRouter.post(
  '/items/collect',
  requirePermission('laboratory.edit'),
  validateBody(labCollectSchema),
  asyncHandler(async (req, res) => {
    const { itemIds, sampleNumber } = req.body as { itemIds: string[]; sampleNumber?: string };
    sendOk(res, await laboratoryService.collectSamples(itemIds, req.user!.id, sampleNumber));
  }),
);

laboratoryRouter.post(
  '/items/:itemId/result',
  requirePermission('laboratory.edit'),
  validateParams(itemIdParams),
  validateBody(labResultSchema),
  asyncHandler(async (req, res) => {
    sendOk(
      res,
      await laboratoryService.enterLabResult(req.params.itemId as string, req.body as LabResultInput, req.user!.id),
    );
  }),
);

laboratoryRouter.post(
  '/items/:itemId/start',
  requirePermission('laboratory.edit'),
  validateParams(itemIdParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await laboratoryService.startLabItem(req.params.itemId as string, req.user!.id));
  }),
);

laboratoryRouter.post(
  '/items/:itemId/reject',
  requirePermission('laboratory.edit'),
  validateParams(itemIdParams),
  validateBody(labRejectSchema),
  asyncHandler(async (req, res) => {
    const { reason } = req.body as { reason: string };
    sendOk(res, await laboratoryService.rejectLabItem(req.params.itemId as string, reason, req.user!.id));
  }),
);

laboratoryRouter.post(
  '/items/:itemId/approve',
  requirePermission('laboratory.approve'),
  validateParams(itemIdParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await laboratoryService.approveLabItem(req.params.itemId as string, req.user!.id));
  }),
);
