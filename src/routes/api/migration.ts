import { Hono } from 'hono';
import type { Env } from '../../env';
import {
  exportMigrationBundle,
  importMigrationBundle,
  importWxrXml,
} from '../../modules/migration';
import { requireCap, type AppVariables } from '../../middleware/auth';

export const migrationRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

migrationRoutes.post('/export', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const { r2Key, buffer } = await exportMigrationBundle(c.env, siteId);

  if (c.req.query('download') === 'true') {
    return new Response(buffer, {
      headers: {
        'content-type': 'application/gzip',
        'content-disposition': `attachment; filename="site-export-${Date.now()}.wpc.json.gz"`,
      },
    });
  }

  return c.json({
    ok: true,
    r2Key,
    sizeBytes: buffer.byteLength,
  });
});

migrationRoutes.post('/import', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const fd = await c.req.formData();
  const rawFile = fd.get('file') as unknown;
  const sourceDomain = String(fd.get('sourceDomain') ?? '');
  const targetDomain = String(fd.get('targetDomain') ?? '');

  if (
    !rawFile ||
    typeof rawFile === 'string' ||
    typeof (rawFile as { arrayBuffer?: unknown }).arrayBuffer !== 'function'
  ) {
    return c.json({ error: 'file (.wpc.json.gz) is required' }, 400);
  }

  const file = rawFile as { arrayBuffer: () => Promise<ArrayBuffer> };
  const result = await importMigrationBundle(c.env, {
    siteId,
    archiveBuffer: await file.arrayBuffer(),
    sourceDomain: sourceDomain || undefined,
    targetDomain: targetDomain || undefined,
  });

  return c.json({ ok: true, ...result });
});

migrationRoutes.post('/wxr-import', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const body = await c.req.json<{ xml: string }>();
  if (!body.xml?.trim()) {
    return c.json({ error: 'xml is required' }, 400);
  }

  const result = await importWxrXml(c.env, {
    siteId,
    authorId: userOrRes.id,
    xml: body.xml,
  });

  return c.json({ ok: true, ...result }, 201);
});
