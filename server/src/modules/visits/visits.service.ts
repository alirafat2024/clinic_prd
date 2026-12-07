import type { Prisma } from '@prisma/client';
import type { VisitStatus } from '@clinic/shared';
import { writeAudit } from '../../lib/audit';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors';
import { buildOrderBy, paginate, skipTake } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { clinicDayRange, parseClinicDate } from '../../lib/time';

export interface VisitListQuery {
  page: number;
  pageSize: number;
  search?: string;
  sortBy?: string;
  sortDir: 'asc' | 'desc';
  status?: VisitStatus;
  doctorId?: string;
  date?: string;
}

export async function listVisits(query: VisitListQuery) {
  const where: Prisma.VisitWhereInput = {};
  if (query.status) where.status = query.status;
  if (query.doctorId) where.doctorId = query.doctorId;

  if (query.date) {
    const start = parseClinicDate(query.date);
    where.checkedInAt = { gte: start, lte: new Date(start.getTime() + 24 * 60 * 60_000 - 1) };
  }
  if (query.search) {
    where.OR = [
      { visitNumber: { contains: query.search, mode: 'insensitive' } },
      { patient: { firstName: { contains: query.search, mode: 'insensitive' } } },
      { patient: { lastName: { contains: query.search, mode: 'insensitive' } } },
      { patient: { mrn: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const orderBy = buildOrderBy(
    query.sortBy,
    query.sortDir,
    { checkedInAt: 'checkedInAt' },
    { checkedInAt: 'desc' },
  );

  const [rows, total] = await prisma.$transaction([
    prisma.visit.findMany({
      where,
      orderBy,
      ...skipTake(query.page, query.pageSize),
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true, phone: true } },
        doctor: { select: { id: true, fullName: true } },
        _count: { select: { examinations: true, prescriptions: true, labRequests: true } },
      },
    }),
    prisma.visit.count({ where }),
  ]);

  return paginate(rows, total, query.page, query.pageSize);
}

/** Live reception queue for today, ordered so emergencies surface first. */
export async function getQueue(doctorId?: string) {
  const { start, end } = clinicDayRange();
  const visits = await prisma.visit.findMany({
    where: {
      checkedInAt: { gte: start, lte: end },
      status: { in: ['CHECKED_IN', 'WAITING', 'IN_EXAMINATION'] },
      ...(doctorId ? { doctorId } : {}),
    },
    include: {
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true, phone: true } },
      doctor: { select: { id: true, fullName: true } },
    },
  });

  const priorityRank: Record<string, number> = { EMERGENCY: 0, URGENT: 1, NORMAL: 2 };
  return visits.sort((a, b) => {
    const rank = (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2);
    if (rank !== 0) return rank;
    return a.checkedInAt.getTime() - b.checkedInAt.getTime();
  });
}

export async function getQueueSummary() {
  const { start, end } = clinicDayRange();
  const grouped = await prisma.visit.groupBy({
    by: ['status'],
    where: { checkedInAt: { gte: start, lte: end } },
    _count: { _all: true },
  });
  const summary = { CHECKED_IN: 0, WAITING: 0, IN_EXAMINATION: 0, COMPLETED: 0, CANCELLED: 0 } as Record<string, number>;
  for (const row of grouped) {
    summary[row.status] = row._count._all;
  }
  summary.waitingTotal = (summary.CHECKED_IN ?? 0) + (summary.WAITING ?? 0);
  return summary;
}

export async function getVisit(id: string, actorId?: string, roleName?: string) {
  const visit = await prisma.visit.findUnique({
    where: { id, ...(roleName === 'DOCTOR' ? { doctorId: actorId } : {}) },
    include: {
      patient: {
        include: { allergies: true },
      },
      doctor: { select: { id: true, fullName: true } },
      appointment: { select: { id: true, scheduledAt: true } },
      examinations: {
        orderBy: { createdAt: 'desc' },
        include: { diagnoses: true, addenda: true },
      },
      vitalSigns: { orderBy: { recordedAt: 'desc' } },
      prescriptions: {
        orderBy: { createdAt: 'desc' },
        include: {
          items: {
            include: {
              medicine: { select: { genericName: true, brandName: true, form: true, strength: true } },
            },
          },
          amendments: {
            orderBy: { version: 'desc' },
            include: { author: { select: { fullName: true } } },
          },
        },
      },
      labRequests: {
        orderBy: { createdAt: 'desc' },
        include: { items: { include: { labTest: true } } },
      },
      diagnosticServices: {
        orderBy: { createdAt: 'asc' },
        include: {
          service: { select: { id: true, code: true, name: true, category: true } },
          assignedTo: { select: { id: true, fullName: true } },
          documents: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true } },
          billItem: { select: { id: true } },
        },
      },
      bills: {
        orderBy: { createdAt: 'desc' },
        include: { items: true, payments: { orderBy: { paidAt: 'desc' } } },
      },
    },
  });
  if (!visit) throw new NotFoundError('Visit not found');
  return visit;
}

