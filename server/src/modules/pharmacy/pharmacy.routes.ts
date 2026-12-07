import { Router } from 'express';
import { z } from 'zod';
import {
  dispenseSchema,
  inventoryMovementListQuerySchema,
  medicineBatchCreateSchema,
  medicineBatchListQuerySchema,
  medicineCategoryCreateSchema,
  medicineCreateSchema,
  medicineListQuerySchema,
  medicineUpdateSchema,
  stockAdjustSchema,
  type DispenseInput,
  type InventoryMovementListQuery,
  type MedicineBatchCreateInput,
  type MedicineBatchListQuery,
  type MedicineCreateInput,
  type MedicineListQuery,
  type MedicineUpdateInput,
  type StockAdjustInput,
} from '@clinic/shared';
import { asyncHandler, sendCreated, sendOk } from '../../lib/http';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate';
import * as pharmacyService from './pharmacy.service';

export const pharmacyRouter = Router();
pharmacyRouter.use(authenticate);

const idParams = z.object({ id: z.string().min(1) });

const dispenseBodySchema = z
  .object({ prescriptionId: z.string().trim().min(1).max(40) })
  .merge(dispenseSchema);

// --- Categories ---

pharmacyRouter.get(
  '/categories',
  requirePermission('medicines.view'),
  asyncHandler(async (_req, res) => {
    sendOk(res, await pharmacyService.listMedicineCategories());
  }),
);

pharmacyRouter.post(
  '/categories',
  requirePermission('medicines.create'),
  validateBody(medicineCategoryCreateSchema),
  asyncHandler(async (req, res) => {
    const { name } = req.body as { name: string };
    sendCreated(res, await pharmacyService.createMedicineCategory(name, req.user!.id));
  }),
);

// --- Medicines ---

pharmacyRouter.get(
  '/medicines',
  requirePermission('medicines.view'),
  validateQuery(medicineListQuerySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await pharmacyService.listMedicines(req.query as unknown as MedicineListQuery));
  }),
);

pharmacyRouter.post(
  '/medicines',
  requirePermission('medicines.create'),
  validateBody(medicineCreateSchema),
  asyncHandler(async (req, res) => {
    sendCreated(res, await pharmacyService.createMedicine(req.body as MedicineCreateInput, req.user!.id));
  }),
);

pharmacyRouter.get(
  '/medicines/:id',
  requirePermission('medicines.view'),
  validateParams(idParams),
  asyncHandler(async (req, res) => {
    sendOk(res, await pharmacyService.getMedicine(req.params.id as string));
  }),
);

pharmacyRouter.patch(
  '/medicines/:id',
  requirePermission('medicines.edit'),
  validateParams(idParams),
  validateBody(medicineUpdateSchema),
  asyncHandler(async (req, res) => {
    sendOk(
      res,
      await pharmacyService.updateMedicine(
        req.params.id as string,
        req.body as MedicineUpdateInput,
        req.user!.id,
      ),
    );
  }),
);

// --- Batches & inventory ---

pharmacyRouter.get(
  '/batches',
  requirePermission('inventory.view'),
  validateQuery(medicineBatchListQuerySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await pharmacyService.listBatches(req.query as unknown as MedicineBatchListQuery));
  }),
);

pharmacyRouter.post(
  '/batches',
  requirePermission('inventory.create'),
  validateBody(medicineBatchCreateSchema),
  asyncHandler(async (req, res) => {
    sendCreated(res, await pharmacyService.createBatch(req.body as MedicineBatchCreateInput, req.user!.id));
  }),
);

pharmacyRouter.post(
  '/adjust',
  requirePermission('inventory.adjust'),
  validateBody(stockAdjustSchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await pharmacyService.adjustStock(req.body as StockAdjustInput, req.user!.id));
  }),
);

pharmacyRouter.get(
  '/movements',
  requirePermission('inventory.view'),
  validateQuery(inventoryMovementListQuerySchema),
  asyncHandler(async (req, res) => {
    sendOk(res, await pharmacyService.listMovements(req.query as unknown as InventoryMovementListQuery));
  }),
);

// --- Dispensing ---

pharmacyRouter.post(
  '/dispense',
  requirePermission('prescriptions.view', 'prescriptions.dispense'),
  validateBody(dispenseBodySchema),
  asyncHandler(async (req, res) => {
    const { prescriptionId, items, notes } = req.body as { prescriptionId: string } & DispenseInput;
    sendOk(res, await pharmacyService.dispensePrescription(prescriptionId, { items, notes }, req.user!.id));
  }),
);
