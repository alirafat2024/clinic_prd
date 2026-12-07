import type { Prisma } from '@prisma/client';
import type {
  DiagnosticServiceCatalogInput,
  DiagnosticServiceCatalogUpdateInput,
  DiagnosticServiceRequestCreateInput,
  DiagnosticServiceRequestListInput,
  DiagnosticServiceStatusInput,
} from '@clinic/shared';
import type { Express } from 'express';
import { writeAudit } from '../../lib/audit';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors';
import { buildOrderBy, paginate, skipTake } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { parseClinicDate } from '../../lib/time';

const SERVICE_CATEGORIES = ['DIAGNOSTIC', 'PROCEDURE', 'NURSING'];

export async function listCatalog() {
  return prisma.service.findMany({
    where: { category: { in: SERVICE_CATEGORIES }, isActive: true },
    include: { department: { select: { id: true, name: true } } },
    orderBy: [{ category: 'asc' }, { name: 'asc' }],
  });
}

export async function createCatalogItem(payload: DiagnosticServiceCatalogInput, actorId: string) {
  const service = await prisma.service.create({
    data: {
      code: payload.code,
      name: payload.name,
      category: payload.category,
      price: payload.price,
      currency: payload.currency,
      departmentId: payload.departmentId ?? null,
      isActive: payload.isActive,
    },
  });
  await writeAudit({
    userId: actorId,
    action: 'diagnostic.catalog.create',
    entity: 'Service',
    entityId: service.id,
    summary: `Created service catalog item ${service.code}`,
  });
  return service;
}

export async function updateCatalogItem(
  id: string,
  payload: DiagnosticServiceCatalogUpdateInput,
  actorId: string,
) {
  const existing = await prisma.service.findUnique({ where: { id } });
  if (!existing || !SERVICE_CATEGORIES.includes(existing.category)) throw new NotFoundError('Service not found');
  const service = await prisma.service.update({
    where: { id },
    data: {
      ...(payload.code !== undefined ? { code: payload.code } : {}),
      ...(payload.name !== undefined ? { name: payload.name } : {}),
      ...(payload.category !== undefined ? { category: payload.category } : {}),
      ...(payload.price !== undefined ? { price: payload.price } : {}),
      ...(payload.currency !== undefined ? { currency: payload.currency } : {}),
      ...(payload.departmentId !== undefined ? { departmentId: payload.departmentId ?? null } : {}),
      ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
    },
  });
  await writeAudit({
    userId: actorId,
    action: 'diagnostic.catalog.update',
    entity: 'Service',
    entityId: id,
    summary: `Updated service catalog item ${service.code}`,
  });
  return service;
}

const requestInclude = {
  patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
  visit: { select: { id: true, visitNumber: true, status: true } },
  service: { select: { id: true, code: true, name: true, category: true } },
  assignedTo: { select: { id: true, fullName: true } },
  requestedBy: { select: { id: true, fullName: true } },
  billItem: { select: { id: true, bill: { select: { id: true, invoiceNumber: true, status: true } } } },
  documents: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true } },
} satisfies Prisma.DiagnosticServiceRequestInclude;

export async function listRequests(query: DiagnosticServiceRequestListInput) {
  const where: Prisma.DiagnosticServiceRequestWhereInput = {};
  if (query.visitId) where.visitId = query.visitId;
  if (query.patientId) where.patientId = query.patientId;
  if (query.status) where.status = query.status;
  if (query.date) {
    const start = parseClinicDate(query.date);
    where.createdAt = { gte: start, lte: new Date(start.getTime() + 24 * 60 * 60_000 - 1) };
  }
  const orderBy = buildOrderBy(
    query.sortBy,
    query.sortDir,
    { createdAt: 'createdAt', scheduledAt: 'scheduledAt', serviceName: 'serviceName' },
    { createdAt: 'desc' },
  );
  const [rows, total] = await prisma.$transaction([
    prisma.diagnosticServiceRequest.findMany({
      where,
      orderBy,
      ...skipTake(query.page, query.pageSize),
      include: requestInclude,
    }),
    prisma.diagnosticServiceRequest.count({ where }),
  ]);
  return paginate(rows, total, query.page, query.pageSize);
}

export async function getRequest(id: string) {
  const request = await prisma.diagnosticServiceRequest.findUnique({ where: { id }, include: requestInclude });
  if (!request) throw new NotFoundError('Diagnostic service request not found');
  return request;
}

