import { Hono } from 'hono';
import { restoreSiteBackup, runSiteBackup } from '../../modules/backup';
import type { Env } from '../../env';
import { generateId } from '../../modules/core';
import { and, backups, createDb, desc, eq } from '../../db';
import { requireCap, type AppVariables } from '../../middleware/auth';

export const backupRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

backupRoutes.get('/list', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const db = createDb(c.env.DB);
  const items = await db
    .select()
    .from(backups)
    .where(eq(backups.siteId, siteId))
    .orderBy(desc(backups.createdAt))
    .limit(50);

  return c.json({ items });
});

backupRoutes.post('/trigger', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const backupId = generateId();
  const sync = c.req.query('sync') !== 'false';

  if (sync) {
    const result = await runSiteBackup(c.env, {
      backupId,
      siteId,
      trigger: 'manual',
      keepLast: 10,
    });
    return c.json(result, 201);
  }

  await c.env.BACKUP_WORKFLOW.create({
    id: backupId,
    params: { backupId, siteId, trigger: 'manual', includeMediaManifest: true },
  });
  return c.json({ ok: true, backupId, status: 'running' }, 202);
});

backupRoutes.get('/:id/download', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const id = c.req.param('id');
  const db = createDb(c.env.DB);

  const [bk] = await db
    .select()
    .from(backups)
    .where(and(eq(backups.id, id), eq(backups.siteId, siteId)))
    .limit(1);

  if (!bk) return c.json({ error: 'Backup not found' }, 404);
  const obj = await c.env.BUCKET.get(bk.r2Key);
  if (!obj) return c.json({ error: 'Archive missing in R2' }, 404);

  return new Response(obj.body, {
    headers: {
      'content-type': 'application/gzip',
      'content-disposition': `attachment; filename="backup-${bk.id}.wpc.json.gz"`,
    },
  });
});

backupRoutes.post('/:id/restore', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const id = c.req.param('id');
  const result = await restoreSiteBackup(c.env, id);
  return c.json({ ok: true, ...result });
});

backupRoutes.delete('/:id', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const id = c.req.param('id');
  const db = createDb(c.env.DB);

  const [bk] = await db
    .select()
    .from(backups)
    .where(and(eq(backups.id, id), eq(backups.siteId, siteId)))
    .limit(1);

  if (bk) {
    await c.env.BUCKET.delete(bk.r2Key).catch(() => null);
    await db.delete(backups).where(eq(backups.id, id));
  }
  return c.json({ deleted: true });
});
