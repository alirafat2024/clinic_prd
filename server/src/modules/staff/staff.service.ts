import { prisma } from '../../lib/prisma';

/**
 * Minimal staff directory used by scheduling and reception screens to populate
 * doctor selectors. Only non-sensitive identity fields are exposed.
 */
export interface StaffOption {
  id: string;
  fullName: string;
  roleName: string;
  roleLabel: string;
}

export async function listDoctors(): Promise<StaffOption[]> {
  const users = await prisma.user.findMany({
    where: { isActive: true, role: { name: 'DOCTOR' } },
    select: {
      id: true,
      fullName: true,
      role: { select: { name: true, label: true } },
    },
    orderBy: { fullName: 'asc' },
  });

  return users.map((user) => ({
    id: user.id,
    fullName: user.fullName,
    roleName: user.role.name,
    roleLabel: user.role.label,
  }));
}
