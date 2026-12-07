import type { Prisma } from '@prisma/client';
import type {
  DispenseInput,
  InventoryMovementListQuery,
  MedicineBatchCreateInput,
  MedicineBatchListQuery,
  MedicineCreateInput,
  MedicineListQuery,
  MedicineUpdateInput,
  StockAdjustInput,
} from '@clinic/shared';
import { writeAudit } from '../../lib/audit';
import { BadRequestError, ConflictError, NotFoundError } from '../../lib/errors';
import { buildOrderBy, paginate, skipTake } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { parseClinicDate } from '../../lib/time';
import { getPrescription } from '../prescriptions/prescriptions.service';

const medicineListInclude = {
  category: { select: { id: true, name: true } },
  batches: { select: { quantity: true } },
} satisfies Prisma.MedicineInclude;

/** Flattens per-batch quantities into a single stock figure and drops the rows. */
function toMedicineView<T extends { batches: { quantity: number }[] }>(medicine: T) {
  const { batches, ...rest } = medicine;
  return { ...rest, stock: batches.reduce((sum, batch) => sum + batch.quantity, 0) };
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export async function listMedicineCategories() {
  return prisma.medicineCategory.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { medicines: true } } },
  });
}

export async function createMedicineCategory(name: string, actorId: string) {
  const category = await prisma.medicineCategory.create({ data: { name } });
  await writeAudit({
    userId: actorId,
    action: 'medicine.category.create',
    entity: 'MedicineCategory',
    entityId: category.id,
    summary: `Created medicine category ${category.name}`,
  });
  return category;
}

// ---------------------------------------------------------------------------
// Medicines
// ---------------------------------------------------------------------------

