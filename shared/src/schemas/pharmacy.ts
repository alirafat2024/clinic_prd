import { z } from 'zod';
import { INVENTORY_MOVEMENT_TYPES, MEDICINE_FORMS } from '../enums';
import { idSchema, isoDateString, optionalTrimmedString, paginationSchema } from './common';

const booleanQuery = z.enum(['true', 'false']).transform((value) => value === 'true');

export const medicineCreateSchema = z.object({
  code: z.string().trim().min(1).max(40),
  genericName: z.string().trim().min(1).max(160),
  brandName: optionalTrimmedString(160),
  categoryId: idSchema.optional(),
  form: z.enum(MEDICINE_FORMS).default('TABLET'),
  strength: optionalTrimmedString(60),
  purchaseUnit: z.string().trim().min(1).max(30).default('box'),
  saleUnit: z.string().trim().min(1).max(30).default('unit'),
  conversionFactor: z.coerce.number().int().min(1).max(100000).default(1),
  purchasePrice: z.coerce.number().min(0).max(10_000_000),
  salePrice: z.coerce.number().min(0).max(10_000_000),
  minStockLevel: z.coerce.number().int().min(0).max(1_000_000).default(0),
  isActive: z.boolean().default(true),
});

export type MedicineCreateInput = z.infer<typeof medicineCreateSchema>;

export const medicineUpdateSchema = medicineCreateSchema.partial();

export type MedicineUpdateInput = z.infer<typeof medicineUpdateSchema>;

export const medicineListQuerySchema = paginationSchema.extend({
  categoryId: idSchema.optional(),
  isActive: booleanQuery.optional(),
  lowStock: booleanQuery.optional(),
});

export type MedicineListQuery = z.infer<typeof medicineListQuerySchema>;

export const medicineCategoryCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
});

export type MedicineCategoryCreateInput = z.infer<typeof medicineCategoryCreateSchema>;

export const medicineBatchCreateSchema = z.object({
  medicineId: idSchema,
  batchNumber: z.string().trim().min(1).max(60),
  quantity: z.coerce.number().int().min(1).max(1_000_000),
  purchasePrice: z.coerce.number().min(0).max(10_000_000),
  salePrice: z.coerce.number().min(0).max(10_000_000).optional(),
  expirationDate: isoDateString.optional(),
  supplierId: idSchema.optional(),
  notes: optionalTrimmedString(300),
});

export type MedicineBatchCreateInput = z.infer<typeof medicineBatchCreateSchema>;

export const stockAdjustSchema = z.object({
  batchId: idSchema,
  /** Signed delta: positive adds stock, negative removes it. */
  quantity: z.coerce.number().int().min(-1_000_000).max(1_000_000).refine((value) => value !== 0, {
    message: 'Quantity must not be zero',
  }),
  reason: z.string().trim().min(3, 'A reason is required').max(300),
});

export type StockAdjustInput = z.infer<typeof stockAdjustSchema>;

export const medicineBatchListQuerySchema = paginationSchema.extend({
  medicineId: idSchema.optional(),
  /** ISO date; returns batches expiring on or before this instant. */
  expiringBefore: isoDateString.optional(),
  hasStock: booleanQuery.optional(),
});

export type MedicineBatchListQuery = z.infer<typeof medicineBatchListQuerySchema>;

export const inventoryMovementListQuerySchema = paginationSchema.extend({
  medicineId: idSchema.optional(),
  batchId: idSchema.optional(),
  type: z.enum(INVENTORY_MOVEMENT_TYPES).optional(),
});

export type InventoryMovementListQuery = z.infer<typeof inventoryMovementListQuerySchema>;
