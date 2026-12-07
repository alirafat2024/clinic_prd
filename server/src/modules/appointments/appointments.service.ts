import type { Prisma } from '@prisma/client';
import type { AppointmentCreateInput, AppointmentListQuery, VisitPriority } from '@clinic/shared';
import { writeAudit } from '../../lib/audit';
import { BadRequestError, ConflictError, NotFoundError } from '../../lib/errors';
import { buildOrderBy, paginate, skipTake } from '../../lib/pagination';
import { nextSequenceNumber, SEQUENCE_KEYS } from '../../lib/numbers';
import { prisma } from '../../lib/prisma';
import { parseClinicDate } from '../../lib/time';
import * as patientsService from '../patients/patients.service';

const BLOCKING_STATUSES = ['BOOKED', 'ARRIVED', 'WAITING', 'IN_EXAMINATION'] as const;

/**
 * Prevents double-booking a doctor. Overlap is evaluated in application code so
 * appointments with different durations are compared correctly.
 */
async function assertNoDoctorOverlap(
  doctorId: string | null | undefined,
  start: Date,
  durationMinutes: number,
  excludeAppointmentId?: string,
): Promise<void> {
  if (!doctorId) return;
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  const windowStart = new Date(start.getTime() - 8 * 60 * 60_000);

  const candidates = await prisma.appointment.findMany({
    where: {
      doctorId,
      status: { in: [...BLOCKING_STATUSES] },
      scheduledAt: { gte: windowStart, lt: end },
      ...(excludeAppointmentId ? { NOT: { id: excludeAppointmentId } } : {}),
    },
    select: { id: true, scheduledAt: true, durationMinutes: true },
  });

  const clash = candidates.find((candidate) => {
    const candidateStart = candidate.scheduledAt.getTime();
    const candidateEnd = candidateStart + candidate.durationMinutes * 60_000;
    return candidateStart < end.getTime() && start.getTime() < candidateEnd;
  });

  if (clash) {
    throw new ConflictError('The doctor already has an appointment that overlaps this time slot');
  }
}

export async function listAppointments(query: AppointmentListQuery) {
  const where: Prisma.AppointmentWhereInput = {};
  if (query.status) where.status = query.status;
  if (query.doctorId) where.doctorId = query.doctorId;
  if (query.patientId) where.patientId = query.patientId;

  if (query.date) {
    const dayStart = parseClinicDate(query.date);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60_000 - 1);
    where.scheduledAt = { gte: dayStart, lte: dayEnd };
  } else if (query.from || query.to) {
    where.scheduledAt = {
      ...(query.from ? { gte: parseClinicDate(query.from) } : {}),
      ...(query.to ? { lte: new Date(parseClinicDate(query.to).getTime() + 24 * 60 * 60_000 - 1) } : {}),
    };
  }

  if (query.search) {
    where.OR = [
      { patient: { firstName: { contains: query.search, mode: 'insensitive' } } },
      { patient: { lastName: { contains: query.search, mode: 'insensitive' } } },
      { patient: { mrn: { contains: query.search, mode: 'insensitive' } } },
      { reason: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const orderBy = buildOrderBy(
    query.sortBy,
    query.sortDir,
    { scheduledAt: 'scheduledAt', createdAt: 'createdAt' },
    { scheduledAt: 'desc' },
  );

  const [rows, total] = await prisma.$transaction([
    prisma.appointment.findMany({
      where,
      orderBy,
      ...skipTake(query.page, query.pageSize),
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true, phone: true } },
        doctor: { select: { id: true, fullName: true } },
      },
    }),
    prisma.appointment.count({ where }),
  ]);

  return paginate(rows, total, query.page, query.pageSize);
}

export async function getAppointment(id: string) {
  const appointment = await prisma.appointment.findUnique({
    where: { id },
    include: {
      patient: true,
      doctor: { select: { id: true, fullName: true } },
      visits: { select: { id: true, visitNumber: true, status: true } },
    },
  });
  if (!appointment) throw new NotFoundError('Appointment not found');
  return appointment;
}

