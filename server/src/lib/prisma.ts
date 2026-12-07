import { PrismaClient } from '@prisma/client';
import { env } from '../config/env';

const globalForPrisma = globalThis as unknown as { __clinicPrisma?: PrismaClient };

/**
 * Only warnings and errors are logged (never query values) so patient data can
 * never leak into application logs.
 */
export const prisma =
  globalForPrisma.__clinicPrisma ??
  new PrismaClient({
    log: env.isDevelopment ? ['warn', 'error'] : ['error'],
  });

// Reuse the client across hot reloads in development.
if (!env.isProduction) {
  globalForPrisma.__clinicPrisma = prisma;
}

export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect();
}

export type DbClient = typeof prisma;
