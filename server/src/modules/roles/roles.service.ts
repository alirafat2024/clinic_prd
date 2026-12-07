import { writeAudit } from '../../lib/audit';
import { BadRequestError, ConflictError, NotFoundError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';

export async function listRoles() {
  const roles = await prisma.role.findMany({
    include: { permissions: { select: { key: true } }, _count: { select: { users: true } } },
    orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
  });
  return roles.map((role) => ({
    id: role.id,
    name: role.name,
    label: role.label,
    description: role.description,
    isSystem: role.isSystem,
    userCount: role._count.users,
    permissions: role.permissions.map((permission) => permission.key),
  }));
}

export async function createRole(
  payload: { name: string; label: string; description?: string; permissions: string[] },
  actorId: string,
) {
  const exists = await prisma.role.findUnique({ where: { name: payload.name } });
  if (exists) throw new ConflictError('A role with this name already exists');

  const permissions = await prisma.permission.findMany({
    where: { key: { in: payload.permissions } },
    select: { id: true },
  });

  const role = await prisma.role.create({
    data: {
      name: payload.name,
      label: payload.label,
      description: payload.description ?? null,
      permissions: { connect: permissions.map((permission) => ({ id: permission.id })) },
    },
    include: { permissions: { select: { key: true } } },
  });

  await writeAudit({
    userId: actorId,
    action: 'role.create',
    entity: 'Role',
    entityId: role.id,
    summary: `Created role ${role.name}`,
    after: { name: role.name, label: role.label, permissions: payload.permissions },
  });

  return { ...role, permissions: role.permissions.map((permission) => permission.key) };
}

export async function updateRole(
  id: string,
  payload: { label?: string; description?: string; permissions?: string[] },
  actorId: string,
) {
  const role = await prisma.role.findUnique({
    where: { id },
    include: { permissions: { select: { key: true } } },
  });
  if (!role) throw new NotFoundError('Role not found');
  if (role.isSystem && payload.permissions) {
    // System roles may still be tuned, but the SYSTEM_ADMIN role must keep full access.
    if (role.name === 'SYSTEM_ADMIN') {
      throw new BadRequestError('The System Administrator role permissions cannot be changed');
    }
  }

  const data: Parameters<typeof prisma.role.update>[0]['data'] = {
    ...(payload.label !== undefined ? { label: payload.label } : {}),
    ...(payload.description !== undefined ? { description: payload.description } : {}),
  };

  if (payload.permissions) {
    data.permissions = {
      set: [],
      connect: (
        await prisma.permission.findMany({
          where: { key: { in: payload.permissions } },
          select: { id: true },
        })
      ).map((permission) => ({ id: permission.id })),
    };
  }

  const updated = await prisma.role.update({
    where: { id },
    data,
    include: { permissions: { select: { key: true } } },
  });

  await writeAudit({
    userId: actorId,
    action: 'role.update',
    entity: 'Role',
    entityId: id,
    before: { label: role.label, permissions: role.permissions.map((permission) => permission.key) },
    after: { label: updated.label, permissions: updated.permissions.map((permission) => permission.key) },
  });

  return { ...updated, permissions: updated.permissions.map((permission) => permission.key) };
}

export async function deleteRole(id: string, actorId: string) {
  const role = await prisma.role.findUnique({ where: { id }, include: { _count: { select: { users: true } } } });
  if (!role) throw new NotFoundError('Role not found');
  if (role.isSystem) throw new BadRequestError('System roles cannot be deleted');
  if (role._count.users > 0) throw new ConflictError('Reassign users before deleting this role');

  await prisma.role.delete({ where: { id } });
  await writeAudit({
    userId: actorId,
    action: 'role.delete',
    entity: 'Role',
    entityId: id,
    summary: `Deleted role ${role.name}`,
  });
  return { success: true };
}

export async function listPermissionCatalog() {
  return prisma.permission.findMany({
    orderBy: [{ module: 'asc' }, { action: 'asc' }],
    select: { id: true, key: true, module: true, action: true, description: true },
  });
}
