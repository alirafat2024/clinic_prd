import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  role: string;
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.accessTokenTtlSeconds,
    issuer: 'clinic-api',
    audience: 'clinic-web',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      issuer: 'clinic-api',
      audience: 'clinic-web',
    });
    if (typeof decoded === 'string') return null;
    const { sub, sid, role } = decoded as jwt.JwtPayload & Partial<AccessTokenPayload>;
    if (!sub || !sid || !role) return null;
    return { sub, sid, role };
  } catch {
    return null;
  }
}

/** Refresh tokens are opaque random strings; only their SHA-256 hash is stored. */
export function generateOpaqueToken(): string {
  return randomBytes(48).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function accessTokenExpiry(): Date {
  return new Date(Date.now() + env.accessTokenTtlSeconds * 1000);
}

export function refreshTokenExpiry(): Date {
  return new Date(Date.now() + env.refreshTokenTtlSeconds * 1000);
}
