import type { Prisma } from '@prisma/client';
import type {
  ExaminationAddendumInput,
  ExaminationCreateInput,
  ExaminationListQuery,
  ExaminationUpdateInput,
} from '@clinic/shared';
import { writeAudit } from '../../lib/audit';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors';
import { buildOrderBy, paginate, skipTake } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { getClinicSettings } from '../../lib/settings';

const detailInclude = {
  patient: {
    select: { id: true, mrn: true, firstName: true, lastName: true, gender: true, approximateAge: true, ageUnit: true, allergies: true },
  },
  doctor: { select: { id: true, fullName: true } },
  finalizedBy: { select: { id: true, fullName: true } },
  visit: { select: { id: true, visitNumber: true, status: true, checkedInAt: true } },
  diagnoses: { orderBy: { createdAt: 'asc' } },
  addenda: { orderBy: { createdAt: 'asc' }, include: { author: { select: { id: true, fullName: true } } } },
  vitalSigns: { orderBy: { recordedAt: 'desc' } },
} satisfies Prisma.ExaminationInclude;

function storedOptionalFieldKeys(value: Prisma.JsonValue | null): string[] {
  return value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value) : [];
}

async function validateOptionalFields(fields: Record<string, string> | undefined, existingKeys: string[] = []) {
  const keys = Object.keys(fields ?? {});
  if (keys.length === 0) return;
  const settings = await getClinicSettings();
  const configuredKeys = new Set(
    Array.isArray(settings.examinationFields)
      ? settings.examinationFields.flatMap((field) =>
          field && typeof field === 'object' && !Array.isArray(field) && typeof field.key === 'string'
            ? [field.key]
            : [],
        )
      : [],
  );
  const existing = new Set(existingKeys);
  const unknown = keys.filter((key) => !configuredKeys.has(key) && !existing.has(key));
  if (unknown.length > 0) {
    throw new BadRequestError('One or more optional examination fields are not configured', { fields: unknown });
  }
}