export async function createAppointment(payload: AppointmentCreateInput, actorId: string) {
  const scheduledAt = parseClinicDate(payload.scheduledAt);

  let patientId = payload.patientId ?? null;
  if (!patientId && payload.newPatient) {
    const created = await patientsService.createPatient(payload.newPatient, actorId);
    patientId = created.id;
  }
  if (!patientId) throw new BadRequestError('A patient is required');

  await assertNoDoctorOverlap(payload.doctorId ?? null, scheduledAt, payload.durationMinutes);

  const appointment = await prisma.appointment.create({
    data: {
      patientId,
      doctorId: payload.doctorId ?? null,
      scheduledAt,
      durationMinutes: payload.durationMinutes,
      reason: payload.reason ?? null,
      notes: payload.notes ?? null,
      isEmergency: payload.isEmergency,
      createdById: actorId,
    },
    include: {
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      doctor: { select: { id: true, fullName: true } },
    },
  });

  await writeAudit({
    userId: actorId,
    action: 'appointment.create',
    entity: 'Appointment',
    entityId: appointment.id,
    summary: `Booked appointment for ${appointment.patient.mrn} at ${scheduledAt.toISOString()}`,
    after: { patientId, doctorId: payload.doctorId, scheduledAt: scheduledAt.toISOString() },
  });

  return appointment;
}

export async function rescheduleAppointment(
  id: string,
  payload: { scheduledAt: string; durationMinutes?: number; doctorId?: string; reason?: string },
  actorId: string,
) {
  const existing = await prisma.appointment.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError('Appointment not found');
  if (existing.status === 'COMPLETED' || existing.status === 'CANCELLED') {
    throw new BadRequestError('Completed or cancelled appointments cannot be rescheduled');
  }

  const scheduledAt = parseClinicDate(payload.scheduledAt);
  const duration = payload.durationMinutes ?? existing.durationMinutes;
  const doctorId = payload.doctorId ?? existing.doctorId;

  await assertNoDoctorOverlap(doctorId, scheduledAt, duration, id);

  const updated = await prisma.appointment.update({
    where: { id },
    data: {
      scheduledAt,
      durationMinutes: duration,
      doctorId,
      status: 'BOOKED',
      checkedInAt: null,
      notes: payload.reason ?? existing.notes,
    },
    include: {
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      doctor: { select: { id: true, fullName: true } },
    },
  });

  await writeAudit({
    userId: actorId,
    action: 'appointment.reschedule',
    entity: 'Appointment',
    entityId: id,
    before: { scheduledAt: existing.scheduledAt.toISOString(), doctorId: existing.doctorId },
    after: { scheduledAt: scheduledAt.toISOString(), doctorId, reason: payload.reason ?? null },
  });

  return updated;
}

export async function cancelAppointment(id: string, reason: string, actorId: string) {
  const existing = await prisma.appointment.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError('Appointment not found');
  if (existing.status === 'CANCELLED') throw new BadRequestError('Appointment is already cancelled');
  if (existing.status === 'COMPLETED') throw new BadRequestError('Completed appointments cannot be cancelled');

  const updated = await prisma.appointment.update({
    where: { id },
    data: {
      status: 'CANCELLED',
      cancelReason: reason,
      cancelledAt: new Date(),
      cancelledById: actorId,
    },
  });

  await writeAudit({
    userId: actorId,
    action: 'appointment.cancel',
    entity: 'Appointment',
    entityId: id,
    summary: `Cancelled appointment: ${reason}`,
    before: { status: existing.status },
    after: { status: 'CANCELLED', reason },
  });

  return updated;
}

const ALLOWED_STATUS_TRANSITIONS: Record<string, string[]> = {
  BOOKED: ['ARRIVED', 'WAITING', 'CANCELLED', 'NO_SHOW'],
  ARRIVED: ['WAITING', 'IN_EXAMINATION', 'CANCELLED', 'NO_SHOW'],
  WAITING: ['IN_EXAMINATION', 'CANCELLED', 'NO_SHOW'],
  IN_EXAMINATION: ['COMPLETED', 'WAITING'],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: ['BOOKED', 'ARRIVED'],
};

export async function updateAppointmentStatus(
  id: string,
  status: string,
  actorId: string,
  note?: string,
) {
  const existing = await prisma.appointment.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError('Appointment not found');

  const allowed = ALLOWED_STATUS_TRANSITIONS[existing.status] ?? [];
  if (!allowed.includes(status)) {
    throw new BadRequestError(`Cannot change status from ${existing.status} to ${status}`);
  }

  const updated = await prisma.appointment.update({
    where: { id },
    data: {
      status: status as never,
      ...(status === 'ARRIVED' && !existing.checkedInAt ? { checkedInAt: new Date() } : {}),
    },
  });

  await writeAudit({
    userId: actorId,
    action: 'appointment.status',
    entity: 'Appointment',
    entityId: id,
    before: { status: existing.status },
    after: { status, note: note ?? null },
  });

  return updated;
}

