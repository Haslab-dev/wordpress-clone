import { createRouter } from '../../lib/kilat';
import { bumpCacheEpoch, getCacheEpoch, purgeEdgeUrls } from '../../modules/cache';
import { createDb } from '../../db';
import { logAuditEvent } from '../../modules/security';
import { requireCap } from '../../middleware/auth';

export const cacheRoutes = createRouter();

cacheRoutes.get('/status', async (c) => {
  const siteId = (c.state.siteId as string);
  const epoch = await getCacheEpoch(c.env.KV, siteId);
  const lastPurge = await c.env.KV.get(`cache:last_purge:${siteId}`);
  return c.json({
    epoch,
    lastPurge: lastPurge ? Number(lastPurge) : null,
  });
});

cacheRoutes.post('/purge', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const body = await c.req.json<{ urls?: string[] }>().catch(() => ({} as { urls?: string[] }));

  let purgedUrls: string[] = [];
  if (body.urls?.length) {
    purgedUrls = await purgeEdgeUrls(body.urls);
  }
  const epoch = await bumpCacheEpoch(c.env.KV, siteId);
  await c.env.KV.put(`cache:last_purge:${siteId}`, String(Date.now()));

  const db = createDb(c.env.DB);
  await logAuditEvent(db, {
    siteId,
    userId: userOrRes.id,
    action: 'cache.purge',
    targetType: 'cache',
    targetId: String(epoch),
    ip: c.req.header('CF-Connecting-IP'),
    metadata: { urls: body.urls ?? ['*'] },
  });

  return c.json({ ok: true, epoch, purgedUrls });
});
