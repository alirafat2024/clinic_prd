import { differenceInYears, differenceInMonths } from 'date-fns';
import type { Prisma } from '@prisma/client';
import type {
  DuplicateCheckInput,
  MergePatientsInput,
  PatientCreateInput,
  PatientListQuery,
  PatientUpdateInput,
} from '@clinic/shared';
import { writeAudit } from '../../lib/audit';
import { BadRequestError, ConflictError, NotFoundError } from '../../lib/errors';
import { nextSequenceNumber, SEQUENCE_KEYS } from '../../lib/numbers';
import { buildOrderBy, paginate, skipTake } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { getClinicSettings } from '../../lib/settings';
import { parseClinicDate } from '../../lib/time';

interface PatientRow {
  id: string;
  mrn: string;
  firstName: string;
  lastName: string;
  fatherName: string | null;
  gender: string;
  dateOfBirth: Date | null;
  approximateAge: number | null;
  ageUnit: string;
  phone: string | null;
  isActive: boolean;
  createdAt: Date;
}

function computeAge(
  dateOfBirth: Date | null,
  approximateAge: number | null,
  ageUnit: string,
): { value: number | null; unit: string } {
  if (dateOfBirth) {
    const now = new Date();
    if (ageUnit === 'MONTHS') {
      return { value: Math.max(0, differenceInMonths(now, dateOfBirth)), unit: 'MONTHS' };
    }
    return { value: Math.max(0, differenceInYears(now, dateOfBirth)), unit: 'YEARS' };
  }
  return { value: approximateAge, unit: ageUnit };
}

function serializePatient(patient: PatientRow, lastVisitAt: Date | null = null) {
  const age = computeAge(patient.dateOfBirth, patient.approximateAge, patient.ageUnit);
  return {
    id: patient.id,
    mrn: patient.mrn,
    firstName: patient.firstName,
    lastName: patient.lastName,
    fatherName: patient.fatherName,
    gender: patient.gender,
    dateOfBirth: patient.dateOfBirth,
    approximateAge: patient.approximateAge,
    ageUnit: patient.ageUnit,
    computedAge: age.value,
    computedAgeUnit: age.unit,
    phone: patient.phone,
    isActive: patient.isActive,
    createdAt: patient.createdAt,
    lastVisitAt,
  };
}

export async function listPatients(query: PatientListQuery) {
  const where: Prisma.PatientWhereInput = {};
  if (query.search) {
    where.OR = [
      { mrn: { contains: query.search, mode: 'insensitive' } },
      { firstName: { contains: query.search, mode: 'insensitive' } },
      { lastName: { contains: query.search, mode: 'insensitive' } },
      { phone: { contains: query.search, mode: 'insensitive' } },
    ];
  }
  if (query.gender) where.gender = query.gender;
  if (query.isActive !== undefined) where.isActive = query.isActive;

  const orderBy = buildOrderBy(
    query.sortBy,
    query.sortDir,
    { mrn: 'mrn', firstName: 'firstName', lastName: 'lastName', createdAt: 'createdAt' },
    { createdAt: 'desc' },
  );

  const [rows, total] = await prisma.$transaction([
    prisma.patient.findMany({
      where,
      orderBy,
      ...skipTake(query.page, query.pageSize),
      include: {
        visits: { select: { checkedInAt: true }, orderBy: { checkedInAt: 'desc' }, take: 1 },
      },
    }),
    prisma.patient.count({ where }),
  ]);

  const items = rows.map((row) => serializePatient(row, row.visits[0]?.checkedInAt ?? null));
  return paginate(items, total, query.page, query.pageSize);
}