export async function createRequest(payload: DiagnosticServiceRequestCreateInput, actorId: string) {
  const [visit, service] = await Promise.all([
    prisma.visit.findUnique({ where: { id: payload.visitId } }),
    prisma.service.findUnique({ where: { id: payload.serviceId } }),
  ]);
  if (!visit) throw new NotFoundError('Visit not found');
  if (visit.status === 'COMPLETED' || visit.status === 'CANCELLED') {
    throw new BadRequestError('Cannot request a service for a closed visit');
  }
  if (!service || !SERVICE_CATEGORIES.includes(service.category) || !service.isActive) {
    throw new NotFoundError('Active diagnostic or nursing service not found');
  }
  if (payload.assignedToId) {
    const assignee = await prisma.user.findUnique({
      where: { id: payload.assignedToId },
      select: { isActive: true, employeeProfile: { select: { status: true } } },
    });
    if (!assignee?.isActive || assignee.employeeProfile?.status !== 'ACTIVE') {
      throw new BadRequestError('Assigned staff member is not active');
    }
  }

  const request = await prisma.diagnosticServiceRequest.create({
    data: {
      patientId: visit.patientId,
      visitId: visit.id,
      serviceId: service.id,
      serviceName: service.name,
      description: payload.description ?? null,
      fee: service.price,
      currency: service.currency,
      assignedToId: payload.assignedToId ?? null,
      requestedById: actorId,
      scheduledAt: payload.scheduledAt ?? null,
      status: payload.scheduledAt ? 'SCHEDULED' : 'REQUESTED',
    },
    include: requestInclude,
  });
  await writeAudit({
    userId: actorId,
    action: 'diagnostic.request.create',
    entity: 'DiagnosticServiceRequest',
    entityId: request.id,
    summary: `Requested ${service.name} for visit ${visit.visitNumber}`,
  });
  return request;
}

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  REQUESTED: ['SCHEDULED', 'IN_PROGRESS', 'REJECTED', 'CANCELLED'],
  SCHEDULED: ['IN_PROGRESS', 'REJECTED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'REJECTED'],
  COMPLETED: [],
  REJECTED: [],
  CANCELLED: [],
};

export async function updateRequest(
  id: string,
  payload: DiagnosticServiceStatusInput,
  actorId: string,
  canOverrideAssignment: boolean,
) {
  const existing = await prisma.diagnosticServiceRequest.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError('Diagnostic service request not found');
  if (existing.assignedToId && existing.assignedToId !== actorId && !canOverrideAssignment) {
    throw new ForbiddenError('Only the assigned staff member or an authorized supervisor can update this service');
  }
  if (existing.status !== payload.status && !ALLOWED_TRANSITIONS[existing.status]?.includes(payload.status)) {
    throw new ConflictError(`Cannot change diagnostic service from ${existing.status} to ${payload.status}`);
  }
  if (payload.status === 'SCHEDULED' && payload.scheduledAt === undefined && !existing.scheduledAt) {
    throw new BadRequestError('A scheduled date and time are required');
  }
  if (payload.status === 'REJECTED' && !payload.rejectionReason?.trim()) {
    throw new BadRequestError('A rejection reason is required');
  }

  const request = await prisma.diagnosticServiceRequest.update({
    where: { id },
    data: {
      status: payload.status,
      ...(payload.assignedToId !== undefined ? { assignedToId: payload.assignedToId } : {}),
      ...(payload.scheduledAt !== undefined ? { scheduledAt: payload.scheduledAt } : {}),
      ...(payload.result !== undefined ? { result: payload.result } : {}),
      ...(payload.clinicalNotes !== undefined ? { clinicalNotes: payload.clinicalNotes } : {}),
      ...(payload.rejectionReason !== undefined ? { rejectionReason: payload.rejectionReason } : {}),
      ...(payload.status === 'IN_PROGRESS' && !existing.startedAt ? { startedAt: new Date() } : {}),
      ...(payload.status === 'COMPLETED' ? { completedAt: new Date() } : {}),
    },
    include: requestInclude,
  });
  await writeAudit({
    userId: actorId,
    action: 'diagnostic.request.status',
    entity: 'DiagnosticServiceRequest',
    entityId: id,
    before: { status: existing.status },
    after: { status: request.status, result: payload.result, rejectionReason: payload.rejectionReason },
  });
  return request;
}

export async function listAssignees() {
  return prisma.employee.findMany({
    where: { status: 'ACTIVE', user: { isActive: true } },
    select: { user: { select: { id: true, fullName: true } }, employeeCode: true, position: true },
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
  });
}

export async function attachDocument(
  requestId: string,
  file: Express.Multer.File,
  actorId: string,
) {
  const request = await prisma.diagnosticServiceRequest.findUnique({
    where: { id: requestId },
    select: { id: true, patientId: true, visitId: true },
  });
  if (!request) throw new NotFoundError('Diagnostic service request not found');
  const document = await prisma.document.create({
    data: {
      patientId: request.patientId,
      visitId: request.visitId,
      diagnosticServiceRequestId: request.id,
      fileName: file.originalname,
      storedName: file.filename,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      path: file.path,
      uploadedById: actorId,
    },
  });
  await writeAudit({
    userId: actorId,
    action: 'diagnostic.document.upload',
    entity: 'Document',
    entityId: document.id,
    summary: 'Uploaded a diagnostic service attachment',
  });
  return { id: document.id, fileName: document.fileName, mimeType: document.mimeType, sizeBytes: document.sizeBytes };
}

export async function getRequestDocument(requestId: string, documentId: string) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, diagnosticServiceRequestId: requestId },
    select: { id: true, storedName: true, fileName: true },
  });
  if (!document) throw new NotFoundError('Diagnostic service attachment not found');
  return document;
}
