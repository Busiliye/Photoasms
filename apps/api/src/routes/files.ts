import type { FastifyInstance } from 'fastify';
import { LocalStorageProvider } from '@photoasms/providers';
import type { Ctx } from '@photoasms/services';

/** Serves private local files through short-lived signed links (S3 uses presigned URLs instead). */
export function fileRoutes(app: FastifyInstance, ctx: Ctx) {
  app.get<{ Params: { key: string }; Querystring: { exp?: string; sig?: string } }>('/files/:key', { schema: { hide: true } }, async (req, reply) => {
    const storage = ctx.storage;
    if (!(storage instanceof LocalStorageProvider)) return reply.status(404).send();
    const key = decodeURIComponent(req.params.key);
    if (!storage.verify(key, Number(req.query.exp), String(req.query.sig ?? ''))) return reply.status(403).send({ error: { code: 'forbidden', message: 'This link has expired' } });
    // Encrypted documents are never served raw: only import reports and exports use this route.
    if (key.startsWith('documents/')) return reply.status(403).send({ error: { code: 'forbidden', message: 'Not available' } });
    const data = await storage.get(key);
    const name = key.split('/').pop() ?? 'file';
    return reply.header('Content-Type', name.endsWith('.csv') ? 'text/csv; charset=utf-8' : 'application/octet-stream').header('Content-Disposition', `attachment; filename="${name}"`).header('Cache-Control', 'private, no-store').send(data);
  });
}