export async function getPatient(id: string) {
  const patient = await prisma.patient.findUnique({
    where: { id },
    include: {
      allergies: { orderBy: { createdAt: 'desc' } },
      mergedInto: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      _count: {
        select: { visits: true, prescriptions: true, labRequests: true, bills: true, documents: true },
      },
      visits: { select: { checkedInAt: true }, orderBy: { checkedInAt: 'desc' }, take: 1 },
    },
  });
  if (!patient) throw new NotFoundError('Patient not found');

  return {
    ...serializePatient(patient, patient.visits[0]?.checkedInAt ?? null),
    fatherName: patient.fatherName,
    alternatePhone: patient.alternatePhone,
    address: patient.address,
    emergencyContactName: patient.emergencyContactName,
    emergencyContactPhone: patient.emergencyContactPhone,
    notes: patient.notes,
    mergedInto: patient.mergedInto,
    allergies: patient.allergies,
    counts: patient._count,
  };
}

export async function createPatient(payload: PatientCreateInput, actorId: string) {
  const settings = await getClinicSettings();

  const patient = await prisma.$transaction(async (tx) => {
    const mrn = await nextSequenceNumber(
      tx,
      SEQUENCE_KEYS.patient,
      settings.patientPrefix || 'MRN',
    );
    return tx.patient.create({
      data: {
        mrn,
        firstName: payload.firstName,
        lastName: payload.lastName,
        fatherName: payload.fatherName ?? null,
        gender: payload.gender,
        dateOfBirth: payload.dateOfBirth ? parseClinicDate(payload.dateOfBirth) : null,
        approximateAge: payload.approximateAge ?? null,
        ageUnit: payload.ageUnit,
        phone: payload.phone ?? null,
        alternatePhone: payload.alternatePhone ?? null,
        address: payload.address ?? null,
        emergencyContactName: payload.emergencyContactName ?? null,
        emergencyContactPhone: payload.emergencyContactPhone ?? null,
        notes: payload.notes ?? null,
        createdById: actorId,
        ...(payload.allergies?.length
          ? {
              allergies: {
                create: payload.allergies.map((allergy) => ({
                  allergen: allergy.allergen,
                  reaction: allergy.reaction ?? null,
                  severity: allergy.severity,
                  recordedById: actorId,
                })),
              },
            }
          : {}),
      },
      include: { allergies: true },
    });
  });

  await writeAudit({
    userId: actorId,
    action: 'patient.create',
    entity: 'Patient',
    entityId: patient.id,
    summary: `Registered patient ${patient.mrn}`,
    after: { mrn: patient.mrn, firstName: patient.firstName, lastName: patient.lastName },
  });

  return getPatient(patient.id);
}

export async function updatePatient(id: string, payload: PatientUpdateInput, actorId: string) {
  const before = await prisma.patient.findUnique({ where: { id } });
  if (!before) throw new NotFoundError('Patient not found');

  const updated = await prisma.patient.update({
    where: { id },
    data: {
      ...(payload.firstName !== undefined ? { firstName: payload.firstName } : {}),
      ...(payload.lastName !== undefined ? { lastName: payload.lastName } : {}),
      ...(payload.fatherName !== undefined ? { fatherName: payload.fatherName ?? null } : {}),
      ...(payload.gender !== undefined ? { gender: payload.gender } : {}),
      ...(payload.dateOfBirth !== undefined
        ? { dateOfBirth: payload.dateOfBirth ? parseClinicDate(payload.dateOfBirth) : null }
        : {}),
      ...(payload.approximateAge !== undefined ? { approximateAge: payload.approximateAge } : {}),
      ...(payload.ageUnit !== undefined ? { ageUnit: payload.ageUnit } : {}),
      ...(payload.phone !== undefined ? { phone: payload.phone ?? null } : {}),
      ...(payload.alternatePhone !== undefined ? { alternatePhone: payload.alternatePhone ?? null } : {}),
      ...(payload.address !== undefined ? { address: payload.address ?? null } : {}),
      ...(payload.emergencyContactName !== undefined
        ? { emergencyContactName: payload.emergencyContactName ?? null }
        : {}),
      ...(payload.emergencyContactPhone !== undefined
        ? { emergencyContactPhone: payload.emergencyContactPhone ?? null }
        : {}),
      ...(payload.notes !== undefined ? { notes: payload.notes ?? null } : {}),
      ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
    },
  });

  await writeAudit({
    userId: actorId,
    action: 'patient.update',
    entity: 'Patient',
    entityId: id,
    before: { firstName: before.firstName, lastName: before.lastName, phone: before.phone },
    after: { firstName: updated.firstName, lastName: updated.lastName, phone: updated.phone },
  });

  return getPatient(id);
}

