import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { env } from '../config/env';
import { asyncHandler } from '../lib/http';
import { UnauthorizedError } from '../lib/errors';
import { verifyAccessToken } from '../lib/jwt';
import { prisma } from '../lib/prisma';
import { toSessionUser } from '../lib/session';

/** Activity writes are throttled to at most one update per minute per session. */
const ACTIVITY_TOUCH_INTERVAL_MS = 60_000;

function extractAccessToken(req: Request): string | null {
  const header = req.header('authorization');
  if (header?.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim() || null;
  }
  return null;
}

/**
 * Validates the access token, then re-checks the server-side session so that
 * logout, idleness and deactivation take effect immediately.
 */
export const authenticate: RequestHandler = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const token = extractAccessToken(req);
    if (!token) throw new UnauthorizedError('Authentication required');

    const payload = verifyAccessToken(token);
    if (!payload) throw new UnauthorizedError('Invalid or expired token');

    const session = await prisma.userSession.findUnique({
      where: { id: payload.sid },
      include: { user: { include: { role: { include: { permissions: true } } } } },
    });

    if (!session || session.revokedAt || session.userId !== payload.sub) {
      throw new UnauthorizedError('Session is no longer valid');
    }
    if (session.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedError('Session has expired');
    }

    const idleFor = Date.now() - session.lastActivityAt.getTime();
    if (idleFor > env.sessionIdleTimeoutMs) {
      await prisma.userSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedError('Session expired due to inactivity');
    }

    if (!session.user.isActive) {
      throw new UnauthorizedError('Account is deactivated');
    }

    if (idleFor > ACTIVITY_TOUCH_INTERVAL_MS) {
      await prisma.userSession.update({
        where: { id: session.id },
        data: { lastActivityAt: new Date() },
      });
    }

    req.user = toSessionUser(session.user);
    req.sessionId = session.id;
    next();
  },
);

/** Populates req.user when a valid token is present but never rejects. */
export const optionalAuthenticate: RequestHandler = asyncHandler(
  async (req, _res, next) => {
    const token = extractAccessToken(req);
    if (!token) return next();
    const payload = verifyAccessToken(token);
    if (!payload) return next();
    const session = await prisma.userSession.findUnique({
      where: { id: payload.sid },
      include: { user: { include: { role: { include: { permissions: true } } } } },
    });
    if (
      session &&
      !session.revokedAt &&
      session.userId === payload.sub &&
      session.user.isActive &&
      session.expiresAt.getTime() > Date.now()
    ) {
      req.user = toSessionUser(session.user);
      req.sessionId = session.id;
    }
    next();
  },
);

/** Blocks everything except password change until a forced reset is completed. */
export const requirePasswordChanged: RequestHandler = (req, _res, next) => {
  if (req.user?.mustChangePassword) {
    return next(
      new UnauthorizedError('Password change required before continuing'),
    );
  }
  next();
};
