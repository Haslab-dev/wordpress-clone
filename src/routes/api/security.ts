import { Hono } from 'hono';
import type { Env } from '../../env';
import { generateId } from '../../modules/core';
import { and, auditLogs, createDb, desc, eq, ipRules, users } from '../../db';
import {
  buildTotpUri,
  generateTotpSecret,
  logAuditEvent,
  removeIpBlock,
  setIpBlock,
  verifyTotpCode,
} from '../../modules/security';
import { requireAuth, requireCap, type AppVariables } from '../../middleware/auth';

export const securityRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

securityRoutes.get('/audit-logs', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const db = createDb(c.env.DB);
  const items = await db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.siteId, siteId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(100);

  return c.json({ items });
});

securityRoutes.get('/ip-rules', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const db = createDb(c.env.DB);
  const items = await db
    .select()
    .from(ipRules)
    .where(eq(ipRules.siteId, siteId))
    .orderBy(desc(ipRules.createdAt));

  return c.json({ items });
});

securityRoutes.post('/ip-rules', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const body = await c.req.json<{ ip: string; ruleType?: 'block' | 'allow'; reason?: string }>();
  if (!body.ip?.trim()) return c.json({ error: 'ip is required' }, 400);

  const ip = body.ip.trim();
  const ruleType = body.ruleType ?? 'block';
  const reason = body.reason ?? '';
  const db = createDb(c.env.DB);
  const id = generateId();

  await db
    .insert(ipRules)
    .values({
      id,
      siteId,
      ip,
      ruleType,
      reason,
      createdAt: Date.now(),
    })
    .onConflictDoUpdate({
      target: [ipRules.siteId, ipRules.ip],
      set: { ruleType, reason },
    });

  if (ruleType === 'block') {
    await setIpBlock(c.env.KV, siteId, ip, reason);
  } else {
    await removeIpBlock(c.env.KV, siteId, ip);
  }

  await logAuditEvent(db, {
    siteId,
    userId: userOrRes.id,
    action: `security.ip_${ruleType}`,
    targetType: 'ip',
    targetId: ip,
    ip: c.req.header('CF-Connecting-IP'),
  });

  return c.json({ ok: true, id, ip, ruleType }, 201);
});

securityRoutes.delete('/ip-rules/:id', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = c.get('siteId');
  const id = c.req.param('id');
  const db = createDb(c.env.DB);

  const [existing] = await db
    .select()
    .from(ipRules)
    .where(and(eq(ipRules.id, id), eq(ipRules.siteId, siteId)))
    .limit(1);

  if (existing) {
    await removeIpBlock(c.env.KV, siteId, existing.ip);
    await db.delete(ipRules).where(eq(ipRules.id, id));
  }
  return c.json({ deleted: true });
});

securityRoutes.post('/2fa/setup', (c) => {
  const userOrRes = requireAuth(c);
  if (userOrRes instanceof Response) return userOrRes;

  const secret = generateTotpSecret();
  const uri = buildTotpUri({ secret, accountName: userOrRes.email });
  return c.json({ secret, uri });
});

securityRoutes.post('/2fa/enable', async (c) => {
  const userOrRes = requireAuth(c);
  if (userOrRes instanceof Response) return userOrRes;

  const body = await c.req.json<{ secret: string; code: string }>();
  if (!body.secret || !body.code) {
    return c.json({ error: 'secret and code are required' }, 400);
  }

  const valid = await verifyTotpCode(body.secret, body.code);
  if (!valid) {
    return c.json({ error: 'Invalid TOTP verification code' }, 400);
  }

  const db = createDb(c.env.DB);
  await db.update(users).set({ totpSecret: body.secret }).where(eq(users.id, userOrRes.id));
  await logAuditEvent(db, {
    siteId: c.get('siteId'),
    userId: userOrRes.id,
    action: 'security.2fa_enabled',
    targetType: 'user',
    targetId: userOrRes.id,
    ip: c.req.header('CF-Connecting-IP'),
  });

  return c.json({ enabled: true });
});

securityRoutes.post('/2fa/disable', async (c) => {
  const userOrRes = requireAuth(c);
  if (userOrRes instanceof Response) return userOrRes;

  const db = createDb(c.env.DB);
  await db.update(users).set({ totpSecret: null }).where(eq(users.id, userOrRes.id));
  return c.json({ enabled: false });
});
