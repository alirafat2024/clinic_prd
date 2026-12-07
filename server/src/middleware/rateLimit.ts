import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { getClientIp } from '../lib/http';

const windowMs = env.RATE_LIMIT_WINDOW_MINUTES * 60 * 1000;

/** Coarse limiter applied to the whole API surface. */
export const apiLimiter = rateLimit({
  windowMs,
  limit: env.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => getClientIp(req) ?? 'unknown',
  message: {
    error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests, please try again later' },
  },
});

/** Strict limiter for credential endpoints (login, refresh, password change). */
export const authLimiter = rateLimit({
  windowMs: env.LOGIN_LOCK_MINUTES * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => getClientIp(req) ?? 'unknown',
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many authentication attempts. Please try again later.',
    },
  },
});
