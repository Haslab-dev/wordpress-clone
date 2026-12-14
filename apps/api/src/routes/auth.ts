import { Hono } from 'hono';
import type { Env } from '@wpclone/cf';
import {
  generateId,
  generateToken,
  getCapabilitiesForRole,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '@wpclone/core';
import {
  contents,
  createDb,
  eq,
  menus,
  or,
  sessions,
  siteOptions,
  sites,
  taxonomies,
  terms,
  users,
} from '@wpclone/db';
import type { AppVariables } from '../middleware/auth';

export const authRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

/**
 * One-time initial setup: creates default site, admin user, taxonomies, menu, and sample content.
 */
authRoutes.post('/setup', async (c) => {
  const body = await c.req.json<{
    siteName?: string;
    domain?: string;
    email: string;
    username: string;
    password: string;
    displayName?: string;
  }>();

  if (!body.email || !body.username || !body.password) {
    return c.json({ error: 'email, username, and password are required' }, 400);
  }

  const db = createDb(c.env.DB);
  const existingUsers = await db.select({ id: users.id }).from(users).limit(1);
  if (existingUsers.length > 0) {
    return c.json({ error: 'Site is already initialized' }, 409);
  }

  const now = Date.now();
  const siteId = generateId();
  const userId = generateId();
  const passwordHash = await hashPassword(body.password);

  await db.insert(sites).values({
    id: siteId,
    domain: body.domain || 'localhost',
    name: body.siteName || 'WordPress Clone',
    settingsJson: JSON.stringify({ permalinkStructure: '/%postname%/' }),
    createdAt: now,
  });

  await db.insert(users).values({
    id: userId,
    email: body.email.toLowerCase().trim(),
    username: body.username.trim(),
    passwordHash,
    displayName: body.displayName || body.username.trim(),
    role: 'administrator',
    status: 'active',
    createdAt: now,
  });

  // Default taxonomies
  const catTaxId = generateId();
  const tagTaxId = generateId();
  await db.insert(taxonomies).values([
    { id: catTaxId, siteId, slug: 'category', name: 'Categories', hierarchical: true, objectTypesJson: '["post"]' },
    { id: tagTaxId, siteId, slug: 'post_tag', name: 'Tags', hierarchical: false, objectTypesJson: '["post"]' },
  ]);

  await db.insert(terms).values({
    id: generateId(),
    taxonomyId: catTaxId,
    slug: 'uncategorized',
    name: 'Uncategorized',
    description: 'Default category',
  });

  // Default primary menu
  const defaultMenu = [
    { id: 'm1', label: 'Home', url: '/' },
    { id: 'm2', label: 'Hello World', url: '/hello-world' },
  ];
  await db.insert(menus).values({
    id: generateId(),
    siteId,
    name: 'Primary Menu',
    location: 'primary',
    itemsJson: JSON.stringify(defaultMenu),
  });

  // Default site options
  await db.insert(siteOptions).values([
    { siteId, key: 'site_title', valueJson: JSON.stringify(body.siteName || 'WordPress Clone'), autoload: true },
    { siteId, key: 'tagline', valueJson: JSON.stringify('Just another Cloudflare Workers CMS'), autoload: true },
    { siteId, key: 'permalink_structure', valueJson: JSON.stringify('/%postname%/'), autoload: true },
    { siteId, key: 'default_editor', valueJson: JSON.stringify('block'), autoload: true },
  ]);

  // Sample welcome post
  await db.insert(contents).values({
    id: generateId(),
    siteId,
    type: 'post',
    status: 'published',
    slug: 'hello-world',
    title: 'Hello World!',
    excerpt: 'Welcome to WordPress Clone running 100% natively on Cloudflare Workers, D1, and R2.',
    editorMode: 'block',
    bodyHtml: '<p>Welcome to <strong>WordPress Clone</strong>! Edit or delete this post in the Admin Dashboard to start publishing.</p>',
    authorId: userId,
    publishedAt: now,
    metaJson: '{}',
    createdAt: now,
    updatedAt: now,
  });

  const token = generateToken();
  const tokenHash = await sha256Hex(token);
  await db.insert(sessions).values({
    id: generateId(),
    userId,
    tokenHash,
    ip: c.req.header('CF-Connecting-IP') ?? null,
    userAgent: c.req.header('User-Agent') ?? null,
    expiresAt: now + 7 * 24 * 60 * 60 * 1000,
  });

  return c.json({
    token,
    user: {
      id: userId,
      email: body.email.toLowerCase().trim(),
      username: body.username.trim(),
      displayName: body.displayName || body.username.trim(),
      role: 'administrator',
      capabilities: getCapabilitiesForRole('administrator'),
    },
  }, 201);
});

authRoutes.get('/status', async (c) => {
  const db = createDb(c.env.DB);
  const existing = await db.select({ id: users.id }).from(users).limit(1);
  return c.json({ initialized: existing.length > 0 });
});

authRoutes.post('/login', async (c) => {
  const body = await c.req.json<{ identifier: string; password: string }>();
  if (!body.identifier || !body.password) {
    return c.json({ error: 'identifier and password are required' }, 400);
  }

  const db = createDb(c.env.DB);
  const ident = body.identifier.trim().toLowerCase();
  const [user] = await db
    .select()
    .from(users)
    .where(or(eq(users.email, ident), eq(users.username, body.identifier.trim())))
    .limit(1);

  if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
    return c.json({ error: 'Invalid credentials' }, 401);
  }
  if (user.status !== 'active') {
    return c.json({ error: 'Account is not active' }, 403);
  }

  const token = generateToken();
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  await db.insert(sessions).values({
    id: generateId(),
    userId: user.id,
    tokenHash,
    ip: c.req.header('CF-Connecting-IP') ?? null,
    userAgent: c.req.header('User-Agent') ?? null,
    expiresAt: now + 7 * 24 * 60 * 60 * 1000,
  });

  return c.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      capabilities: getCapabilitiesForRole(user.role),
    },
  });
});

authRoutes.post('/logout', async (c) => {
  const authHeader = c.req.header('Authorization');
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (bearer) {
    const db = createDb(c.env.DB);
    await db.delete(sessions).where(eq(sessions.tokenHash, await sha256Hex(bearer)));
  }
  return c.json({ ok: true });
});

authRoutes.get('/me', (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Unauthorized' }, 401);
  return c.json({
    ...user,
    capabilities: getCapabilitiesForRole(user.role),
  });
});
