import { PrismaClient } from '@prisma/client';

export * from '@prisma/client';

const g = globalThis as unknown as { __photoasmsPrisma?: PrismaClient };

/** Shared Prisma client (one per process). */
export const prisma: PrismaClient = g.__photoasmsPrisma ?? new PrismaClient({ log: ['warn', 'error'] });
if (process.env.NODE_ENV !== 'production') g.__photoasmsPrisma = prisma;

export type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>;
