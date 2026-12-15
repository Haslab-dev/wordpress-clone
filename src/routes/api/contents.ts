import { createRouter } from '../../lib/kilat';
import {
  generateId,
  hasCapability,
  hooks,
  slugify,
  type ContentStatus,
  type EditorMode,
} from '../../modules/core';
import {
  and,
  contentRevisions,
  contents,
  contentTerms,
  createDb,
  desc,
  eq,
  redirects,
  seoMeta,
  sql,
  terms,
} from '../../db';
import { requireCap, type AuthUser } from '../../middleware/auth';

export const contentRoutes = createRouter();

/**
 * List contents with optional type, status, and FTS5 search (`q`).
 */
contentRoutes.get('/', async (c) => {
  const siteId = (c.state.siteId as string);
  const user = (c.state.user as AuthUser | null);
  const type = c.req.query('type');
  const status = c.req.query('status') as ContentStatus | undefined;
  const q = c.req.query('q')?.trim();
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') ?? 20)));
  const offset = Math.max(0, Number(c.req.query('offset') ?? 0));

  const db = createDb(c.env.DB);

  // Public callers only see published contents
  const effectiveStatus: ContentStatus | undefined = user ? status : 'published';

  if (q) {
    const ftsQuery = q
      .replace(/[^\w\s-]/g, ' ')
      .trim()
      .split(/\s+/)
      .map((w: string) => `"${w}"*`)
      .join(' ');

    if (ftsQuery) {
      const rows = await db.all(sql`
        SELECT c.*
        FROM contents_fts f
        INNER JOIN contents c ON c.id = f.content_id
        WHERE f.site_id = ${siteId}
          AND contents_fts MATCH ${ftsQuery}
          ${type ? sql`AND c.type = ${type}` : sql``}
          ${effectiveStatus ? sql`AND c.status = ${effectiveStatus}` : sql``}
        ORDER BY c.published_at DESC, c.created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `);
      return c.json({ items: rows, limit, offset });
    }
  }

  const conditions = [eq(contents.siteId, siteId)];
  if (type) conditions.push(eq(contents.type, type));
  if (effectiveStatus) conditions.push(eq(contents.status, effectiveStatus));

  const items = await db
    .select()
    .from(contents)
    .where(and(...conditions))
    .orderBy(desc(contents.publishedAt), desc(contents.createdAt))
    .limit(limit)
    .offset(offset);

  return c.json({ items, limit, offset });
});

/**
 * Public fetch by slug (returns content + seo_meta + terms).
 */
contentRoutes.get('/by-slug/:slug', async (c) => {
  const siteId = (c.state.siteId as string);
  const slug = c.req.param('slug') ?? '';
  const type = c.req.query('type');
  const user = (c.state.user as AuthUser | null);

  const db = createDb(c.env.DB);
  const conditions = [eq(contents.siteId, siteId), eq(contents.slug, slug)];
  if (type) conditions.push(eq(contents.type, type));
  if (!user) conditions.push(eq(contents.status, 'published'));

  const [item] = await db.select().from(contents).where(and(...conditions)).limit(1);
  if (!item) return c.json({ error: 'Not found' }, 404);

  const [seo] = await db
    .select()
    .from(seoMeta)
    .where(eq(seoMeta.contentId, item.id))
    .limit(1);

  const assignedTerms = await db
    .select({ id: terms.id, slug: terms.slug, name: terms.name, taxonomyId: terms.taxonomyId })
    .from(contentTerms)
    .innerJoin(terms, eq(contentTerms.termId, terms.id))
    .where(eq(contentTerms.contentId, item.id));

  return c.json({ item, seo: seo ?? null, terms: assignedTerms });
});

