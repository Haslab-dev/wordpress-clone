import { Hono } from 'hono';
import type { Env } from '../../env';
import { generateId } from '../../modules/core';
import { and, createDb, desc, eq, media } from '../../db';
import { validateUploadBytes } from '../../modules/security';
import { requireCap, type AppVariables } from '../../middleware/auth';

export const mediaRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

mediaRoutes.get('/', async (c) => {
  const siteId = c.get('siteId');
  const db = createDb(c.env.DB);
  const items = await db
    .select()
    .from(media)
    .where(eq(media.siteId, siteId))
    .orderBy(desc(media.createdAt))
    .limit(100);

  return c.json({
    items: items.map((m) => ({
      ...m,
      url: `/api/media/file/${m.r2Key}`,
    })),
  });
});

mediaRoutes.post('/upload', async (c) => {
  const userOrRes = requireCap(c, 'upload_files');
  if (userOrRes instanceof Response) return userOrRes;

  const formData = await c.req.formData();
  const rawFile = formData.get('file') as unknown;
  if (
    !rawFile ||
    typeof rawFile === 'string' ||
    typeof (rawFile as { arrayBuffer?: unknown }).arrayBuffer !== 'function'
  ) {
    return c.json({ error: 'file field is required' }, 400);
  }
  const file = rawFile as {
    name: string;
    type: string;
    size: number;
    arrayBuffer: () => Promise<ArrayBuffer>;
  };

  const altText = String(formData.get('altText') ?? '');
  const caption = String(formData.get('caption') ?? '');
  const siteId = c.get('siteId');
  const id = generateId();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const r2Key = `${siteId}/${new Date().toISOString().slice(0, 7)}/${id}-${safeName}`;

  const rawBuffer = await file.arrayBuffer();
  const mimeType = file.type || 'application/octet-stream';
  const guard = validateUploadBytes(rawBuffer, mimeType);
  if (!guard.valid) {
    return c.json({ error: guard.reason ?? 'Blocked file upload' }, 400);
  }
  const uploadBuffer = guard.sanitizedBuffer ?? rawBuffer;

  await c.env.BUCKET.put(r2Key, uploadBuffer, {
    httpMetadata: {
      contentType: mimeType,
    },
  });

  const db = createDb(c.env.DB);
  const record = {
    id,
    siteId,
    r2Key,
    cfImageId: null,
    filename: file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    width: null,
    height: null,
    altText,
    caption,
    uploadedBy: userOrRes.id,
    createdAt: Date.now(),
  };

  await db.insert(media).values(record);

  return c.json(
    {
      item: { ...record, url: `/api/media/file/${r2Key}` },
    },
    201,
  );
});

mediaRoutes.get('/file/*', async (c) => {
  const key = c.req.path.replace(/^\/api\/media\/file\//, '');
  if (!key) return c.json({ error: 'Missing key' }, 400);

  const object = await c.env.BUCKET.get(key);
  if (!object) return c.json({ error: 'Not found' }, 404);

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('cache-control', 'public, max-age=31536000, immutable');

  return new Response(object.body, { headers });
});

mediaRoutes.delete('/:id', async (c) => {
  const userOrRes = requireCap(c, 'upload_files');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const id = c.req.param('id');
  const db = createDb(c.env.DB);

  const [item] = await db
    .select()
    .from(media)
    .where(and(eq(media.id, id), eq(media.siteId, siteId)))
    .limit(1);

  if (!item) return c.json({ error: 'Not found' }, 404);

  await c.env.BUCKET.delete(item.r2Key);
  await db.delete(media).where(eq(media.id, id));
  return c.json({ deleted: true });
});
