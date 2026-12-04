import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis;

/**
 * Singleton PrismaClient to avoid exhausting MongoDB connections
 * across serverless invocations and local hot-reloads.
 */
export const prisma =
  globalForPrisma.__employeePortalPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__employeePortalPrisma = prisma;
}

export default prisma;
