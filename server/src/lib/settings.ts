import { prisma } from './prisma';

/** Clinic settings are a singleton row keyed "default". */
export async function getClinicSettings() {
  const existing = await prisma.clinicSetting.findUnique({ where: { id: 'default' } });
  if (existing) return existing;
  return prisma.clinicSetting.create({ data: { id: 'default' } });
}
