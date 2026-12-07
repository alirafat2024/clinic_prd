import type { Prisma } from '@prisma/client';
import type {
  LabRequestCreateInput,
  LabRequestListQuery,
  LabResultInput,
  LabTestCreateInput,
  LabTestListQuery,
  LabTestUpdateInput,
} from '@clinic/shared';
import { writeAudit } from '../../lib/audit';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors';
import { nextSequenceNumber, SEQUENCE_KEYS } from '../../lib/numbers';
import { buildOrderBy, paginate, skipTake } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { getClinicSettings } from '../../lib/settings';
import { parseClinicDate } from '../../lib/time';

// ---------------------------------------------------------------------------
// Test catalog
// ---------------------------------------------------------------------------

export async function listLabTests(query: LabTestListQuery) {
  const where: Prisma.LaboratoryTestWhereInput = {};
  if (query.isActive !== undefined) where.isActive = query.isActive;
  if (query.category) where.category = query.category;
  if (query.search) {
    where.OR = [
      { code: { contains: query.search, mode: 'insensitive' } },
      { name: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const orderBy = buildOrderBy(
    query.sortBy,
    query.sortDir,
    { name: 'name', price: 'price', code: 'code' },
    { name: 'asc' },
  );

  const [rows, total] = await prisma.$transaction([
    prisma.laboratoryTest.findMany({ where, orderBy, ...skipTake(query.page, query.pageSize) }),
    prisma.laboratoryTest.count({ where }),
  ]);

  return paginate(rows, total, query.page, query.pageSize);
}

export async function createLabTest(payload: LabTestCreateInput, actorId: string) {
  const test = await prisma.laboratoryTest.create({
    data: {
      code: payload.code,
      name: payload.name,
      category: payload.category ?? null,
      price: payload.price,
      unit: payload.unit ?? null,
      referenceRange: payload.referenceRange ?? null,
      specimenType: payload.specimenType ?? null,
      turnaroundHours: payload.turnaroundHours ?? null,
      isActive: payload.isActive,
    },
  });
  await writeAudit({
    userId: actorId,
    action: 'labtest.create',
    entity: 'LaboratoryTest',
    entityId: test.id,
    summary: `Created lab test ${test.code}`,
  });
  return test;
}

export async function updateLabTest(id: string, payload: LabTestUpdateInput, actorId: string) {
  const existing = await prisma.laboratoryTest.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError('Laboratory test not found');

  const test = await prisma.laboratoryTest.update({
    where: { id },
    data: {
      ...(payload.code !== undefined ? { code: payload.code } : {}),
      ...(payload.name !== undefined ? { name: payload.name } : {}),
      ...(payload.category !== undefined ? { category: payload.category ?? null } : {}),
      ...(payload.price !== undefined ? { price: payload.price } : {}),
      ...(payload.unit !== undefined ? { unit: payload.unit ?? null } : {}),
      ...(payload.referenceRange !== undefined ? { referenceRange: payload.referenceRange ?? null } : {}),
      ...(payload.specimenType !== undefined ? { specimenType: payload.specimenType ?? null } : {}),
      ...(payload.turnaroundHours !== undefined ? { turnaroundHours: payload.turnaroundHours ?? null } : {}),
      ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
    },
  });
  await writeAudit({
    userId: actorId,
    action: 'labtest.update',
    entity: 'LaboratoryTest',
    entityId: id,
    summary: `Updated lab test ${test.code}`,
  });
  return test;
}

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

const requestDetailInclude = {
  patient: {
    select: { id: true, mrn: true, firstName: true, lastName: true, gender: true, approximateAge: true, ageUnit: true },
  },
  doctor: { select: { id: true, fullName: true } },
  visit: { select: { id: true, visitNumber: true, status: true } },
  items: {
    orderBy: { createdAt: 'asc' },
    include: {
      labTest: { select: { id: true, code: true, name: true, unit: true, referenceRange: true, specimenType: true } },
      collectedBy: { select: { id: true, fullName: true } },
      resultedBy: { select: { id: true, fullName: true } },
      approvedBy: { select: { id: true, fullName: true } },
      rejectedBy: { select: { id: true, fullName: true } },
      versions: {
        orderBy: { version: 'desc' },
        include: { author: { select: { id: true, fullName: true } } },
      },
    },
  },
} satisfies Prisma.LabRequestInclude;

export async function listLabRequests(query: LabRequestListQuery) {
  const where: Prisma.LabRequestWhereInput = {};
  if (query.status) where.status = query.status;
  if (query.priority) where.priority = query.priority;
  if (query.patientId) where.patientId = query.patientId;
  if (query.date) {
    const start = parseClinicDate(query.date);
    where.createdAt = { gte: start, lte: new Date(start.getTime() + 24 * 60 * 60_000 - 1) };
  }
  if (query.search) {
    where.OR = [
      { requestNumber: { contains: query.search, mode: 'insensitive' } },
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
    prisma.labRequest.findMany({
      where,
      orderBy,
      ...skipTake(query.page, query.pageSize),
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        doctor: { select: { id: true, fullName: true } },
        items: {
          select: {
            id: true,
            status: true,
            sampleNumber: true,
            resultValue: true,
            resultUnit: true,
            resultNotes: true,
            referenceRange: true,
            isAbnormal: true,
            rejectionReason: true,
            labTest: { select: { id: true, name: true, unit: true, referenceRange: true } },
          },
        },
      },
    }),
    prisma.labRequest.count({ where }),
  ]);

  return paginate(rows, total, query.page, query.pageSize);
}

export async function getLabRequest(id: string) {
  const request = await prisma.labRequest.findUnique({ where: { id }, include: requestDetailInclude });
  if (!request) throw new NotFoundError('Lab request not found');
  return request;
}

export async function getLabReportPrintData(id: string) {
  const [request, settings] = await Promise.all([getLabRequest(id), getClinicSettings()]);
  return {
    request,
    clinic: {
      clinicName: settings.clinicName,
      address: settings.address,
      phone: settings.phone,
      email: settings.email,
      licenseNumber: settings.licenseNumber,
    },
  };
}

export async function createLabRequest(payload: LabRequestCreateInput, actorId: string, roleName: string) {
  const patient = await prisma.patient.findUnique({ where: { id: payload.patientId }, select: { id: true } });
  if (!patient) throw new NotFoundError('Patient not found');
  const visit = payload.visitId
    ? await prisma.visit.findUnique({ where: { id: payload.visitId }, select: { id: true, patientId: true, doctorId: true, status: true } })
    : null;
  if (payload.visitId && !visit) throw new NotFoundError('Visit not found');
  if (visit && visit.patientId !== payload.patientId) throw new BadRequestError('The visit does not belong to this patient');
  if (roleName === 'DOCTOR' && visit?.doctorId && visit.doctorId !== actorId) {
    throw new ForbiddenError('Only the assigned doctor can request tests for this visit');
  }
  if (visit && ['COMPLETED', 'CANCELLED'].includes(visit.status)) {
    throw new BadRequestError('Cannot request a laboratory test for a closed visit');
  }

  const testIds = payload.items.map((item) => item.labTestId);
  const tests = await prisma.laboratoryTest.findMany({ where: { id: { in: testIds }, isActive: true } });
  if (tests.length !== new Set(testIds).size) {
    throw new BadRequestError('One or more laboratory tests are invalid or inactive');
  }
  const byId = new Map(tests.map((test) => [test.id, test]));

  const settings = await getClinicSettings();

  const requestId = await prisma.$transaction(async (tx) => {
    const requestNumber = await nextSequenceNumber(
      tx,
      SEQUENCE_KEYS.labRequest,
      settings.labPrefix || 'LAB',
    );
    const request = await tx.labRequest.create({
      data: {
        requestNumber,
        patientId: payload.patientId,
        visitId: payload.visitId ?? null,
        doctorId: visit?.doctorId ?? (roleName === 'DOCTOR' ? actorId : payload.doctorId ?? null),
        priority: payload.priority,
        notes: payload.notes ?? null,
        requestedById: actorId,
        items: {
          create: payload.items.map((item) => {
            const test = byId.get(item.labTestId)!;
            return {
              labTestId: test.id,
              price: test.price,
              referenceRange: test.referenceRange,
              status: 'PENDING',
            };
          }),
        },
      },
    });
    return request.id;
  });

  await writeAudit({
    userId: actorId,
    action: 'lab.request.create',
    entity: 'LabRequest',
    entityId: requestId,
    summary: `Lab request with ${payload.items.length} test(s)`,
  });

  return getLabRequest(requestId);
}

/** Recomputes the parent request status from its items. Called inside a tx. */
async function recomputeRequestStatus(tx: Prisma.TransactionClient, labRequestId: string) {
  const items = await tx.labRequestItem.findMany({
    where: { labRequestId },
    select: { status: true },
  });
  const active = items.filter((item) => item.status !== 'CANCELLED');
  let status: 'PENDING' | 'PARTIALLY_COMPLETED' | 'COMPLETED' | 'CANCELLED' = 'PENDING';
  if (active.length === 0) {
    status = 'CANCELLED';
  } else if (active.every((item) => item.status === 'APPROVED')) {
    status = 'COMPLETED';
  } else if (active.some((item) => item.status !== 'PENDING')) {
    status = 'PARTIALLY_COMPLETED';
  }
  await tx.labRequest.update({ where: { id: labRequestId }, data: { status } });
}

export async function collectSamples(itemIds: string[], actorId: string, sampleNumber?: string) {
  const items = await prisma.labRequestItem.findMany({
    where: { id: { in: itemIds } },
    select: { id: true, status: true, labRequestId: true },
  });
  if (items.length !== new Set(itemIds).size) throw new NotFoundError('One or more lab items not found');
  if (items.some((item) => item.status !== 'PENDING')) {
    throw new BadRequestError('Only pending items can be marked as collected');
  }

  const requestIds = new Set(items.map((item) => item.labRequestId));

  await prisma.$transaction(async (tx) => {
    let index = 0;
    for (const item of items) {
      index += 1;
      const generated =
        sampleNumber !== undefined
          ? `${sampleNumber}-${String(index).padStart(3, '0')}`
          : await nextSequenceNumber(tx, SEQUENCE_KEYS.labSample, 'SMP', 6);
      await tx.labRequestItem.update({
        where: { id: item.id },
        data: {
          status: 'COLLECTED',
          sampleNumber: generated,
          sampleCollectedAt: new Date(),
          collectedById: actorId,
        },
      });
    }
    for (const requestId of requestIds) {
      await recomputeRequestStatus(tx, requestId);
    }
  });

  await writeAudit({
    userId: actorId,
    action: 'lab.items.collect',
    entity: 'LabRequestItem',
    summary: `Collected ${items.length} sample(s)`,
    after: { itemIds },
  });

  return { collected: items.length, requestIds: [...requestIds] };
}

export async function startLabItem(itemId: string, actorId: string) {
  const item = await prisma.labRequestItem.findUnique({ where: { id: itemId } });
  if (!item) throw new NotFoundError('Lab item not found');
  if (item.status !== 'COLLECTED') throw new BadRequestError('Only a received sample can be started');
  await prisma.$transaction(async (tx) => {
    await tx.labRequestItem.update({ where: { id: itemId }, data: { status: 'IN_PROGRESS' } });
    await recomputeRequestStatus(tx, item.labRequestId);
  });
  await writeAudit({ userId: actorId, action: 'lab.item.start', entity: 'LabRequestItem', entityId: itemId });
  return getLabRequest(item.labRequestId);
}

export async function enterLabResult(itemId: string, payload: LabResultInput, actorId: string) {
  const item = await prisma.labRequestItem.findUnique({
    where: { id: itemId },
    include: { labTest: { select: { unit: true, referenceRange: true } } },
  });
  if (!item) throw new NotFoundError('Lab item not found');
  if (item.status === 'CANCELLED') throw new BadRequestError('Cannot record a result for a cancelled item');
  if (item.status === 'PENDING') throw new BadRequestError('Collect the sample before recording a result');

  const nextVersion = item.version + 1;

  await prisma.$transaction(async (tx) => {
    await tx.labRequestItem.update({
      where: { id: itemId },
      data: {
        resultValue: payload.resultValue,
        resultUnit: payload.resultUnit ?? item.labTest.unit ?? null,
        referenceRange: item.labTest.referenceRange ?? null,
        resultNotes: payload.resultNotes ?? null,
        isAbnormal: payload.isAbnormal,
        status: 'COMPLETED',
        resultedById: actorId,
        resultedAt: new Date(),
        version: nextVersion,
        // A new result invalidates any previous approval.
        approvedById: null,
        approvedAt: null,
      },
    });
    await tx.labResultVersion.create({
      data: {
        labRequestItemId: itemId,
        version: nextVersion,
        resultValue: payload.resultValue,
        resultUnit: payload.resultUnit ?? item.labTest.unit ?? null,
        resultNotes: payload.resultNotes ?? null,
        authorId: actorId,
      },
    });
    await recomputeRequestStatus(tx, item.labRequestId);
  });

  await writeAudit({
    userId: actorId,
    action: 'lab.item.result',
    entity: 'LabRequestItem',
    entityId: itemId,
    summary: `Recorded result (v${nextVersion})`,
    after: { resultValue: payload.resultValue, isAbnormal: payload.isAbnormal },
  });

  return getLabRequest(item.labRequestId);
}

export async function rejectLabItem(itemId: string, reason: string, actorId: string) {
  const item = await prisma.labRequestItem.findUnique({ where: { id: itemId } });
  if (!item) throw new NotFoundError('Lab item not found');
  if (item.status === 'APPROVED' || item.status === 'CANCELLED' || item.status === 'REJECTED') {
    throw new ConflictError('This laboratory item can no longer be rejected');
  }
  await prisma.$transaction(async (tx) => {
    await tx.labRequestItem.update({
      where: { id: itemId },
      data: { status: 'REJECTED', rejectionReason: reason, rejectedAt: new Date(), rejectedById: actorId },
    });
    await recomputeRequestStatus(tx, item.labRequestId);
  });
  await writeAudit({
    userId: actorId,
    action: 'lab.item.reject',
    entity: 'LabRequestItem',
    entityId: itemId,
    after: { reason },
  });
  return getLabRequest(item.labRequestId);
}

export async function approveLabItem(itemId: string, actorId: string) {
  const item = await prisma.labRequestItem.findUnique({ where: { id: itemId } });
  if (!item) throw new NotFoundError('Lab item not found');
  if (item.status !== 'COMPLETED') {
    throw new BadRequestError('Only a completed result can be approved');
  }

  await prisma.$transaction(async (tx) => {
    await tx.labRequestItem.update({
      where: { id: itemId },
      data: { status: 'APPROVED', approvedById: actorId, approvedAt: new Date() },
    });
    await recomputeRequestStatus(tx, item.labRequestId);
  });

  await writeAudit({
    userId: actorId,
    action: 'lab.item.approve',
    entity: 'LabRequestItem',
    entityId: itemId,
    summary: 'Approved lab result',
  });

  return getLabRequest(item.labRequestId);
}

export async function cancelLabRequest(id: string, reason: string, actorId: string) {
  const request = await prisma.labRequest.findUnique({ where: { id } });
  if (!request) throw new NotFoundError('Lab request not found');
  if (request.status === 'COMPLETED') throw new BadRequestError('A completed lab request cannot be cancelled');

  await prisma.$transaction(async (tx) => {
    await tx.labRequestItem.updateMany({
      where: { labRequestId: id, status: { notIn: ['APPROVED', 'CANCELLED'] } },
      data: { status: 'CANCELLED' },
    });
    await tx.labRequest.update({ where: { id }, data: { status: 'CANCELLED', notes: reason } });
  });

  await writeAudit({
    userId: actorId,
    action: 'lab.request.cancel',
    entity: 'LabRequest',
    entityId: id,
    summary: 'Cancelled lab request',
    after: { reason },
  });

  return getLabRequest(id);
}
