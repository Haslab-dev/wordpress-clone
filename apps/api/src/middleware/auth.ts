import type { Context, Next } from 'hono';
import type { Env } from '@wpclone/cf';
import { hasCapability, sha256Hex, type Capability, type Role } from '@wpclone/core';
import { and, createDb, eq, sessions, sites, users } from '@wpclone/db';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: Role;
}

export interface AppVariables {
  user: AuthUser | null;
  siteId: string;
}

export type AppContext = Context<{ Bindings: Env; Variables: AppVariables }>;

export async function resolveDefaultSiteId(env: Env): Promise<string> {
  const db = createDb(env.DB);
  const [site] = await db.select({ id: sites.id }).from(sites).limit(1);
  return site?.id ?? 'default-site';
}

export async function authMiddleware(c: AppContext, next: Next) {
  const siteId = await resolveDefaultSiteId(c.env);
  c.set('siteId', siteId);

  const authHeader = c.req.header('Authorization');
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!bearer) {
    c.set('user', null);
    await next();
    return;
  }

  try {
    const tokenHash = await sha256Hex(bearer);
    const db = createDb(c.env.DB);
    const now = Date.now();

    const rows = await db
      .select({
        userId: users.id,
        email: users.email,
        username: users.username,
        displayName: users.displayName,
        role: users.role,
        status: users.status,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.tokenHash, tokenHash)))
      .limit(1);

    const row = rows[0];
    if (row && row.expiresAt > now && row.status === 'active') {
      c.set('user', {
        id: row.userId,
        email: row.email,
        username: row.username,
        displayName: row.displayName,
        role: row.role as Role,
      });
    } else {
      c.set('user', null);
    }
  } catch {
    c.set('user', null);
  }

  await next();
}

export function requireAuth(c: AppContext): AuthUser | Response {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  return user;
}

export function requireCap(c: AppContext, cap: Capability): AuthUser | Response {
  const userOrRes = requireAuth(c);
  if (userOrRes instanceof Response) return userOrRes;
  if (!hasCapability(userOrRes.role, cap)) {
    return c.json({ error: `Missing capability: ${cap}` }, 403);
  }
  return userOrRes;
}
