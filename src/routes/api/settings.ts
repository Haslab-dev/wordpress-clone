import { Hono } from 'hono';
import type { Env } from '../../env';
import { generateId, hashPassword, type Role } from '../../modules/core';
import { and, createDb, eq, siteOptions, sites, users } from '../../db';
import { requireCap, type AppVariables } from '../../middleware/auth';

export const settingsRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

settingsRoutes.get('/options', async (c) => {
  const siteId = c.get('siteId');
  const db = createDb(c.env.DB);
  const rows = await db.select().from(siteOptions).where(eq(siteOptions.siteId, siteId));
  const options: Record<string, unknown> = {};
  for (const row of rows) {
    options[row.key] = JSON.parse(row.valueJson);
  }
  return c.json({ options });
});

settingsRoutes.put('/options', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const body = await c.req.json<{ options: Record<string, unknown> }>();
  const db = createDb(c.env.DB);

  for (const [key, value] of Object.entries(body.options ?? {})) {
    const valueJson = JSON.stringify(value);
    await db
      .insert(siteOptions)
      .values({ siteId, key, valueJson, autoload: true })
      .onConflictDoUpdate({
        target: [siteOptions.siteId, siteOptions.key],
        set: { valueJson },
      });

    if (key === 'site_title' && typeof value === 'string') {
      await db.update(sites).set({ name: value }).where(eq(sites.id, siteId));
    }
  }

  await c.env.KV.put(`options:${siteId}`, JSON.stringify(body.options ?? {}), {
    expirationTtl: 3600,
  });

  return c.json({ ok: true });
});

settingsRoutes.get('/users', async (c) => {
  const userOrRes = requireCap(c, 'manage_users');
  if (userOrRes instanceof Response) return userOrRes;

  const db = createDb(c.env.DB);
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      username: users.username,
      displayName: users.displayName,
      role: users.role,
      status: users.status,
      createdAt: users.createdAt,
    })
    .from(users);

  return c.json({ items: rows });
});

settingsRoutes.post('/users', async (c) => {
  const userOrRes = requireCap(c, 'manage_users');
  if (userOrRes instanceof Response) return userOrRes;

  const body = await c.req.json<{
    email: string;
    username: string;
    password: string;
    displayName?: string;
    role?: Role;
  }>();

  if (!body.email || !body.username || !body.password) {
    return c.json({ error: 'email, username, and password are required' }, 400);
  }

  const db = createDb(c.env.DB);
  const id = generateId();
  const passwordHash = await hashPassword(body.password);

  await db.insert(users).values({
    id,
    email: body.email.toLowerCase().trim(),
    username: body.username.trim(),
    passwordHash,
    displayName: body.displayName || body.username.trim(),
    role: body.role ?? 'subscriber',
    status: 'active',
    createdAt: Date.now(),
  });

  return c.json({ id, email: body.email, username: body.username, role: body.role ?? 'subscriber' }, 201);
});

settingsRoutes.patch('/users/:id', async (c) => {
  const userOrRes = requireCap(c, 'manage_users');
  if (userOrRes instanceof Response) return userOrRes;

  const id = c.req.param('id');
  const body = await c.req.json<{ role?: Role; status?: 'active' | 'inactive' | 'locked' }>();
  const db = createDb(c.env.DB);

  await db
    .update(users)
    .set({
      ...(body.role ? { role: body.role } : {}),
      ...(body.status ? { status: body.status } : {}),
    })
    .where(and(eq(users.id, id)));

  return c.json({ ok: true });
});