export async function findDuplicates(payload: DuplicateCheckInput) {
  const filters: Prisma.PatientWhereInput[] = [];
  if (payload.phone) filters.push({ phone: payload.phone });
  filters.push({
    firstName: { equals: payload.firstName, mode: 'insensitive' },
    lastName: { equals: payload.lastName, mode: 'insensitive' },
  });
  if (payload.dateOfBirth) {
    filters.push({ dateOfBirth: parseClinicDate(payload.dateOfBirth) });
  }

  const candidates = await prisma.patient.findMany({
    where: {
      isActive: true,
      ...(payload.excludePatientId ? { NOT: { id: payload.excludePatientId } } : {}),
      OR: filters,
    },
    take: 10,
    orderBy: { createdAt: 'desc' },
  });

  return candidates.map((candidate) => {
    const reasons: string[] = [];
    if (payload.phone && candidate.phone === payload.phone) reasons.push('Same phone number');
    if (
      candidate.firstName.toLowerCase() === payload.firstName.toLowerCase() &&
      candidate.lastName.toLowerCase() === payload.lastName.toLowerCase()
    ) {
      reasons.push('Same full name');
    }
    if (payload.dateOfBirth && candidate.dateOfBirth) {
      if (candidate.dateOfBirth.toISOString().slice(0, 10) === parseClinicDate(payload.dateOfBirth).toISOString().slice(0, 10)) {
        reasons.push('Same date of birth');
      }
    }
    return { ...serializePatient(candidate), matchReasons: reasons };
  });
}

export async function mergePatients(payload: MergePatientsInput, actorId: string) {
  const { sourcePatientId, targetPatientId, reason } = payload;
  if (sourcePatientId === targetPatientId) {
    throw new BadRequestError('A patient cannot be merged into itself');
  }

  const [source, target] = await Promise.all([
    prisma.patient.findUnique({ where: { id: sourcePatientId }, include: { allergies: true } }),
    prisma.patient.findUnique({ where: { id: targetPatientId } }),
  ]);
  if (!source || !target) throw new NotFoundError('Patient not found');
  if (source.mergedIntoId) throw new ConflictError('This patient has already been merged');
  if (target.mergedIntoId) throw new ConflictError('The target patient has already been merged');

  const mergeLogId = await prisma.$transaction(async (tx) => {
    const snapshot = JSON.parse(JSON.stringify(source)) as Prisma.InputJsonValue;

    // Move allergies, skipping ones the target already has.
    const targetAllergens = new Set(
      (
        await tx.patientAllergy.findMany({
          where: { patientId: targetPatientId },
          select: { allergen: true },
        })
      ).map((allergy) => allergy.allergen.toLowerCase()),
    );
    const moveableAllergyIds = source.allergies
      .filter((allergy) => !targetAllergens.has(allergy.allergen.toLowerCase()))
      .map((allergy) => allergy.id);

    if (moveableAllergyIds.length > 0) {
      await tx.patientAllergy.updateMany({
        where: { id: { in: moveableAllergyIds } },
        data: { patientId: targetPatientId },
      });
    }
    await tx.patientAllergy.deleteMany({ where: { patientId: sourcePatientId } });

    // Reassign every record that references the source patient.
    await Promise.all([
      tx.appointment.updateMany({ where: { patientId: sourcePatientId }, data: { patientId: targetPatientId } }),
      tx.visit.updateMany({ where: { patientId: sourcePatientId }, data: { patientId: targetPatientId } }),
      tx.examination.updateMany({ where: { patientId: sourcePatientId }, data: { patientId: targetPatientId } }),
      tx.prescription.updateMany({ where: { patientId: sourcePatientId }, data: { patientId: targetPatientId } }),
      tx.labRequest.updateMany({ where: { patientId: sourcePatientId }, data: { patientId: targetPatientId } }),
      tx.bill.updateMany({ where: { patientId: sourcePatientId }, data: { patientId: targetPatientId } }),
      tx.payment.updateMany({ where: { patientId: sourcePatientId }, data: { patientId: targetPatientId } }),
      tx.vitalSign.updateMany({ where: { patientId: sourcePatientId }, data: { patientId: targetPatientId } }),
      tx.document.updateMany({ where: { patientId: sourcePatientId }, data: { patientId: targetPatientId } }),
    ]);

    const log = await tx.patientMergeLog.create({
      data: {
        sourcePatientId,
        targetPatientId,
        reason,
        performedById: actorId,
        requestedById: actorId,
        snapshot,
      },
    });

    await tx.patient.update({
      where: { id: sourcePatientId },
      data: { isActive: false, mergedIntoId: targetPatientId, mergedAt: new Date() },
    });

    return log.id;
  });

  await writeAudit({
    userId: actorId,
    action: 'patient.merge',
    entity: 'Patient',
    entityId: targetPatientId,
    summary: `Merged ${source.mrn} into ${target.mrn}`,
    before: { sourceMrn: source.mrn },
    after: { targetMrn: target.mrn, reason },
  });

  return { success: true, mergeLogId };
}

