import { Hono } from 'hono';
import type { Env } from '../../env';
import { generateId } from '../../modules/core';
import { and, contents, createDb, desc, eq, redirects } from '../../db';
import { analyzeSeo, generateRobotsTxt, generateSitemapXml } from '../../modules/seo';
import { requireCap, type AppVariables } from '../../middleware/auth';

export const seoRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

seoRoutes.post('/analyze', async (c) => {
  const body = await c.req.json<{
    title: string;
    metaDescription?: string;
    focusKeyword?: string;
    slug?: string;
    bodyHtml?: string;
  }>();

  const result = analyzeSeo({
    title: body.title ?? '',
    metaDescription: body.metaDescription ?? '',
    focusKeyword: body.focusKeyword ?? '',
    slug: body.slug ?? '',
    bodyHtml: body.bodyHtml ?? '',
  });

  return c.json(result);
});

seoRoutes.get('/redirects', async (c) => {
  const siteId = c.get('siteId');
  const db = createDb(c.env.DB);
  const items = await db
    .select()
    .from(redirects)
    .where(eq(redirects.siteId, siteId))
    .orderBy(desc(redirects.createdAt));

  return c.json({ items });
});

seoRoutes.get('/redirect-lookup', async (c) => {
  const siteId = c.get('siteId');
  const path = c.req.query('path');
  if (!path) return c.json({ match: null });

  const cached = await c.env.KV.get(`redirect:${siteId}:${path}`);
  if (cached) {
    return c.json({ match: JSON.parse(cached) as { targetUrl: string; statusCode: number } });
  }

  const db = createDb(c.env.DB);
  const [row] = await db
    .select()
    .from(redirects)
    .where(and(eq(redirects.siteId, siteId), eq(redirects.sourcePath, path)))
    .limit(1);

  if (!row) return c.json({ match: null });

  const payload = { targetUrl: row.targetUrl, statusCode: row.statusCode };
  await c.env.KV.put(`redirect:${siteId}:${path}`, JSON.stringify(payload));
  return c.json({ match: payload });
});

seoRoutes.post('/redirects', async (c) => {
  const userOrRes = requireCap(c, 'manage_redirects');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const body = await c.req.json<{
    sourcePath: string;
    targetUrl: string;
    statusCode?: number;
  }>();

  if (!body.sourcePath || !body.targetUrl) {
    return c.json({ error: 'sourcePath and targetUrl are required' }, 400);
  }

  const sourcePath = body.sourcePath.startsWith('/') ? body.sourcePath : `/${body.sourcePath}`;
  const statusCode = body.statusCode ?? 301;
  const db = createDb(c.env.DB);
  const id = generateId();

  await db
    .insert(redirects)
    .values({
      id,
      siteId,
      sourcePath,
      targetUrl: body.targetUrl,
      statusCode,
      hits: 0,
      createdAt: Date.now(),
    })
    .onConflictDoUpdate({
      target: [redirects.siteId, redirects.sourcePath],
      set: { targetUrl: body.targetUrl, statusCode },
    });

  await c.env.KV.put(
    `redirect:${siteId}:${sourcePath}`,
    JSON.stringify({ targetUrl: body.targetUrl, statusCode }),
  );

  return c.json({ ok: true, id, sourcePath, targetUrl: body.targetUrl, statusCode }, 201);
});

seoRoutes.delete('/redirects/:id', async (c) => {
  const userOrRes = requireCap(c, 'manage_redirects');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const id = c.req.param('id');
  const db = createDb(c.env.DB);

  const [existing] = await db
    .select()
    .from(redirects)
    .where(and(eq(redirects.id, id), eq(redirects.siteId, siteId)))
    .limit(1);

  if (existing) {
    await c.env.KV.delete(`redirect:${siteId}:${existing.sourcePath}`);
    await db.delete(redirects).where(eq(redirects.id, id));
  }

  return c.json({ deleted: true });
});

seoRoutes.get('/sitemap.xml', async (c) => {
  const siteId = c.get('siteId');
  const siteUrl = (c.env.SITE_URL || 'http://localhost:4321').replace(/\/$/, '');
  const db = createDb(c.env.DB);

  const published = await db
    .select({
      slug: contents.slug,
      type: contents.type,
      updatedAt: contents.updatedAt,
    })
    .from(contents)
    .where(and(eq(contents.siteId, siteId), eq(contents.status, 'published')))
    .orderBy(desc(contents.publishedAt))
    .limit(1000);

  const xml = generateSitemapXml([
    { loc: `${siteUrl}/`, changefreq: 'daily', priority: 1.0 },
    ...published.map((item) => ({
      loc: `${siteUrl}/${item.slug}`,
      lastmod: new Date(item.updatedAt).toISOString(),
      changefreq: 'weekly' as const,
      priority: item.type === 'page' ? 0.8 : 0.7,
    })),
  ]);

  return new Response(xml, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=300',
    },
  });
});

seoRoutes.get('/robots.txt', (c) => {
  const siteUrl = c.env.SITE_URL || 'http://localhost:4321';
  return new Response(generateRobotsTxt(siteUrl), {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
});