contentRoutes.get('/:id', async (c) => {
  const siteId = (c.state.siteId as string);
  const id = c.req.param('id') ?? '';
  const db = createDb(c.env.DB);

  const [item] = await db
    .select()
    .from(contents)
    .where(and(eq(contents.id, id), eq(contents.siteId, siteId)))
    .limit(1);

  if (!item) return c.json({ error: 'Not found' }, 404);

  const [seo] = await db
    .select()
    .from(seoMeta)
    .where(eq(seoMeta.contentId, item.id))
    .limit(1);

  const assignedTerms = await db
    .select({ id: terms.id, slug: terms.slug, name: terms.name, taxonomyId: terms.taxonomyId })
    .from(contentTerms)
    .innerJoin(terms, eq(contentTerms.termId, terms.id))
    .where(eq(contentTerms.contentId, item.id));

  return c.json({ item, seo: seo ?? null, terms: assignedTerms });
});

interface UpsertContentPayload {
  type?: string;
  status?: ContentStatus;
  slug?: string;
  title: string;
  excerpt?: string;
  editorMode?: EditorMode;
  bodyHtml?: string;
  bodyJson?: string | null;
  builderJson?: string | null;
  featuredMediaId?: string | null;
  parentId?: string | null;
  publishedAt?: number | null;
  metaJson?: string;
  termIds?: string[];
  seo?: {
    focusKeyword?: string;
    titleTemplate?: string;
    metaDescription?: string;
    canonicalUrl?: string;
    robots?: string;
    ogTitle?: string;
    ogDescription?: string;
    schemaType?: string;
  };
}

