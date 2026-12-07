import type { Permission, Role, User } from '@prisma/client';
import type { SessionUser } from '@clinic/shared';

export type UserWithRole = User & { role: Role & { permissions: Permission[] } };

export const REFRESH_COOKIE_NAME = 'clinic_refresh';

export function toSessionUser(user: UserWithRole): SessionUser {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    avatarPath: user.avatarPath,
    role: {
      id: user.role.id,
      name: user.role.name,
      label: user.role.label,
    },
    permissions: user.role.permissions.map((permission) => permission.key),
    mustChangePassword: user.mustChangePassword,
  };
}
