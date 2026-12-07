import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { logger } from '../lib/logger';

/**
 * Assigns a request id, echoes it back, and records a single access log line
 * after the response finishes. Query strings and bodies are intentionally not
 * logged so medical data never reaches the logs.
 */
export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const requestId = req.header('x-request-id')?.slice(0, 64) ?? randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    logger.info('http_request', {
      requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
      userId: req.user?.id,
    });
  });

  next();
}
