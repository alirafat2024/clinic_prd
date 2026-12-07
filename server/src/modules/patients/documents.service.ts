import fs from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import { writeAudit } from '../../lib/audit';
import { NotFoundError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { env } from '../../config/env';
import { removeStoredFile } from '../../lib/storage';

export async function listPatientDocuments(patientId: string) {
  return prisma.document.findMany({
    where: { patientId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      fileName: true,
      mimeType: true,
      sizeBytes: true,
      createdAt: true,
      uploadedBy: { select: { id: true, fullName: true } },
    },
  });
}

export async function savePatientDocument(patientId: string, file: Express.Multer.File, actorId: string) {
  const patient = await prisma.patient.findUnique({ where: { id: patientId } });
  if (!patient) throw new NotFoundError('Patient not found');

  const document = await prisma.document.create({
    data: {
      patientId,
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
    action: 'document.upload',
    entity: 'Document',
    entityId: document.id,
    summary: `Uploaded document for ${patient.mrn}`,
    after: { fileName: document.fileName, sizeBytes: document.sizeBytes },
  });

  return document;
}

export async function deletePatientDocument(documentId: string, actorId: string) {
  const document = await prisma.document.findUnique({ where: { id: documentId } });
  if (!document) throw new NotFoundError('Document not found');

  await prisma.document.delete({ where: { id: documentId } });
  removeStoredFile(document.storedName);

  await writeAudit({
    userId: actorId,
    action: 'document.delete',
    entity: 'Document',
    entityId: documentId,
    summary: `Deleted document ${document.fileName}`,
  });

  return { success: true };
}

/** Resolves an uploaded file for an authenticated, authorized download. */
export async function getDocumentFile(documentId: string) {
  const document = await prisma.document.findUnique({ where: { id: documentId } });
  if (!document) throw new NotFoundError('Document not found');

  const absolutePath = path.join(env.uploadDirAbsolute, path.basename(document.storedName));
  if (!fs.existsSync(absolutePath)) throw new NotFoundError('Document file is missing on disk');

  return { absolutePath, fileName: document.fileName };
}

