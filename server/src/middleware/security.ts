import helmet from 'helmet';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';

export const securityHeaders = helmet({
  contentSecurityPolicy: env.isProduction
    ? {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      }
    : false,
  crossOriginResourcePolicy: { policy: 'same-site' },
  referrerPolicy: { policy: 'no-referrer' },
});

/** Redirects plain HTTP to HTTPS when deployed behind a TLS-terminating proxy. */
export function httpsRedirect(req: Request, res: Response, next: NextFunction): void {
  if (!env.ENABLE_HTTPS_REDIRECT) {
    next();
    return;
  }
  const proto = req.header('x-forwarded-proto') ?? req.protocol;
  if (proto !== 'https') {
    res.redirect(308, `https://${req.header('host')}${req.originalUrl}`);
    return;
  }
  next();
}