contentRoutes.post('/', async (c) => {
  const userOrRes = requireCap(c, 'edit_posts');
  if (userOrRes instanceof Response) return userOrRes;

  const body = await c.req.json<UpsertContentPayload>();
  if (!body.title?.trim()) {
    return c.json({ error: 'title is required' }, 400);
  }

  let status: ContentStatus = body.status ?? 'draft';
  if (status === 'published' && !hasCapability(userOrRes.role, 'publish_posts')) {
    status = 'pending';
  }

  const siteId = (c.state.siteId as string);
  const db = createDb(c.env.DB);
  const now = Date.now();
  const id = generateId();
  const baseSlug = slugify(body.slug || body.title) || `post-${id.slice(0, 8)}`;
  const type = body.type || 'post';

  // Ensure slug uniqueness per site + type
  const existingSlug = await db
    .select({ id: contents.id })
    .from(contents)
    .where(and(eq(contents.siteId, siteId), eq(contents.type, type), eq(contents.slug, baseSlug)))
    .limit(1);
  const slug = existingSlug.length > 0 ? `${baseSlug}-${id.slice(-6)}` : baseSlug;

  const publishedAt =
    status === 'published' ? (body.publishedAt ?? now) : (body.publishedAt ?? null);

  const record = {
    id,
    siteId,
    type,
    status,
    slug,
    title: body.title.trim(),
    excerpt: body.excerpt ?? '',
    editorMode: body.editorMode ?? 'block',
    bodyHtml: body.bodyHtml ?? '',
    bodyJson: body.bodyJson ?? null,
    builderJson: body.builderJson ?? null,
    featuredMediaId: body.featuredMediaId ?? null,
    authorId: userOrRes.id,
    parentId: body.parentId ?? null,
    publishedAt,
    metaJson: body.metaJson ?? '{}',
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(contents).values(record);

  await db.insert(contentRevisions).values({
    id: generateId(),
    contentId: id,
    authorId: userOrRes.id,
    snapshotJson: JSON.stringify(record),
    createdAt: now,
  });

  if (body.termIds?.length) {
    await db
      .insert(contentTerms)
      .values(body.termIds.map((termId) => ({ contentId: id, termId })));
  }

  if (body.seo) {
    await db.insert(seoMeta).values({
      contentId: id,
      focusKeyword: body.seo.focusKeyword ?? '',
      titleTemplate: body.seo.titleTemplate ?? '',
      metaDescription: body.seo.metaDescription ?? '',
      canonicalUrl: body.seo.canonicalUrl ?? '',
      robots: body.seo.robots ?? 'index,follow',
      ogTitle: body.seo.ogTitle ?? '',
      ogDescription: body.seo.ogDescription ?? '',
      twitterCard: 'summary_large_image',
      schemaType: body.seo.schemaType ?? 'Article',
      schemaJson: '{}',
      updatedAt: now,
    });
  }

  await hooks.doAction('content:saved', record);
  return c.json({ item: record }, 201);
});

contentRoutes.patch('/:id', async (c) => {
  const userOrRes = requireCap(c, 'edit_posts');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const id = c.req.param('id') ?? '';
  const db = createDb(c.env.DB);

  const [existing] = await db
    .select()
    .from(contents)
    .where(and(eq(contents.id, id), eq(contents.siteId, siteId)))
    .limit(1);

  if (!existing) return c.json({ error: 'Not found' }, 404);
  if (
    existing.authorId !== userOrRes.id &&
    !hasCapability(userOrRes.role, 'edit_others_posts')
  ) {
    return c.json({ error: 'Cannot edit others posts' }, 403);
  }

  const body = await c.req.json<Partial<UpsertContentPayload>>();
  const now = Date.now();
  let nextStatus = body.status ?? existing.status;
  if (nextStatus === 'published' && !hasCapability(userOrRes.role, 'publish_posts')) {
    nextStatus = 'pending';
  }

  const nextSlug = body.slug ? slugify(body.slug) : existing.slug;
  const nextPublishedAt =
    nextStatus === 'published'
      ? (body.publishedAt ?? existing.publishedAt ?? now)
      : (body.publishedAt ?? existing.publishedAt);

  const updated = {
    title: body.title?.trim() ?? existing.title,
    slug: nextSlug || existing.slug,
    status: nextStatus,
    excerpt: body.excerpt ?? existing.excerpt,
    editorMode: body.editorMode ?? existing.editorMode,
    bodyHtml: body.bodyHtml ?? existing.bodyHtml,
    bodyJson: body.bodyJson !== undefined ? body.bodyJson : existing.bodyJson,
    builderJson: body.builderJson !== undefined ? body.builderJson : existing.builderJson,
    featuredMediaId:
      body.featuredMediaId !== undefined ? body.featuredMediaId : existing.featuredMediaId,
    parentId: body.parentId !== undefined ? body.parentId : existing.parentId,
    publishedAt: nextPublishedAt,
    metaJson: body.metaJson ?? existing.metaJson,
    updatedAt: now,
  };

  await db.update(contents).set(updated).where(eq(contents.id, id));

  await db.insert(contentRevisions).values({
    id: generateId(),
    contentId: id,
    authorId: userOrRes.id,
    snapshotJson: JSON.stringify({ ...existing, ...updated }),
    createdAt: now,
  });

  // Auto-create 301 redirect in D1 + KV if published slug changed
  if (existing.status === 'published' && updated.slug !== existing.slug) {
    const oldPath = `/${existing.slug}`;
    const newPath = `/${updated.slug}`;
    await db
      .insert(redirects)
      .values({
        id: generateId(),
        siteId,
        sourcePath: oldPath,
        targetUrl: newPath,
        statusCode: 301,
        hits: 0,
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: [redirects.siteId, redirects.sourcePath],
        set: { targetUrl: newPath, statusCode: 301 },
      });

    await c.env.KV.put(
      `redirect:${siteId}:${oldPath}`,
      JSON.stringify({ targetUrl: newPath, statusCode: 301 }),
    );
  }

  if (body.termIds) {
    await db.delete(contentTerms).where(eq(contentTerms.contentId, id));
    if (body.termIds.length > 0) {
      await db
        .insert(contentTerms)
        .values(body.termIds.map((termId) => ({ contentId: id, termId })));
    }
  }

  if (body.seo) {
    await db
      .insert(seoMeta)
      .values({
        contentId: id,
        focusKeyword: body.seo.focusKeyword ?? '',
        titleTemplate: body.seo.titleTemplate ?? '',
        metaDescription: body.seo.metaDescription ?? '',
        canonicalUrl: body.seo.canonicalUrl ?? '',
        robots: body.seo.robots ?? 'index,follow',
        ogTitle: body.seo.ogTitle ?? '',
        ogDescription: body.seo.ogDescription ?? '',
        twitterCard: 'summary_large_image',
        schemaType: body.seo.schemaType ?? 'Article',
        schemaJson: '{}',
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: seoMeta.contentId,
        set: {
          focusKeyword: body.seo.focusKeyword ?? '',
          titleTemplate: body.seo.titleTemplate ?? '',
          metaDescription: body.seo.metaDescription ?? '',
          canonicalUrl: body.seo.canonicalUrl ?? '',
          robots: body.seo.robots ?? 'index,follow',
          ogTitle: body.seo.ogTitle ?? '',
          ogDescription: body.seo.ogDescription ?? '',
          schemaType: body.seo.schemaType ?? 'Article',
          updatedAt: now,
        },
      });
  }

  await hooks.doAction('content:saved', { ...existing, ...updated });
  return c.json({ item: { ...existing, ...updated } });
});

contentRoutes.delete('/:id', async (c) => {
  const userOrRes = requireCap(c, 'delete_posts');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const id = c.req.param('id') ?? '';
  const force = c.req.query('force') === 'true';
  const db = createDb(c.env.DB);

  const [existing] = await db
    .select()
    .from(contents)
    .where(and(eq(contents.id, id), eq(contents.siteId, siteId)))
    .limit(1);

  if (!existing) return c.json({ error: 'Not found' }, 404);
  if (
    existing.authorId !== userOrRes.id &&
    !hasCapability(userOrRes.role, 'delete_others_posts')
  ) {
    return c.json({ error: 'Forbidden' }, 403);
  }

  if (force || existing.status === 'trash') {
    await db.delete(contents).where(eq(contents.id, id));
    return c.json({ deleted: true });
  }

  await db
    .update(contents)
    .set({ status: 'trash', updatedAt: Date.now() })
    .where(eq(contents.id, id));
  return c.json({ trashed: true });
});

contentRoutes.get('/:id/revisions', async (c) => {
  const userOrRes = requireCap(c, 'edit_posts');
  if (userOrRes instanceof Response) return userOrRes;

  const id = c.req.param('id') ?? '';
  const db = createDb(c.env.DB);
  const items = await db
    .select()
    .from(contentRevisions)
    .where(eq(contentRevisions.contentId, id))
    .orderBy(desc(contentRevisions.createdAt))
    .limit(20);

  return c.json({ items });
});

contentRoutes.post('/:id/restore/:revId', async (c) => {
  const userOrRes = requireCap(c, 'edit_posts');
  if (userOrRes instanceof Response) return userOrRes;

  const id = c.req.param('id') ?? '';
  const revId = c.req.param('revId') ?? '';
  const db = createDb(c.env.DB);

  const [rev] = await db
    .select()
    .from(contentRevisions)
    .where(and(eq(contentRevisions.id, revId), eq(contentRevisions.contentId, id)))
    .limit(1);

  if (!rev) return c.json({ error: 'Revision not found' }, 404);
  const snap = JSON.parse(rev.snapshotJson) as Partial<typeof contents.$inferSelect>;

  await db
    .update(contents)
    .set({
      title: snap.title ?? 'Restored',
      excerpt: snap.excerpt ?? '',
      bodyHtml: snap.bodyHtml ?? '',
      bodyJson: snap.bodyJson ?? null,
      builderJson: snap.builderJson ?? null,
      updatedAt: Date.now(),
    })
    .where(eq(contents.id, id));

  return c.json({ restored: true });
});
