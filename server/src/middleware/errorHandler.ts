import { Prisma } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { AppError, isAppError } from '../lib/errors';
import { logger } from '../lib/logger';
import { formatZodIssues } from './validate';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found`));
}

/** Maps known Prisma errors to safe HTTP responses without leaking queries. */
function mapPrismaError(error: Prisma.PrismaClientKnownRequestError): AppError | null {
  switch (error.code) {
    case 'P2002': {
      const target = error.meta?.target;
      const fields = Array.isArray(target) ? target.join(', ') : String(target ?? 'field');
      return new AppError(409, 'DUPLICATE', `A record with the same ${fields} already exists`);
    }
    case 'P2003':
      return new AppError(409, 'REFERENCE_ERROR', 'Related record constraint violated');
    case 'P2025':
      return new AppError(404, 'NOT_FOUND', 'The requested record does not exist');
    case 'P2004':
      return new AppError(400, 'CONSTRAINT_FAILED', 'A database constraint was violated');
    default:
      return null;
  }
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) return;

  if (isAppError(error)) {
    res.status(error.statusCode).json({
      error: { code: error.code, message: error.message, details: error.details },
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(422).json({
      error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: formatZodIssues(error) },
    });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const mapped = mapPrismaError(error);
    if (mapped) {
      res.status(mapped.statusCode).json({
        error: { code: mapped.code, message: mapped.message },
      });
      return;
    }
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    logger.error('Prisma validation error', { requestId: req.requestId, path: req.path });
    res.status(400).json({
      error: { code: 'INVALID_QUERY', message: 'The request could not be processed' },
    });
    return;
  }

  logger.error('Unhandled error', {
    requestId: req.requestId,
    path: req.path,
    method: req.method,
    userId: req.user?.id,
    error,
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred. Please try again.',
      ...(env.isProduction ? {} : { details: error instanceof Error ? error.message : String(error) }),
    },
  });
}
