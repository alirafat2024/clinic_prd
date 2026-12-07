import { Router } from 'express';
import { z } from 'zod';
import {
  allergySchema,
  duplicateCheckSchema,
  mergePatientsSchema,
  patientCreateSchema,
  patientListQuerySchema,
  patientUpdateSchema,
  type DuplicateCheckInput,
  type MergePatientsInput,
  type PatientCreateInput,
  type PatientListQuery,
  type PatientUpdateInput,
} from '@clinic/shared';
import { asyncHandler, sendCreated, sendNoContent, sendOk } from '../../lib/http';
import { BadRequestError } from '../../lib/errors';
import { uploadPatientDocument } from '../../lib/storage';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import * as patientsService from './patients.service';
import * as documentsService from './documents.service';

export const patientsRouter = Router();
patientsRouter.use(authenticate);

const idParams = z.object({ id: z.string().min(1) });
const documentParams = z.object({ id: z.string().min(1), documentId: z.string().min(1) });
const allergyParams = z.object({ id: z.string().min(1), allergyId: z.string().min(1) });

// --- Static routes must precede "/:id" ---

patientsRouter.post(
  '/duplicates',
  requirePermission('patients.view'),
  validateBody(duplicateCheckSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await patientsService.findDuplicates(req.body as DuplicateCheckInput));
  }),
);

patientsRouter.post(
  '/merge',
  requirePermission('patients.approve'),
  validateBody(mergePatientsSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await patientsService.mergePatients(req.body as MergePatientsInput, req.user!.id));
  }),
);

patientsRouter.get(
  '/',
  requirePermission('patients.view'),
  validateQuery(patientListQuerySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await patientsService.listPatients(req.query as unknown as PatientListQuery));
  }),
);

patientsRouter.post(
  '/',
  requirePermission('patients.create'),
  validateBody(patientCreateSchema),
  asyncHandler(async (req, res) => {
    sendCreated(res, await patientsService.createPatient(req.body as PatientCreateInput, req.user!.id));
  }),
);

patientsRouter.get(
  '/:id',
  requirePermission('patients.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await patientsService.getPatient(req.params.id as string));
  }),
);

patientsRouter.patch(
  '/:id',
  requirePermission('patients.edit'),
  validateParams(idParams),
  validateBody(patientUpdateSchema),
  asyncHandler(async (req, res) => {
    sendOk(
      res,
      await patientsService.updatePatient(req.params.id as string, req.body as PatientUpdateInput, req.user!.id),
    );
  }),
);

patientsRouter.get(
  '/:id/history',
  requirePermission('patients.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await patientsService.getPatientHistory(req.params.id as string));
  }),
);

patientsRouter.get(
  '/:id/merges',
  requirePermission('patients.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await patientsService.listMergeHistory(req.params.id as string));
  }),
);

// --- Allergies ---

patientsRouter.post(
  '/:id/allergies',
  requirePermission('patients.edit'),
  validateParams(idParams),
  validateBody(allergySchema),
  asyncHandler(async (req, res) => {
    const body = req.body as { allergen: string; reaction?: string; severity: string };
    sendCreated(res, await patientsService.addAllergy(req.params.id as string, body, req.user!.id));
  }),
);

patientsRouter.delete(
  '/:id/allergies/:allergyId',
  requirePermission('patients.edit'),
  validateParams(allergyParams),
  asyncHandler(async (req, res) => {
    await patientsService.removeAllergy(
      req.params.id as string,
      req.params.allergyId as string,
      req.user!.id,
    );
    sendNoContent(res);
  }),
);

// --- Documents ---

patientsRouter.get(
  '/:id/documents',
  requirePermission('documents.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await documentsService.listPatientDocuments(req.params.id as string));
  }),
);

patientsRouter.post(
  '/:id/documents',
  requirePermission('documents.create'),
  validateParams(idParams),
  uploadPatientDocument,
  asyncHandler(async (req, res) => {
    if (!req.file) throw new BadRequestError('A file is required');
    sendCreated(
      res,
      await documentsService.savePatientDocument(req.params.id as string, req.file, req.user!.id),
    );
  }),
);

patientsRouter.get(
  '/:id/documents/:documentId/download',
  requirePermission('documents.view'),
  validateParams(documentParams),
  asyncHandler(async (req, res) => {
    const file = await documentsService.getDocumentFile(req.params.documentId as string);
    res.download(file.absolutePath, file.fileName);
  }),
);

patientsRouter.delete(
  '/:id/documents/:documentId',
  requirePermission('documents.cancel'),
  validateParams(documentParams),
  asyncHandler(async (req, res) => {
    await documentsService.deletePatientDocument(req.params.documentId as string, req.user!.id);
    sendNoContent(res);
  }),
);
