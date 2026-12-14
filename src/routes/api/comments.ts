import { Hono } from 'hono';
import type { Env } from '../../env';
import { generateId, hasCapability, sha256Hex } from '../../modules/core';
import { and, comments, createDb, desc, eq } from '../../db';
import { requireCap, type AppVariables } from '../../middleware/auth';

export const commentRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

commentRoutes.get('/', async (c) => {
  const contentId = c.req.query('contentId');
  const user = c.get('user');
  const db = createDb(c.env.DB);

  const conditions = [];
  if (contentId) conditions.push(eq(comments.contentId, contentId));
  if (!user || !hasCapability(user.role, 'moderate_comments')) {
    conditions.push(eq(comments.status, 'approved'));
  }

  const items = await db
    .select()
    .from(comments)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(comments.createdAt))
    .limit(100);

  return c.json({ items });
});

commentRoutes.post('/', async (c) => {
  const body = await c.req.json<{
    contentId: string;
    parentId?: string | null;
    authorName: string;
    authorEmail: string;
    body: string;
  }>();

  if (!body.contentId || !body.authorName?.trim() || !body.authorEmail?.trim() || !body.body?.trim()) {
    return c.json({ error: 'contentId, authorName, authorEmail, and body are required' }, 400);
  }

  const user = c.get('user');
  const ip = c.req.header('CF-Connecting-IP') ?? '127.0.0.1';
  const ipHash = await sha256Hex(ip);
  const db = createDb(c.env.DB);

  const status = user && hasCapability(user.role, 'moderate_comments') ? 'approved' : 'pending';

  const record = {
    id: generateId(),
    contentId: body.contentId,
    parentId: body.parentId ?? null,
    authorUserId: user?.id ?? null,
    authorName: body.authorName.trim(),
    authorEmail: body.authorEmail.trim().toLowerCase(),
    body: body.body.trim(),
    status: status as 'approved' | 'pending',
    ipHash,
    createdAt: Date.now(),
  };

  await db.insert(comments).values(record);
  return c.json({ item: record }, 201);
});

commentRoutes.patch('/:id', async (c) => {
  const userOrRes = requireCap(c, 'moderate_comments');
  if (userOrRes instanceof Response) return userOrRes;

  const id = c.req.param('id');
  const body = await c.req.json<{ status: 'approved' | 'pending' | 'spam' | 'trash' }>();
  const db = createDb(c.env.DB);

  await db.update(comments).set({ status: body.status }).where(eq(comments.id, id));
  return c.json({ ok: true, id, status: body.status });
});
