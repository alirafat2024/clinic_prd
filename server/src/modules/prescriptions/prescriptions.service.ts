import type { Prisma } from '@prisma/client';
import type { PrescriptionAmendInput, PrescriptionCreateInput, PrescriptionListQuery } from '@clinic/shared';
import { writeAudit } from '../../lib/audit';
import { BadRequestError, ForbiddenError, NotFoundError, ValidationError } from '../../lib/errors';
import { nextSequenceNumber, SEQUENCE_KEYS } from '../../lib/numbers';
import { buildOrderBy, paginate, skipTake } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { getClinicSettings } from '../../lib/settings';

const detailInclude = {
  patient: {
    select: { id: true, mrn: true, firstName: true, lastName: true, gender: true, approximateAge: true, ageUnit: true },
  },
  doctor: { select: { id: true, fullName: true } },
  cancelledBy: { select: { id: true, fullName: true } },
  visit: { select: { id: true, visitNumber: true, status: true, checkedInAt: true } },
  items: {
    orderBy: { createdAt: 'asc' },
    include: {
      medicine: { select: { id: true, code: true, genericName: true, brandName: true, strength: true, form: true } },
      dispenseLogs: { orderBy: { dispensedAt: 'desc' }, select: { id: true, quantity: true, dispensedAt: true } },
    },
  },
  amendments: {
    orderBy: { version: 'desc' },
    include: { author: { select: { id: true, fullName: true } } },
  },
} satisfies Prisma.PrescriptionInclude;

