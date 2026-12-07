import type { Request } from 'express';
import type { SystemRoleName } from '@clinic/shared';
import { env } from '../../config/env';
import { writeAudit } from '../../lib/audit';
import { AppError, BadRequestError, NotFoundError, UnauthorizedError } from '../../lib/errors';
import {
  accessTokenExpiry,
  generateOpaqueToken,
  hashToken,
  refreshTokenExpiry,
  signAccessToken,
} from '../../lib/jwt';
import { burnPasswordCompare, hashPassword, verifyPassword } from '../../lib/password';
import { prisma } from '../../lib/prisma';
import { toSessionUser } from '../../lib/session';
import { getClientIp, getUserAgent } from '../../lib/http';

const userWithAccess = {
  role: { include: { permissions: true } },
} as const;

export interface LoginResult {
  user: ReturnType<typeof toSessionUser>;
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: string;
}

function requestMeta(req: Request) {
  return { ip: getClientIp(req) ?? null, userAgent: getUserAgent(req) ?? null };
}

export async function login(
  req: Request,
  username: string,
  password: string,
  roleName: SystemRoleName,
): Promise<LoginResult> {
  const { ip, userAgent } = requestMeta(req);

  const role = await prisma.role.findUnique({ where: { name: roleName }, select: { id: true } });
  const user = role
    ? await prisma.user.findFirst({
        where: { username, roleId: role.id },
        include: userWithAccess,
      })
    : null;

  if (!user) {
    await burnPasswordCompare();
    await writeAudit({
      action: 'auth.login.failed',
      entity: 'User',
      summary: 'Unknown username',
      ip,
      userAgent,
    });
    throw new UnauthorizedError('Invalid username or password');
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    await writeAudit({
      userId: user.id,
      action: 'auth.login.locked',
      entity: 'User',
      entityId: user.id,
      ip,
      userAgent,
    });
    throw new AppError(423, 'ACCOUNT_LOCKED', `Account is locked. Try again in ${minutes} minute(s).`);
  }

  const passwordValid = await verifyPassword(password, user.passwordHash);

  if (!passwordValid) {
    const attempts = user.failedLoginAttempts + 1;
    const shouldLock = attempts >= env.MAX_LOGIN_ATTEMPTS;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: shouldLock ? 0 : attempts,
        lockedUntil: shouldLock
          ? new Date(Date.now() + env.LOGIN_LOCK_MINUTES * 60_000)
          : null,
      },
    });
    await writeAudit({
      userId: user.id,
      action: 'auth.login.failed',
      entity: 'User',
      entityId: user.id,
      summary: shouldLock ? 'Account locked after repeated failures' : 'Incorrect password',
      ip,
      userAgent,
    });
    throw new UnauthorizedError('Invalid username or password');
  }

  if (!user.isActive) {
    await writeAudit({
      userId: user.id,
      action: 'auth.login.blocked',
      entity: 'User',
      entityId: user.id,
      summary: 'Inactive account attempted login',
      ip,
      userAgent,
    });
    throw new UnauthorizedError('Account is deactivated');
  }

  const refreshToken = generateOpaqueToken();

  const session = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
        lastActivityAt: new Date(),
      },
    });
    return tx.userSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: hashToken(refreshToken),
        ip,
        userAgent,
        expiresAt: refreshTokenExpiry(),
        lastActivityAt: new Date(),
      },
    });
  });

  const accessToken = signAccessToken({ sub: user.id, sid: session.id, role: user.role.name });

  await writeAudit({
    userId: user.id,
    action: 'auth.login.success',
    entity: 'User',
    entityId: user.id,
    ip,
    userAgent,
  });

  return {
    user: toSessionUser(user),
    accessToken,
    refreshToken,
    accessTokenExpiresAt: accessTokenExpiry().toISOString(),
  };
}

export async function refreshSession(
  req: Request,
  refreshToken: string,
): Promise<Omit<LoginResult, 'refreshToken'>> {
  const session = await prisma.userSession.findUnique({
    where: { refreshTokenHash: hashToken(refreshToken) },
    include: { user: { include: userWithAccess } },
  });

  if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) {
    throw new UnauthorizedError('Session has expired');
  }
  if (!session.user.isActive) {
    throw new UnauthorizedError('Account is deactivated');
  }
  if (Date.now() - session.lastActivityAt.getTime() > env.sessionIdleTimeoutMs) {
    await prisma.userSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    throw new UnauthorizedError('Session expired due to inactivity');
  }

  await prisma.userSession.update({
    where: { id: session.id },
    data: { lastActivityAt: new Date() },
  });

  const accessToken = signAccessToken({
    sub: session.userId,
    sid: session.id,
    role: session.user.role.name,
  });

  return {
    user: toSessionUser(session.user),
    accessToken,
    accessTokenExpiresAt: accessTokenExpiry().toISOString(),
  };
}

export async function logout(req: Request, sessionId: string): Promise<void> {
  const { ip, userAgent } = requestMeta(req);
  await prisma.userSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await writeAudit({
    userId: req.user?.id ?? null,
    action: 'auth.logout',
    entity: 'UserSession',
    entityId: sessionId,
    ip,
    userAgent,
  });
}

export async function logoutEverywhere(req: Request, userId: string): Promise<number> {
  const { ip, userAgent } = requestMeta(req);
  const result = await prisma.userSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await writeAudit({
    userId,
    action: 'auth.logout.all',
    entity: 'UserSession',
    summary: `Revoked ${result.count} session(s)`,
    ip,
    userAgent,
  });
  return result.count;
}

export async function changePassword(
  req: Request,
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const { ip, userAgent } = requestMeta(req);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new NotFoundError('User not found');

  const valid = await verifyPassword(currentPassword, user.passwordHash);
  if (!valid) throw new BadRequestError('Current password is incorrect');
  if (currentPassword === newPassword) {
    throw new BadRequestError('New password must be different from the current password');
  }

  const passwordHash = await hashPassword(newPassword);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: false },
    }),
    // Force re-authentication everywhere after a credential change.
    prisma.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  await writeAudit({
    userId,
    action: 'auth.password.changed',
    entity: 'User',
    entityId: userId,
    ip,
    userAgent,
  });
}

export async function getProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: userWithAccess,
  });
  if (!user) throw new NotFoundError('User not found');
  return toSessionUser(user);
}

export async function listSessions(userId: string) {
  return prisma.userSession.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    select: {
      id: true,
      ip: true,
      userAgent: true,
      createdAt: true,
      lastActivityAt: true,
      expiresAt: true,
    },
    orderBy: { lastActivityAt: 'desc' },
  });
}
