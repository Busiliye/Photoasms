import { PrismaClient } from '@prisma/client';

export * from '@prisma/client';

const g = globalThis as unknown as { __photoasmsPrisma?: PrismaClient };

/** Shared Prisma client (one per process). */
/** Same default as @photoasms/config, so local runs work without a .env file (bundlers may not pass process.env changes to Prisma). */
const DEFAULT_DATABASE_URL = 'postgres://photoasms:photoasms@localhost:5432/photoasms';
export const prisma: PrismaClient = g.__photoasmsPrisma ?? new PrismaClient({ log: ['warn', 'error'], datasourceUrl: process.env.DATABASE_URL || DEFAULT_DATABASE_URL });
if (process.env.NODE_ENV !== 'production') g.__photoasmsPrisma = prisma;

export type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>;
