import type { Prisma, Role, User } from '@prisma/client';
import type { PaginationInput } from '@clinic/shared';
import { writeAudit } from '../../lib/audit';
import { ConflictError, NotFoundError } from '../../lib/errors';
import { hashPassword } from '../../lib/password';
import { prisma } from '../../lib/prisma';
import { buildOrderBy, paginate, skipTake } from '../../lib/pagination';

type UserWithRole = User & { role: Role };

export function serializeUser(user: UserWithRole) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    avatarPath: user.avatarPath,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    lastLoginAt: user.lastLoginAt,
    failedLoginAttempts: user.failedLoginAttempts,
    lockedUntil: user.lockedUntil,
    createdAt: user.createdAt,
    role: { id: user.role.id, name: user.role.name, label: user.role.label },
  };
}

export async function listUsers(query: PaginationInput) {
  const where: Prisma.UserWhereInput = query.search
    ? {
        OR: [
          { username: { contains: query.search, mode: 'insensitive' } },
          { fullName: { contains: query.search, mode: 'insensitive' } },
          { email: { contains: query.search, mode: 'insensitive' } },
        ],
      }
    : {};

  const orderBy = buildOrderBy(
    query.sortBy,
    query.sortDir,
    { username: 'username', fullName: 'fullName', createdAt: 'createdAt' },
    { createdAt: 'desc' },
  );

  const [rows, total] = await prisma.$transaction([
    prisma.user.findMany({ where, include: { role: true }, orderBy, ...skipTake(query.page, query.pageSize) }),
    prisma.user.count({ where }),
  ]);

  return paginate(rows.map(serializeUser), total, query.page, query.pageSize);
}

export async function getUser(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!user) throw new NotFoundError('User not found');
  return serializeUser(user);
}

export interface CreateUserPayload {
  username: string;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  roleId: string;
  password: string;
  isActive: boolean;
  mustChangePassword: boolean;
}

export async function createUser(
  payload: CreateUserPayload,
  actorId: string,
): Promise<ReturnType<typeof serializeUser>> {
  const role = await prisma.role.findUnique({ where: { id: payload.roleId } });
  if (!role) throw new NotFoundError('Role not found');

  const existing = await prisma.user.findFirst({
    where: {
      OR: [
        { username: payload.username, roleId: role.id },
        ...(payload.email ? [{ email: payload.email }] : []),
      ],
    },
  });
  if (existing) {
    throw new ConflictError(
      existing.username === payload.username && existing.roleId === role.id
        ? 'A user with this username already exists for the selected role'
        : 'A user with the same email already exists',
    );
  }

  const user = await prisma.user.create({
    data: {
      username: payload.username,
      fullName: payload.fullName,
      email: payload.email ?? null,
      phone: payload.phone ?? null,
      roleId: payload.roleId,
      passwordHash: await hashPassword(payload.password),
      isActive: payload.isActive,
      mustChangePassword: payload.mustChangePassword,
    },
    include: { role: true },
  });

  await writeAudit({
    userId: actorId,
    action: 'user.create',
    entity: 'User',
    entityId: user.id,
    summary: `Created user ${user.username} with role ${role.name}`,
    after: { username: user.username, fullName: user.fullName, role: role.name, isActive: user.isActive },
  });

  return serializeUser(user);
}

export async function updateUser(
  id: string,
  payload: {
    fullName?: string;
    email?: string | null;
    phone?: string | null;
    roleId?: string;
  },
  actorId: string,
) {
  const before = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!before) throw new NotFoundError('User not found');

  if (payload.roleId) {
    const role = await prisma.role.findUnique({ where: { id: payload.roleId } });
    if (!role) throw new NotFoundError('Role not found');
    const usernameClash = await prisma.user.findFirst({
      where: { username: before.username, roleId: payload.roleId, NOT: { id } },
      select: { id: true },
    });
    if (usernameClash) {
      throw new ConflictError('A user with this username already exists for the selected role');
    }
  }

  if (payload.email) {
    const clash = await prisma.user.findFirst({
      where: { email: payload.email, NOT: { id } },
    });
    if (clash) throw new ConflictError('Another user already uses this email');
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      ...(payload.fullName !== undefined ? { fullName: payload.fullName } : {}),
      ...(payload.email !== undefined ? { email: payload.email } : {}),
      ...(payload.phone !== undefined ? { phone: payload.phone } : {}),
      ...(payload.roleId !== undefined ? { roleId: payload.roleId } : {}),
    },
    include: { role: true },
  });

  await writeAudit({
    userId: actorId,
    action: 'user.update',
    entity: 'User',
    entityId: id,
    before: { fullName: before.fullName, email: before.email, phone: before.phone, role: before.role.name },
    after: { fullName: updated.fullName, email: updated.email, phone: updated.phone, role: updated.role.name },
  });

  return serializeUser(updated);
}

export async function setUserActive(id: string, isActive: boolean, actorId: string) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new NotFoundError('User not found');
  if (id === actorId && !isActive) {
    throw new ConflictError('You cannot deactivate your own account');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.user.update({ where: { id }, data: { isActive }, include: { role: true } });
    if (!isActive) {
      await tx.userSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return result;
  });

  await writeAudit({
    userId: actorId,
    action: isActive ? 'user.activate' : 'user.deactivate',
    entity: 'User',
    entityId: id,
    summary: `${isActive ? 'Activated' : 'Deactivated'} user ${user.username}`,
  });

  return serializeUser(updated);
}

export async function resetUserPassword(
  id: string,
  newPassword: string,
  mustChangePassword: boolean,
  actorId: string,
) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new NotFoundError('User not found');

  await prisma.$transaction([
    prisma.user.update({
      where: { id },
      data: {
        passwordHash: await hashPassword(newPassword),
        mustChangePassword,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    }),
    prisma.userSession.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  await writeAudit({
    userId: actorId,
    action: 'user.password.reset',
    entity: 'User',
    entityId: id,
    summary: `Password reset for ${user.username}`,
  });

  return { success: true };
}
