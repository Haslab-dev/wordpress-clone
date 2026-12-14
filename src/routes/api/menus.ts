import { Hono } from 'hono';
import type { Env } from '../../env';
import { generateId, type MenuItemNode } from '../../modules/core';
import { and, createDb, eq, menus } from '../../db';
import { requireCap, type AppVariables } from '../../middleware/auth';

export const menuRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

menuRoutes.get('/', async (c) => {
  const siteId = c.get('siteId');
  const db = createDb(c.env.DB);
  const items = await db.select().from(menus).where(eq(menus.siteId, siteId));
  return c.json({
    items: items.map((m) => ({
      ...m,
      items: JSON.parse(m.itemsJson) as MenuItemNode[],
    })),
  });
});

menuRoutes.get('/:location', async (c) => {
  const siteId = c.get('siteId');
  const location = c.req.param('location');
  const cacheKey = `menu:${siteId}:${location}`;

  const cached = await c.env.KV.get(cacheKey);
  if (cached) {
    return c.json({ location, items: JSON.parse(cached) as MenuItemNode[] });
  }

  const db = createDb(c.env.DB);
  const [menu] = await db
    .select()
    .from(menus)
    .where(and(eq(menus.siteId, siteId), eq(menus.location, location)))
    .limit(1);

  if (!menu) return c.json({ location, items: [] });

  await c.env.KV.put(cacheKey, menu.itemsJson, { expirationTtl: 3600 });
  return c.json({ location, items: JSON.parse(menu.itemsJson) as MenuItemNode[] });
});

menuRoutes.put('/:location', async (c) => {
  const userOrRes = requireCap(c, 'manage_menus');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const location = c.req.param('location');
  const body = await c.req.json<{ name?: string; items: MenuItemNode[] }>();
  const itemsJson = JSON.stringify(body.items ?? []);
  const db = createDb(c.env.DB);

  await db
    .insert(menus)
    .values({
      id: generateId(),
      siteId,
      name: body.name || `${location} Menu`,
      location,
      itemsJson,
    })
    .onConflictDoUpdate({
      target: [menus.siteId, menus.location],
      set: { name: body.name || `${location} Menu`, itemsJson },
    });

  await c.env.KV.put(`menu:${siteId}:${location}`, itemsJson, { expirationTtl: 3600 });
  return c.json({ ok: true, location, items: body.items ?? [] });
});
