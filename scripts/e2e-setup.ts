/** Creates fresh accounts for the browser tests and prints them as JSON. Development databases only. */
import { prisma } from '@photoasms/db';
import { auth, createContext, MemoryQueue, SYSTEM } from '@photoasms/services';

if (process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production') throw new Error('Refusing to run e2e setup against production');
const ctx = createContext({ queue: new MemoryQueue() });
const run = Date.now().toString(36);
const password = 'E2e-Passw0rd-2027';
const staff = await auth.createStaff(ctx, SYSTEM, { email: `e2e-admin-${run}@photoasms.local`, name: 'E2E Admin', role: 'super_admin', password });
console.info(JSON.stringify({ adminEmail: staff.email, password }));
await prisma.$disconnect();