export async function listPrescriptions(query: PrescriptionListQuery) {
  const where: Prisma.PrescriptionWhereInput = {};
  if (query.status) where.status = query.status;
  if (query.patientId) where.patientId = query.patientId;
  if (query.doctorId) where.doctorId = query.doctorId;
  if (query.search) {
    where.OR = [
      { prescriptionNumber: { contains: query.search, mode: 'insensitive' } },
      { patient: { mrn: { contains: query.search, mode: 'insensitive' } } },
      { patient: { firstName: { contains: query.search, mode: 'insensitive' } } },
      { patient: { lastName: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const orderBy = buildOrderBy(
    query.sortBy,
    query.sortDir,
    { createdAt: 'createdAt' },
    { createdAt: 'desc' },
  );

  const [rows, total] = await prisma.$transaction([
    prisma.prescription.findMany({
      where,
      orderBy,
      ...skipTake(query.page, query.pageSize),
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        doctor: { select: { id: true, fullName: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.prescription.count({ where }),
  ]);

  return paginate(rows, total, query.page, query.pageSize);
}

export async function getPrescription(id: string) {
  const prescription = await prisma.prescription.findUnique({ where: { id }, include: detailInclude });
  if (!prescription) throw new NotFoundError('Prescription not found');
  return prescription;
}

export async function getPrescriptionPrintData(id: string) {
  const [prescription, settings] = await Promise.all([getPrescription(id), getClinicSettings()]);
  return {
    prescription,
    clinic: {
      clinicName: settings.clinicName,
      address: settings.address,
      phone: settings.phone,
      email: settings.email,
      licenseNumber: settings.licenseNumber,
    },
  };
}

interface AllergyConflict {
  medicineId: string | null;
  medicineName: string;
  allergen: string;
  severity: string;
}

/** Matches prescribed medicines against the patient's recorded allergies. */
async function detectAllergyConflicts(
  patientId: string,
  items: PrescriptionCreateInput['items'],
): Promise<AllergyConflict[]> {
  const medicineIds = items.map((item) => item.medicineId).filter((id): id is string => Boolean(id));
  if (medicineIds.length === 0 && items.every((item) => !item.customMedicineName)) return [];

  const [allergies, medicines] = await Promise.all([
    prisma.patientAllergy.findMany({ where: { patientId }, select: { allergen: true, severity: true } }),
    medicineIds.length > 0
      ? prisma.medicine.findMany({
          where: { id: { in: medicineIds } },
          select: { id: true, genericName: true, brandName: true },
        })
      : Promise.resolve([]),
  ]);
  if (allergies.length === 0) return [];

  const byId = new Map(medicines.map((medicine) => [medicine.id, medicine]));
  const conflicts: AllergyConflict[] = [];

  for (const item of items) {
    if (!item.medicineId) continue;
    const medicine = item.medicineId ? byId.get(item.medicineId) : undefined;
    const medicineName = medicine?.brandName || medicine?.genericName || item.customMedicineName;
    if (!medicineName) continue;
    const haystack = `${medicine?.genericName ?? ''} ${medicine?.brandName ?? ''} ${item.customMedicineName ?? ''}`.toLowerCase();
    for (const allergy of allergies) {
      const needle = allergy.allergen.trim().toLowerCase();
      if (needle.length >= 3 && haystack.includes(needle)) {
        conflicts.push({
          medicineId: medicine?.id ?? null,
          medicineName,
          allergen: allergy.allergen,
          severity: allergy.severity,
        });
      }
    }
  }
  return conflicts;
}

export async function createPrescription(payload: PrescriptionCreateInput, actorId: string) {
  const visit = await prisma.visit.findUnique({ where: { id: payload.visitId } });
  if (!visit) throw new NotFoundError('Visit not found');
  if (visit.status === 'CANCELLED') throw new BadRequestError('Cannot prescribe for a cancelled visit');
  if (visit.status === 'COMPLETED') throw new BadRequestError('Cannot create a prescription for a completed visit');
  if (visit.doctorId && visit.doctorId !== actorId) {
    throw new ForbiddenError('Only the assigned doctor can prescribe for this visit');
  }

  const conflicts = await detectAllergyConflicts(visit.patientId, payload.items);
  if (conflicts.length > 0 && !payload.acknowledgeAllergies) {
    throw new ValidationError('Allergy conflict detected for one or more prescribed medicines', {
      conflicts,
      acknowledgeAllergies: true,
    });
  }

  const settings = await getClinicSettings();
  const doctorId = visit.doctorId ?? actorId;

  const prescriptionId = await prisma.$transaction(async (tx) => {
    const prescriptionNumber = await nextSequenceNumber(
      tx,
      SEQUENCE_KEYS.prescription,
      settings.prescriptionPrefix || 'RX',
    );

    const prescription = await tx.prescription.create({
      data: {
        prescriptionNumber,
        patientId: visit.patientId,
        visitId: visit.id,
        doctorId,
        notes: payload.notes ?? null,
        createdById: actorId,
        items: {
          create: payload.items.map((item) => ({
            medicineId: item.medicineId ?? null,
            customMedicineName: item.customMedicineName ?? null,
            form: item.form ?? null,
            strength: item.strength ?? null,
            dose: item.dose,
            route: item.route ?? null,
            frequency: item.frequency,
            durationDays: item.durationDays ?? null,
            quantity: item.quantity,
            instructions: item.instructions ?? null,
          })),
        },
      },
    });
    return prescription.id;
  });

  await writeAudit({
    userId: actorId,
    action: 'prescription.create',
    entity: 'Prescription',
    entityId: prescriptionId,
    summary: `Prescription with ${payload.items.length} item(s)`,
    after: { allergyConflictsAcknowledged: conflicts.length > 0 ? conflicts : undefined },
  });

  return getPrescription(prescriptionId);
}

export async function amendPrescription(id: string, payload: PrescriptionAmendInput, actorId: string, roleName: string) {
  const prescription = await prisma.prescription.findUnique({
    where: { id },
    include: { items: { include: { dispenseLogs: true } } },
  });
  if (!prescription) throw new NotFoundError('Prescription not found');
  if (roleName === 'DOCTOR' && prescription.doctorId !== actorId) {
    throw new ForbiddenError('Only the prescribing doctor can amend this prescription');
  }
  if (prescription.status === 'CANCELLED' || prescription.status === 'DISPENSED') {
    throw new BadRequestError('Cancelled or fully dispensed prescriptions cannot be amended');
  }
  if (prescription.items.some((item) => item.dispensedQuantity > 0 || item.dispenseLogs.length > 0)) {
    throw new BadRequestError('A prescription with dispensed medicine cannot be amended; issue a new prescription');
  }

  const conflicts = await detectAllergyConflicts(prescription.patientId, payload.items);
  if (conflicts.length > 0 && !payload.acknowledgeAllergies) {
    throw new ValidationError('Allergy conflict detected for one or more prescribed medicines', {
      conflicts,
      acknowledgeAllergies: true,
    });
  }

  await prisma.$transaction(async (tx) => {
    const previous = await tx.prescriptionAmendment.aggregate({
      where: { prescriptionId: id },
      _max: { version: true },
    });
    const version = (previous._max.version ?? 0) + 1;
    await tx.prescriptionAmendment.create({
      data: {
        prescriptionId: id,
        version,
        reason: payload.reason,
        authorId: actorId,
        snapshot: {
          prescriptionNumber: prescription.prescriptionNumber,
          status: prescription.status,
          notes: prescription.notes,
          items: prescription.items.map((item) => ({
            medicineId: item.medicineId,
            customMedicineName: item.customMedicineName,
            form: item.form,
            strength: item.strength,
            dose: item.dose,
            route: item.route,
            frequency: item.frequency,
            durationDays: item.durationDays,
            quantity: item.quantity,
            instructions: item.instructions,
          })),
        } as Prisma.InputJsonValue,
      },
    });

    await tx.prescriptionItem.updateMany({
      where: { prescriptionId: id, status: { not: 'CANCELLED' } },
      data: { status: 'CANCELLED' },
    });
    await tx.prescriptionItem.createMany({
      data: payload.items.map((item) => ({
        prescriptionId: id,
        medicineId: item.medicineId ?? null,
        customMedicineName: item.customMedicineName ?? null,
        form: item.form ?? null,
        strength: item.strength ?? null,
        dose: item.dose,
        route: item.route ?? null,
        frequency: item.frequency,
        durationDays: item.durationDays ?? null,
        quantity: item.quantity,
        instructions: item.instructions ?? null,
      })),
    });
    await tx.prescription.update({ where: { id }, data: { notes: payload.notes ?? null, status: 'PENDING' } });
  });

  await writeAudit({
    userId: actorId,
    action: 'prescription.amend',
    entity: 'Prescription',
    entityId: id,
    summary: 'Amended prescription; prior version retained',
    after: { reason: payload.reason, allergyConflictsAcknowledged: conflicts.length > 0 },
  });
  return getPrescription(id);
}

export async function cancelPrescription(id: string, reason: string, actorId: string) {
  const prescription = await prisma.prescription.findUnique({ where: { id } });
  if (!prescription) throw new NotFoundError('Prescription not found');
  if (prescription.status === 'DISPENSED') {
    throw new BadRequestError('A fully dispensed prescription cannot be cancelled');
  }
  if (prescription.status === 'CANCELLED') {
    throw new BadRequestError('This prescription is already cancelled');
  }

  await prisma.$transaction(async (tx) => {
    await tx.prescription.update({
      where: { id },
      data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledById: actorId, notes: reason },
    });
    await tx.prescriptionItem.updateMany({
      where: { prescriptionId: id, status: { in: ['PENDING', 'PARTIALLY_DISPENSED'] } },
      data: { status: 'CANCELLED' },
    });
  });

  await writeAudit({
    userId: actorId,
    action: 'prescription.cancel',
    entity: 'Prescription',
    entityId: id,
    summary: 'Cancelled prescription',
    after: { reason },
  });

  return getPrescription(id);
}