export async function recordVisitVitals(
  id: string,
  payload: {
    bloodPressure?: string;
    pulse?: number;
    temperatureC?: number;
    weightKg?: number;
    heightCm?: number;
    respiratoryRate?: number;
    oxygenSaturation?: number;
    painScore?: number;
    extra?: Record<string, string | number | boolean>;
  },
  actorId: string,
) {
  const visit = await prisma.visit.findUnique({ where: { id }, select: { id: true, patientId: true, visitNumber: true } });
  if (!visit) throw new NotFoundError('Visit not found');

  const vitalSign = await prisma.vitalSign.create({
    data: {
      patientId: visit.patientId,
      visitId: visit.id,
      bloodPressure: payload.bloodPressure ?? null,
      pulse: payload.pulse ?? null,
      temperatureC: payload.temperatureC ?? null,
      weightKg: payload.weightKg ?? null,
      heightCm: payload.heightCm ?? null,
      respiratoryRate: payload.respiratoryRate ?? null,
      oxygenSaturation: payload.oxygenSaturation ?? null,
      painScore: payload.painScore ?? null,
      extra: payload.extra === undefined ? undefined : (payload.extra as Prisma.InputJsonValue),
      recordedById: actorId,
    },
  });
  await writeAudit({
    userId: actorId,
    action: 'vitals.create',
    entity: 'VitalSign',
    entityId: vitalSign.id,
    summary: `Recorded vital signs for visit ${visit.visitNumber}`,
  });
  return vitalSign;
}

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  CHECKED_IN: ['WAITING', 'IN_EXAMINATION', 'CANCELLED'],
  WAITING: ['IN_EXAMINATION', 'CANCELLED'],
  IN_EXAMINATION: ['WAITING'],
  COMPLETED: [],
  CANCELLED: [],
};

export async function completeVisit(id: string, acknowledgePendingServices: boolean, actorId: string, roleName: string) {
  const visit = await prisma.visit.findUnique({
    where: { id },
    include: {
      examinations: { select: { status: true } },
      labRequests: {
        where: { status: { notIn: ['COMPLETED', 'CANCELLED'] } },
        select: {
          requestNumber: true,
          items: {
            where: { status: { notIn: ['APPROVED', 'CANCELLED'] } },
            select: { id: true, status: true, labTest: { select: { name: true } } },
          },
        },
      },
      diagnosticServices: {
        where: { status: { in: ['REQUESTED', 'SCHEDULED', 'IN_PROGRESS'] } },
        select: { id: true, serviceName: true, status: true },
      },
    },
  });
  if (!visit) throw new NotFoundError('Visit not found');
  if (roleName === 'DOCTOR' && visit.doctorId !== actorId) {
    throw new ForbiddenError('Only the assigned doctor can complete this visit');
  }
  if (visit.status === 'COMPLETED') throw new ConflictError('This visit is already completed');
  if (visit.status === 'CANCELLED') throw new BadRequestError('A cancelled visit cannot be completed');
  if (!visit.examinations.some((examination) => examination.status === 'FINALIZED' || examination.status === 'AMENDED')) {
    throw new BadRequestError('Finalize the examination before completing the visit');
  }

  const pendingLaboratory = visit.labRequests.flatMap((request) =>
    request.items.map((item) => ({
      requestNumber: request.requestNumber,
      test: item.labTest.name,
      status: item.status,
    })),
  );
  const pendingServices = visit.diagnosticServices.map((service) => ({
    id: service.id,
    name: service.serviceName,
    status: service.status,
  }));
  const pending = { laboratory: pendingLaboratory, diagnosticServices: pendingServices };
  if ((pendingLaboratory.length > 0 || pendingServices.length > 0) && !acknowledgePendingServices) {
    throw new ConflictError('This visit has pending services. Review and acknowledge them to complete the visit.', pending);
  }

  const completed = await prisma.$transaction(async (tx) => {
    const updated = await tx.visit.update({
      where: { id, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });
    if (visit.appointmentId) {
      await tx.appointment.updateMany({
        where: { id: visit.appointmentId, status: { notIn: ['CANCELLED', 'NO_SHOW'] } },
        data: { status: 'COMPLETED' },
      });
    }
    return updated;
  });
  await writeAudit({
    userId: actorId,
    action: 'visit.complete',
    entity: 'Visit',
    entityId: id,
    before: { status: visit.status },
    after: { status: 'COMPLETED', pendingServicesAcknowledged: acknowledgePendingServices, pending },
  });
  return { ...completed, pendingServices: pending };
}

export async function updateVisitStatus(
  id: string,
  status: VisitStatus,
  actorId: string,
  doctorId?: string,
) {
  const visit = await prisma.visit.findUnique({ where: { id } });
  if (!visit) throw new NotFoundError('Visit not found');

  const allowed = ALLOWED_TRANSITIONS[visit.status] ?? [];
  if (!allowed.includes(status)) {
    throw new BadRequestError(`Cannot change visit status from ${visit.status} to ${status}`);
  }

  const updated = await prisma.visit.update({
    where: { id },
    data: {
      status,
      ...(doctorId ? { doctorId } : {}),
      ...(status === 'IN_EXAMINATION' && !visit.startedAt ? { startedAt: new Date() } : {}),
      ...(status === 'COMPLETED' ? { completedAt: new Date() } : {}),
    },
  });

  await writeAudit({
    userId: actorId,
    action: 'visit.status',
    entity: 'Visit',
    entityId: id,
    before: { status: visit.status },
    after: { status, doctorId: doctorId ?? visit.doctorId },
  });

  return updated;
}
