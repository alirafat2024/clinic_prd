import { Router } from 'express';
import { z } from 'zod';
import {
  diagnosticServiceCatalogSchema,
  diagnosticServiceCatalogUpdateSchema,
  diagnosticServiceRequestCreateSchema,
  diagnosticServiceRequestListSchema,
  diagnosticServiceStatusSchema,
  type DiagnosticServiceCatalogInput,
  type DiagnosticServiceRequestCreateInput,
  type DiagnosticServiceRequestListInput,
} from '@clinic/shared';
import { asyncHandler, sendCreated, sendOk } from '../../lib/http';
import { uploadPatientDocument } from '../../lib/storage';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import { getDocumentFile } from '../patients/documents.service';
import * as diagnosticsService from './diagnostics.service';

export const diagnosticsRouter = Router();
diagnosticsRouter.use(authenticate);

const idParams = z.object({ id: z.string().min(1) });
const catalogParams = z.object({ serviceId: z.string().min(1) });
const documentParams = z.object({ id: z.string().min(1), documentId: z.string().min(1) });

diagnosticsRouter.get(
  '/catalog',
  requirePermission('services.view'),
  asyncHandler(async (_req, res) => sendOk(res, await diagnosticsService.listCatalog())),
);

diagnosticsRouter.post(
  '/catalog',
  requirePermission('services.create'),
  validateBody(diagnosticServiceCatalogSchema),
  asyncHandler(async (req, res) => {
    sendCreated(
      res,
      await diagnosticsService.createCatalogItem(req.body as DiagnosticServiceCatalogInput, req.user!.id),
    );
  }),
);

diagnosticsRouter.patch(
  '/catalog/:serviceId',
  requirePermission('services.edit'),
  validateParams(catalogParams),
  validateBody(diagnosticServiceCatalogUpdateSchema),
  asyncHandler(async (req, res) => {
    sendOk(
      res,
      await diagnosticsService.updateCatalogItem(
        req.params.serviceId as string,
        req.body,
        req.user!.id,
      ),
    );
  }),
);

diagnosticsRouter.get(
  '/assignees',
  requirePermission('diagnostics.view'),
  asyncHandler(async (_req, res) => sendOk(res, await diagnosticsService.listAssignees())),
);

diagnosticsRouter.get(
  '/requests',
  requirePermission('diagnostics.view'),
  validateQuery(diagnosticServiceRequestListSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await diagnosticsService.listRequests(req.query as unknown as DiagnosticServiceRequestListInput));
  }),
);

diagnosticsRouter.post(
  '/requests',
  requirePermission('diagnostics.create'),
  validateBody(diagnosticServiceRequestCreateSchema),
  asyncHandler(async (req, res) => {
    sendCreated(
      res,
      await diagnosticsService.createRequest(req.body as DiagnosticServiceRequestCreateInput, req.user!.id),
    );
  }),
);

diagnosticsRouter.get(
  '/requests/:id',
  requirePermission('diagnostics.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => sendOk(res, await diagnosticsService.getRequest(req.params.id as string))),
);

diagnosticsRouter.patch(
  '/requests/:id/status',
  requirePermission('diagnostics.edit'),
  validateParams(idParams),
  validateBody(diagnosticServiceStatusSchema),
  asyncHandler(async (req, res) => {
    sendOk(
      res,
      await diagnosticsService.updateRequest(
        req.params.id as string,
        req.body,
        req.user!.id,
        req.user!.permissions.includes('diagnostics.approve') || req.user!.permissions.includes('*'),
      ),
    );
  }),
);

diagnosticsRouter.post(
  '/requests/:id/documents',
  requirePermission('diagnostics.edit'),
  validateParams(idParams),
  uploadPatientDocument,
  asyncHandler(async (req, res) => {
    if (!req.file) throw new Error('Upload did not provide a file');
    sendCreated(
      res,
      await diagnosticsService.attachDocument(req.params.id as string, req.file, req.user!.id),
    );
  }),
);

diagnosticsRouter.get(
  '/requests/:id/documents/:documentId/download',
  requirePermission('diagnostics.view'),
  validateParams(documentParams),
  asyncHandler(async (req, res) => {
    await diagnosticsService.getRequestDocument(req.params.id as string, req.params.documentId as string);
    const file = await getDocumentFile(req.params.documentId as string);
    res.download(file.absolutePath, file.fileName);
  }),
);
