import { Hono } from 'hono';
import type { Env } from '../../env';
import { generateId, slugify } from '../../modules/core';
import { and, createDb, eq, taxonomies, terms } from '../../db';
import { requireCap, type AppVariables } from '../../middleware/auth';

export const taxonomyRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

taxonomyRoutes.get('/', async (c) => {
  const siteId = c.get('siteId');
  const db = createDb(c.env.DB);
  const taxList = await db.select().from(taxonomies).where(eq(taxonomies.siteId, siteId));
  const allTerms = await db.select().from(terms);
  return c.json({
    items: taxList.map((t) => ({
      ...t,
      terms: allTerms.filter((term) => term.taxonomyId === t.id),
    })),
  });
});

taxonomyRoutes.post('/terms', async (c) => {
  const userOrRes = requireCap(c, 'manage_categories');
  if (userOrRes instanceof Response) return userOrRes;

  const body = await c.req.json<{
    taxonomyId: string;
    name: string;
    slug?: string;
    description?: string;
    parentId?: string | null;
  }>();

  if (!body.taxonomyId || !body.name?.trim()) {
    return c.json({ error: 'taxonomyId and name are required' }, 400);
  }

  const db = createDb(c.env.DB);
  const id = generateId();
  const record = {
    id,
    taxonomyId: body.taxonomyId,
    slug: slugify(body.slug || body.name) || id.slice(0, 8),
    name: body.name.trim(),
    description: body.description ?? '',
    parentId: body.parentId ?? null,
  };

  await db.insert(terms).values(record);
  return c.json({ item: record }, 201);
});

taxonomyRoutes.delete('/terms/:id', async (c) => {
  const userOrRes = requireCap(c, 'manage_categories');
  if (userOrRes instanceof Response) return userOrRes;

  const id = c.req.param('id');
  const db = createDb(c.env.DB);
  await db.delete(terms).where(and(eq(terms.id, id)));
  return c.json({ deleted: true });
});