export async function listMedicines(query: MedicineListQuery) {
  const where: Prisma.MedicineWhereInput = {};
  if (query.categoryId) where.categoryId = query.categoryId;
  if (query.isActive !== undefined) where.isActive = query.isActive;
  if (query.search) {
    where.OR = [
      { code: { contains: query.search, mode: 'insensitive' } },
      { genericName: { contains: query.search, mode: 'insensitive' } },
      { brandName: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const orderBy = buildOrderBy(
    query.sortBy,
    query.sortDir,
    { genericName: 'genericName', code: 'code', createdAt: 'createdAt' },
    { genericName: 'asc' },
  );

  // Low-stock depends on a per-row comparison, so filter in application code.
  if (query.lowStock) {
    const rows = await prisma.medicine.findMany({ where, orderBy, include: medicineListInclude });
    const filtered = rows.map(toMedicineView).filter((medicine) => medicine.stock <= medicine.minStockLevel);
    const start = (query.page - 1) * query.pageSize;
    return paginate(filtered.slice(start, start + query.pageSize), filtered.length, query.page, query.pageSize);
  }

  const [rows, total] = await prisma.$transaction([
    prisma.medicine.findMany({
      where,
      orderBy,
      ...skipTake(query.page, query.pageSize),
      include: medicineListInclude,
    }),
    prisma.medicine.count({ where }),
  ]);

  return paginate(rows.map(toMedicineView), total, query.page, query.pageSize);
}

export async function getMedicine(id: string) {
  const medicine = await prisma.medicine.findUnique({
    where: { id },
    include: {
      category: { select: { id: true, name: true } },
      batches: {
        orderBy: [{ expirationDate: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'asc' }],
        include: { supplier: { select: { id: true, name: true } } },
      },
    },
  });
  if (!medicine) throw new NotFoundError('Medicine not found');

  const stock = medicine.batches.reduce((sum, batch) => sum + batch.quantity, 0);
  return { ...medicine, stock };
}

export async function createMedicine(payload: MedicineCreateInput, actorId: string) {
  const medicine = await prisma.medicine.create({
    data: {
      code: payload.code,
      genericName: payload.genericName,
      brandName: payload.brandName ?? null,
      categoryId: payload.categoryId ?? null,
      form: payload.form,
      strength: payload.strength ?? null,
      purchaseUnit: payload.purchaseUnit,
      saleUnit: payload.saleUnit,
      conversionFactor: payload.conversionFactor,
      purchasePrice: payload.purchasePrice,
      salePrice: payload.salePrice,
      minStockLevel: payload.minStockLevel,
      isActive: payload.isActive,
    },
  });

  await writeAudit({
    userId: actorId,
    action: 'medicine.create',
    entity: 'Medicine',
    entityId: medicine.id,
    summary: `Created medicine ${medicine.genericName}`,
  });

  return getMedicine(medicine.id);
}

export async function updateMedicine(id: string, payload: MedicineUpdateInput, actorId: string) {
  const existing = await prisma.medicine.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError('Medicine not found');

  await prisma.medicine.update({
    where: { id },
    data: {
      ...(payload.code !== undefined ? { code: payload.code } : {}),
      ...(payload.genericName !== undefined ? { genericName: payload.genericName } : {}),
      ...(payload.brandName !== undefined ? { brandName: payload.brandName } : {}),
      ...(payload.categoryId !== undefined ? { categoryId: payload.categoryId ?? null } : {}),
      ...(payload.form !== undefined ? { form: payload.form } : {}),
      ...(payload.strength !== undefined ? { strength: payload.strength ?? null } : {}),
      ...(payload.purchaseUnit !== undefined ? { purchaseUnit: payload.purchaseUnit } : {}),
      ...(payload.saleUnit !== undefined ? { saleUnit: payload.saleUnit } : {}),
      ...(payload.conversionFactor !== undefined ? { conversionFactor: payload.conversionFactor } : {}),
      ...(payload.purchasePrice !== undefined ? { purchasePrice: payload.purchasePrice } : {}),
      ...(payload.salePrice !== undefined ? { salePrice: payload.salePrice } : {}),
      ...(payload.minStockLevel !== undefined ? { minStockLevel: payload.minStockLevel } : {}),
      ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
    },
  });

  await writeAudit({
    userId: actorId,
    action: 'medicine.update',
    entity: 'Medicine',
    entityId: id,
    summary: 'Updated medicine',
  });

  return getMedicine(id);
}

// ---------------------------------------------------------------------------
// Batches & inventory
// ---------------------------------------------------------------------------

export async function listBatches(query: MedicineBatchListQuery) {
  const where: Prisma.MedicineBatchWhereInput = {};
  if (query.medicineId) where.medicineId = query.medicineId;
  if (query.hasStock) where.quantity = { gt: 0 };
  if (query.expiringBefore) where.expirationDate = { lte: parseClinicDate(query.expiringBefore) };
  if (query.search) {
    where.OR = [
      { batchNumber: { contains: query.search, mode: 'insensitive' } },
      { medicine: { genericName: { contains: query.search, mode: 'insensitive' } } },
      { medicine: { brandName: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const orderBy = buildOrderBy(
    query.sortBy,
    query.sortDir,
    { expirationDate: 'expirationDate', receivedAt: 'receivedAt', quantity: 'quantity' },
    { expirationDate: 'asc' },
  );

  const [rows, total] = await prisma.$transaction([
    prisma.medicineBatch.findMany({
      where,
      orderBy,
      ...skipTake(query.page, query.pageSize),
      include: {
        medicine: { select: { id: true, code: true, genericName: true, brandName: true, saleUnit: true } },
        supplier: { select: { id: true, name: true } },
      },
    }),
    prisma.medicineBatch.count({ where }),
  ]);

  return paginate(rows, total, query.page, query.pageSize);
}

export async function createBatch(payload: MedicineBatchCreateInput, actorId: string) {
  const medicine = await prisma.medicine.findUnique({ where: { id: payload.medicineId } });
  if (!medicine) throw new NotFoundError('Medicine not found');

  const batchId = await prisma.$transaction(async (tx) => {
    const batch = await tx.medicineBatch.create({
      data: {
        medicineId: payload.medicineId,
        batchNumber: payload.batchNumber,
        quantity: payload.quantity,
        purchasePrice: payload.purchasePrice,
        salePrice: payload.salePrice ?? null,
        expirationDate: payload.expirationDate ? parseClinicDate(payload.expirationDate) : null,
        supplierId: payload.supplierId ?? null,
      },
    });

    await tx.inventoryMovement.create({
      data: {
        medicineId: payload.medicineId,
        batchId: batch.id,
        type: 'PURCHASE',
        quantity: payload.quantity,
        balanceAfter: payload.quantity,
        unitCost: payload.purchasePrice,
        reference: batch.batchNumber,
        reason: payload.notes ?? 'Batch received',
        createdById: actorId,
      },
    });

    return batch.id;
  });

  await writeAudit({
    userId: actorId,
    action: 'inventory.batch.create',
    entity: 'MedicineBatch',
    entityId: batchId,
    summary: `Received ${payload.quantity} unit(s) of ${medicine.genericName}`,
  });

  return prisma.medicineBatch.findUnique({
    where: { id: batchId },
    include: { medicine: { select: { id: true, code: true, genericName: true } } },
  });
}

export async function adjustStock(payload: StockAdjustInput, actorId: string) {
  const batch = await prisma.medicineBatch.findUnique({ where: { id: payload.batchId } });
  if (!batch) throw new NotFoundError('Batch not found');

  // Negative-stock prevention: the guard is evaluated in the same statement as
  // the decrement so a concurrent dispense can never push stock below zero.
  if (payload.quantity < 0) {
    const guard = await prisma.medicineBatch.updateMany({
      where: { id: batch.id, quantity: { gte: -payload.quantity } },
      data: { quantity: { decrement: -payload.quantity } },
    });
    if (guard.count === 0) {
      throw new BadRequestError(`Adjustment would make stock negative (current stock ${batch.quantity})`);
    }
  } else {
    await prisma.medicineBatch.update({
      where: { id: batch.id },
      data: { quantity: { increment: payload.quantity } },
    });
  }

  const fresh = await prisma.medicineBatch.findUnique({ where: { id: batch.id } });

  await prisma.inventoryMovement.create({
    data: {
      medicineId: batch.medicineId,
      batchId: batch.id,
      type: 'ADJUSTMENT',
      quantity: payload.quantity,
      balanceAfter: fresh?.quantity ?? null,
      unitCost: batch.purchasePrice,
      reference: batch.batchNumber,
      reason: payload.reason,
      createdById: actorId,
    },
  });

  await writeAudit({
    userId: actorId,
    action: 'inventory.adjust',
    entity: 'MedicineBatch',
    entityId: batch.id,
    summary: `Adjusted stock by ${payload.quantity > 0 ? '+' : ''}${payload.quantity}`,
    after: { quantity: payload.quantity, reason: payload.reason, balanceAfter: fresh?.quantity },
  });

  return fresh;
}

export async function listMovements(query: InventoryMovementListQuery) {
  const where: Prisma.InventoryMovementWhereInput = {};
  if (query.medicineId) where.medicineId = query.medicineId;
  if (query.batchId) where.batchId = query.batchId;
  if (query.type) where.type = query.type;

  const [rows, total] = await prisma.$transaction([
    prisma.inventoryMovement.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...skipTake(query.page, query.pageSize),
      include: {
        medicine: { select: { id: true, code: true, genericName: true, brandName: true } },
      },
    }),
    prisma.inventoryMovement.count({ where }),
  ]);

  return paginate(rows, total, query.page, query.pageSize);
}

// ---------------------------------------------------------------------------
// Dispensing (FEFO)
// ---------------------------------------------------------------------------

export async function dispensePrescription(prescriptionId: string, payload: DispenseInput, actorId: string) {
  const prescription = await prisma.prescription.findUnique({
    where: { id: prescriptionId },
    include: {
      items: {
        include: { medicine: { select: { id: true, genericName: true, brandName: true, salePrice: true } } },
      },
    },
  });
  if (!prescription) throw new NotFoundError('Prescription not found');
  if (prescription.status === 'CANCELLED') throw new BadRequestError('Cannot dispense a cancelled prescription');

  const itemsById = new Map(prescription.items.map((item) => [item.id, item]));

  const status = await prisma.$transaction(async (tx) => {
    for (const line of payload.items) {
      const item = itemsById.get(line.prescriptionItemId);
      if (!item) throw new NotFoundError('A prescription item does not belong to this prescription');
      if (item.status === 'CANCELLED') throw new BadRequestError('A cancelled item cannot be dispensed');
      if (!item.medicineId) throw new BadRequestError('Custom medicines cannot be dispensed from stock');

      const remaining = item.quantity - item.dispensedQuantity;
      if (remaining <= 0) throw new BadRequestError('This item has already been fully dispensed');
      if (line.quantity > remaining) {
        throw new BadRequestError(`Only ${remaining} unit(s) remain to be dispensed for this item`);
      }

      // FEFO: earliest-expiring batches first; batches without an expiry last.
      const batches = await tx.medicineBatch.findMany({
        where: {
          medicineId: item.medicineId,
          quantity: { gt: 0 },
          ...(line.batchId ? { id: line.batchId } : {}),
        },
        orderBy: [{ expirationDate: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'asc' }],
      });

      const available = batches.reduce((sum, batch) => sum + batch.quantity, 0);
      if (available < line.quantity) {
        const name = item.medicine?.brandName || item.medicine?.genericName || 'medicine';
        throw new BadRequestError(`Insufficient stock for ${name}: requested ${line.quantity}, available ${available}`);
      }

      let needed = line.quantity;
      for (const batch of batches) {
        if (needed <= 0) break;
        const take = Math.min(batch.quantity, needed);
        if (take <= 0) continue;

        // Conditional decrement guards against over-dispensing under concurrency.
        const guard = await tx.medicineBatch.updateMany({
          where: { id: batch.id, quantity: { gte: take } },
          data: { quantity: { decrement: take } },
        });
        if (guard.count === 0) {
          throw new ConflictError('Stock changed while dispensing; please retry');
        }

        const updated = await tx.medicineBatch.findUnique({
          where: { id: batch.id },
          select: { quantity: true },
        });

        await tx.dispenseLog.create({
          data: {
            prescriptionItemId: item.id,
            batchId: batch.id,
            quantity: take,
            unitCost: batch.purchasePrice,
            salePrice: batch.salePrice ?? item.medicine?.salePrice ?? 0,
            dispensedById: actorId,
            notes: payload.notes ?? null,
          },
        });

        await tx.inventoryMovement.create({
          data: {
            medicineId: item.medicineId,
            batchId: batch.id,
            type: 'DISPENSE',
            quantity: -take,
            balanceAfter: updated?.quantity ?? null,
            unitCost: batch.purchasePrice,
            reference: prescription.prescriptionNumber,
            reason: payload.notes ?? null,
            createdById: actorId,
          },
        });

        needed -= take;
      }

      const dispensedQuantity = item.dispensedQuantity + line.quantity;
      await tx.prescriptionItem.update({
        where: { id: item.id },
        data: {
          dispensedQuantity,
          status: dispensedQuantity >= item.quantity ? 'DISPENSED' : 'PARTIALLY_DISPENSED',
        },
      });
    }

    // Recompute the prescription-level status from its active items.
    const items = await tx.prescriptionItem.findMany({
      where: { prescriptionId, status: { not: 'CANCELLED' } },
      select: { status: true },
    });
    const active = items.length;
    const fullyDispensed = items.filter((item) => item.status === 'DISPENSED').length;
    const started = items.some((item) => item.status !== 'PENDING');
    const nextStatus =
      active > 0 && fullyDispensed === active ? 'DISPENSED' : started ? 'PARTIALLY_DISPENSED' : 'PENDING';

    await tx.prescription.update({ where: { id: prescriptionId }, data: { status: nextStatus } });
    return nextStatus;
  });

  await writeAudit({
    userId: actorId,
    action: 'prescription.dispense',
    entity: 'Prescription',
    entityId: prescriptionId,
    summary: `Dispensed ${payload.items.length} line(s)`,
    after: { status },
  });

  return getPrescription(prescriptionId);
}
