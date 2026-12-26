// Runs the Prisma CLI with the repository's .env loaded (Prisma only looks next to the schema),
// and the same local default DATABASE_URL as @photoasms/config, so `pnpm db:migrate` works from the root.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const envFile = path.join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
process.env.DATABASE_URL ||= 'postgres://photoasms:photoasms@localhost:5432/photoasms';
const r = spawnSync('prisma', process.argv.slice(2), { stdio: 'inherit', shell: process.platform === 'win32', env: process.env });
process.exit(r.status ?? 1);