/** Creates the visit record when an appointment patient arrives, then queues it. */
export async function checkInAppointment(id: string, actorId: string) {
  const appointment = await prisma.appointment.findUnique({
    where: { id },
    include: { patient: { select: { id: true, mrn: true } } },
  });
  if (!appointment) throw new NotFoundError('Appointment not found');
  if (appointment.status === 'CANCELLED') throw new BadRequestError('Cancelled appointments cannot be checked in');

  const existingVisit = await prisma.visit.findFirst({
    where: { appointmentId: id, status: { not: 'CANCELLED' } },
  });
  if (existingVisit) {
    throw new ConflictError('This appointment has already been checked in');
  }

  const visit = await prisma.$transaction(async (tx) => {
    const settings = await tx.clinicSetting.findUnique({ where: { id: 'default' } });
    const visitNumber = await nextSequenceNumber(
      tx,
      SEQUENCE_KEYS.visit,
      settings?.visitPrefix || 'VST',
    );
    const created = await tx.visit.create({
      data: {
        visitNumber,
        patientId: appointment.patientId,
        doctorId: appointment.doctorId,
        appointmentId: appointment.id,
        visitType: 'APPOINTMENT',
        status: 'WAITING',
        priority: appointment.isEmergency ? 'EMERGENCY' : 'NORMAL',
        chiefComplaint: appointment.reason,
        createdById: actorId,
      },
    });
    await tx.appointment.update({
      where: { id: appointment.id },
      data: { status: 'ARRIVED', checkedInAt: new Date() },
    });
    return created;
  });

  await writeAudit({
    userId: actorId,
    action: 'appointment.checkin',
    entity: 'Visit',
    entityId: visit.id,
    summary: `Checked in ${appointment.patient.mrn} as ${visit.visitNumber}`,
  });

  return visit;
}

export async function createWalkIn(
  payload: {
    patientId?: string;
    newPatient?: AppointmentCreateInput['newPatient'];
    doctorId?: string;
    priority: VisitPriority;
    chiefComplaint?: string;
  },
  actorId: string,
) {
  let patientId = payload.patientId ?? null;
  if (!patientId && payload.newPatient) {
    const created = await patientsService.createPatient(payload.newPatient, actorId);
    patientId = created.id;
  }
  if (!patientId) throw new BadRequestError('A patient is required');

  const visit = await prisma.$transaction(async (tx) => {
    const settings = await tx.clinicSetting.findUnique({ where: { id: 'default' } });
    const visitNumber = await nextSequenceNumber(
      tx,
      SEQUENCE_KEYS.visit,
      settings?.visitPrefix || 'VST',
    );
    return tx.visit.create({
      data: {
        visitNumber,
        patientId,
        doctorId: payload.doctorId ?? null,
        visitType: payload.priority === 'EMERGENCY' ? 'EMERGENCY' : 'WALK_IN',
        status: 'WAITING',
        priority: payload.priority,
        chiefComplaint: payload.chiefComplaint ?? null,
        createdById: actorId,
      },
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      },
    });
  });

  await writeAudit({
    userId: actorId,
    action: 'visit.walkin',
    entity: 'Visit',
    entityId: visit.id,
    summary: `Registered walk-in ${visit.visitNumber}`,
    after: { priority: payload.priority },
  });

  return visit;
}

/** Calendar view: appointments grouped per day for a date range/doctor. */
export async function getCalendar(from: string, to: string, doctorId?: string) {
  const start = parseClinicDate(from);
  const end = new Date(parseClinicDate(to).getTime() + 24 * 60 * 60_000 - 1);
  const appointments = await prisma.appointment.findMany({
    where: {
      scheduledAt: { gte: start, lte: end },
      ...(doctorId ? { doctorId } : {}),
    },
    orderBy: { scheduledAt: 'asc' },
    include: {
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true, phone: true } },
      doctor: { select: { id: true, fullName: true } },
    },
  });
  return appointments;
}