export async function listExaminations(query: ExaminationListQuery) {
  const where: Prisma.ExaminationWhereInput = {};
  if (query.status) where.status = query.status;
  if (query.doctorId) where.doctorId = query.doctorId;
  if (query.patientId) where.patientId = query.patientId;
  if (query.visitId) where.visitId = query.visitId;
  if (query.search) {
    where.OR = [
      { patient: { mrn: { contains: query.search, mode: 'insensitive' } } },
      { patient: { firstName: { contains: query.search, mode: 'insensitive' } } },
      { patient: { lastName: { contains: query.search, mode: 'insensitive' } } },
      { assessment: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const orderBy = buildOrderBy(
    query.sortBy,
    query.sortDir,
    { createdAt: 'createdAt', finalizedAt: 'finalizedAt' },
    { createdAt: 'desc' },
  );

  const [rows, total] = await prisma.$transaction([
    prisma.examination.findMany({
      where,
      orderBy,
      ...skipTake(query.page, query.pageSize),
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        doctor: { select: { id: true, fullName: true } },
        _count: { select: { diagnoses: true, addenda: true } },
      },
    }),
    prisma.examination.count({ where }),
  ]);

  return paginate(rows, total, query.page, query.pageSize);
}

export async function getExamination(id: string) {
  const examination = await prisma.examination.findUnique({ where: { id }, include: detailInclude });
  if (!examination) throw new NotFoundError('Examination not found');
  return examination;
}

export async function createExamination(payload: ExaminationCreateInput, actorId: string) {
  await validateOptionalFields(payload.optionalFields);
  const visit = await prisma.visit.findUnique({ where: { id: payload.visitId } });
  if (!visit) throw new NotFoundError('Visit not found');
  if (visit.status === 'CANCELLED') throw new BadRequestError('Cannot examine a cancelled visit');
  if (visit.doctorId && visit.doctorId !== actorId) {
    throw new ForbiddenError('Only the assigned doctor can record this examination');
  }

  const existingDraft = await prisma.examination.findFirst({
    where: { visitId: payload.visitId, status: 'DRAFT' },
    select: { id: true },
  });
  if (existingDraft) {
    throw new ConflictError('A draft examination already exists for this visit', { examinationId: existingDraft.id });
  }

  const doctorId = visit.doctorId ?? actorId;

  const examinationId = await prisma.$transaction(async (tx) => {
    const examination = await tx.examination.create({
      data: {
        patientId: visit.patientId,
        visitId: visit.id,
        doctorId,
        complaints: payload.complaints ?? null,
        medicalHistory: payload.medicalHistory ?? null,
        findings: payload.findings ?? null,
        assessment: payload.assessment ?? null,
        treatmentPlan: payload.treatmentPlan ?? null,
        followUpAt: payload.followUpAt ?? null,
        followUpInstructions: payload.followUpInstructions ?? null,
        optionalFields: payload.optionalFields as Prisma.InputJsonValue | undefined,
        status: 'DRAFT',
        ...(payload.diagnoses?.length
          ? {
              diagnoses: {
                create: payload.diagnoses.map((diagnosis) => ({
                  code: diagnosis.code ?? null,
                  description: diagnosis.description,
                  type: diagnosis.type,
                  notes: diagnosis.notes ?? null,
                })),
              },
            }
          : {}),
      },
    });

    if (payload.vitals) {
      await tx.vitalSign.create({
        data: {
          patientId: visit.patientId,
          visitId: visit.id,
          examinationId: examination.id,
          bloodPressure: payload.vitals.bloodPressure ?? null,
          pulse: payload.vitals.pulse ?? null,
          temperatureC: payload.vitals.temperatureC ?? null,
          weightKg: payload.vitals.weightKg ?? null,
          heightCm: payload.vitals.heightCm ?? null,
          respiratoryRate: payload.vitals.respiratoryRate ?? null,
          oxygenSaturation: payload.vitals.oxygenSaturation ?? null,
          painScore: payload.vitals.painScore ?? null,
          extra: payload.vitals.extra === undefined ? undefined : (payload.vitals.extra as Prisma.InputJsonValue),
          recordedById: actorId,
        },
      });
    }

    // Move the visit into examination as soon as a record exists.
    if (visit.status === 'CHECKED_IN' || visit.status === 'WAITING') {
      await tx.visit.update({
        where: { id: visit.id },
        data: {
          status: 'IN_EXAMINATION',
          doctorId,
          ...(visit.startedAt ? {} : { startedAt: new Date() }),
        },
      });
    }

    return examination.id;
  });

  await writeAudit({
    userId: actorId,
    action: 'examination.create',
    entity: 'Examination',
    entityId: examinationId,
    summary: `Draft examination for visit ${visit.visitNumber}`,
  });

  return getExamination(examinationId);
}

export async function updateExamination(id: string, payload: ExaminationUpdateInput, actorId: string) {
  const examination = await prisma.examination.findUnique({ where: { id } });
  if (!examination) throw new NotFoundError('Examination not found');
  if (examination.status !== 'DRAFT') {
    throw new BadRequestError('A finalised examination is immutable; record an addendum instead');
  }
  await validateOptionalFields(payload.optionalFields, storedOptionalFieldKeys(examination.optionalFields));

  await prisma.$transaction(async (tx) => {
    await tx.examination.update({
      where: { id },
      data: {
        ...(payload.complaints !== undefined ? { complaints: payload.complaints ?? null } : {}),
        ...(payload.medicalHistory !== undefined ? { medicalHistory: payload.medicalHistory ?? null } : {}),
        ...(payload.findings !== undefined ? { findings: payload.findings ?? null } : {}),
        ...(payload.assessment !== undefined ? { assessment: payload.assessment ?? null } : {}),
        ...(payload.treatmentPlan !== undefined ? { treatmentPlan: payload.treatmentPlan ?? null } : {}),
        ...(payload.followUpAt !== undefined ? { followUpAt: payload.followUpAt } : {}),
        ...(payload.followUpInstructions !== undefined ? { followUpInstructions: payload.followUpInstructions ?? null } : {}),
        ...(payload.optionalFields !== undefined
          ? { optionalFields: payload.optionalFields as Prisma.InputJsonValue }
          : {}),
      },
    });

    if (payload.diagnoses) {
      await tx.diagnosis.deleteMany({ where: { examinationId: id } });
      if (payload.diagnoses.length > 0) {
        await tx.diagnosis.createMany({
          data: payload.diagnoses.map((diagnosis) => ({
            examinationId: id,
            code: diagnosis.code ?? null,
            description: diagnosis.description,
            type: diagnosis.type,
            notes: diagnosis.notes ?? null,
          })),
        });
      }
    }
  });

  await writeAudit({
    userId: actorId,
    action: 'examination.update',
    entity: 'Examination',
    entityId: id,
    summary: 'Updated draft examination',
  });

  return getExamination(id);
}

export async function finalizeExamination(id: string, actorId: string) {
  const examination = await prisma.examination.findUnique({ where: { id } });
  if (!examination) throw new NotFoundError('Examination not found');
  if (examination.status === 'FINALIZED' || examination.status === 'AMENDED') {
    throw new ConflictError('This examination is already finalised');
  }
  if (!examination.assessment && !examination.findings) {
    throw new BadRequestError('Record findings or an assessment before finalising');
  }

  await prisma.examination.update({
    where: { id },
    data: { status: 'FINALIZED', finalizedAt: new Date(), finalizedById: actorId },
  });

  await writeAudit({
    userId: actorId,
    action: 'examination.finalize',
    entity: 'Examination',
    entityId: id,
    summary: 'Finalised examination (now immutable)',
  });

  return getExamination(id);
}

export async function addAddendum(id: string, payload: ExaminationAddendumInput, actorId: string) {
  const examination = await prisma.examination.findUnique({ where: { id } });
  if (!examination) throw new NotFoundError('Examination not found');
  if (examination.status === 'DRAFT') {
    throw new BadRequestError('Finalise the examination before appending an addendum');
  }

  await prisma.$transaction(async (tx) => {
    await tx.examinationAddendum.create({
      data: { examinationId: id, authorId: actorId, content: payload.content, reason: payload.reason ?? null },
    });
    await tx.examination.update({ where: { id }, data: { status: 'AMENDED' } });
  });

  await writeAudit({
    userId: actorId,
    action: 'examination.addendum',
    entity: 'Examination',
    entityId: id,
    summary: 'Appended an addendum to a finalised examination',
  });

  return getExamination(id);
}
