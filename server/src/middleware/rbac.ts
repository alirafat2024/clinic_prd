import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { grants, grantsAny, type PermissionKey } from '@clinic/shared';
import { ForbiddenError, UnauthorizedError } from '../lib/errors';

/** Requires the authenticated user to hold every listed permission. */
export function requirePermission(...required: PermissionKey[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) return next(new UnauthorizedError());
    const missing = required.filter((key) => !grants(user.permissions, key));
    if (missing.length > 0) {
      return next(
        new ForbiddenError('Insufficient permissions for this action', { missing }),
      );
    }
    next();
  };
}

/** Requires the authenticated user to hold at least one of the permissions. */
export function requireAnyPermission(...required: PermissionKey[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) return next(new UnauthorizedError());
    if (!grantsAny(user.permissions, required)) {
      return next(
        new ForbiddenError('Insufficient permissions for this action', { required }),
      );
    }
    next();
  };
}

/** Restricts a route to a set of role names (used for a few system-only routes). */
export function requireRole(...roleNames: string[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) return next(new UnauthorizedError());
    if (!roleNames.includes(user.role.name)) {
      return next(new ForbiddenError('Your role cannot access this resource'));
    }
    next();
  };
}