export async function listMergeHistory(patientId: string) {
  return prisma.patientMergeLog.findMany({
    where: { OR: [{ sourcePatientId: patientId }, { targetPatientId: patientId }] },
    orderBy: { createdAt: 'desc' },
  });
}

export async function addAllergy(
  patientId: string,
  payload: { allergen: string; reaction?: string; severity: string },
  actorId: string,
) {
  const patient = await prisma.patient.findUnique({ where: { id: patientId } });
  if (!patient) throw new NotFoundError('Patient not found');

  const allergy = await prisma.patientAllergy.create({
    data: {
      patientId,
      allergen: payload.allergen,
      reaction: payload.reaction ?? null,
      severity: payload.severity as never,
      recordedById: actorId,
    },
  });

  await writeAudit({
    userId: actorId,
    action: 'patient.allergy.create',
    entity: 'PatientAllergy',
    entityId: allergy.id,
    summary: `Recorded allergy for ${patient.mrn}`,
    after: { allergen: allergy.allergen, severity: allergy.severity },
  });

  return allergy;
}

export async function removeAllergy(patientId: string, allergyId: string, actorId: string) {
  const allergy = await prisma.patientAllergy.findFirst({ where: { id: allergyId, patientId } });
  if (!allergy) throw new NotFoundError('Allergy record not found');

  await prisma.patientAllergy.delete({ where: { id: allergyId } });
  await writeAudit({
    userId: actorId,
    action: 'patient.allergy.delete',
    entity: 'PatientAllergy',
    entityId: allergyId,
    summary: `Removed allergy ${allergy.allergen}`,
  });
  return { success: true };
}

/** Aggregated clinical and financial timeline for a patient chart. */
export async function getPatientHistory(patientId: string) {
  const patient = await prisma.patient.findUnique({ where: { id: patientId } });
  if (!patient) throw new NotFoundError('Patient not found');

  const [visits, prescriptions, labRequests, bills] = await Promise.all([
    prisma.visit.findMany({
      where: { patientId },
      orderBy: { checkedInAt: 'desc' },
      take: 50,
      include: {
        doctor: { select: { id: true, fullName: true } },
        _count: { select: { examinations: true, prescriptions: true, labRequests: true } },
      },
    }),
    prisma.prescription.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        doctor: { select: { id: true, fullName: true } },
        items: true,
      },
    }),
    prisma.labRequest.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        items: {
          include: { labTest: { select: { name: true, unit: true } } },
        },
      },
    }),
    prisma.bill.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { payments: { orderBy: { paidAt: 'desc' } } },
    }),
  ]);

  return { patientId, visits, prescriptions, labRequests, bills };
}
