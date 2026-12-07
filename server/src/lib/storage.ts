import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { env } from '../config/env';
import { BadRequestError } from './errors';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/tiff',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export function ensureUploadDir(): void {
  fs.mkdirSync(env.uploadDirAbsolute, { recursive: true });
}

const diskStorage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    ensureUploadDir();
    callback(null, env.uploadDirAbsolute);
  },
  filename: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase().slice(0, 12);
    callback(null, `${randomUUID()}${extension}`);
  },
});

export const uploadPatientDocument = multer({
  storage: diskStorage,
  limits: { fileSize: env.maxUploadBytes, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      callback(new BadRequestError(`Unsupported file type: ${file.mimetype}`));
      return;
    }
    callback(null, true);
  },
}).single('file');

export function removeStoredFile(storedName: string): void {
  const target = path.join(env.uploadDirAbsolute, path.basename(storedName));
  fs.rm(target, { force: true }, () => undefined);
}
