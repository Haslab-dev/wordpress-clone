import {
  DurableObject,
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from 'cloudflare:workers';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { and, contents, createDb, eq, lte, sites, sql } from './db';
import type { BackupWorkflowParams, Env, MailQueueMessage } from './env';
import { authMiddleware, type AppVariables } from './middleware/auth';
import { runSiteBackup } from './modules/backup';
import {
  bumpCacheEpoch,
  getCacheEpoch,
  matchEdgeCache,
  putEdgeCache,
  shouldBypassCache,
} from './modules/cache';
import { hooks } from './modules/core';
import { processEmailBatch } from './modules/mailer';
import { isIpBlocked } from './modules/security';
import { authRoutes } from './routes/api/auth';
import { backupRoutes } from './routes/api/backup';
import { cacheRoutes } from './routes/api/cache';
import { commentRoutes } from './routes/api/comments';
import { commerceRoutes } from './routes/api/commerce';
import { contentRoutes } from './routes/api/contents';
import { formRoutes } from './routes/api/forms';
import { mailerRoutes } from './routes/api/mailer';
import { mediaRoutes } from './routes/api/media';
import { menuRoutes } from './routes/api/menus';
import { migrationRoutes } from './routes/api/migration';
import { securityRoutes } from './routes/api/security';
import { seoRoutes } from './routes/api/seo';
import { settingsRoutes } from './routes/api/settings';
import { taxonomyRoutes } from './routes/api/taxonomies';
import { webRoutes } from './routes/web/pages';

/**
 * Durable Object for rate limiting & brute-force lockout (Wordfence parity).
 */
export class RateLimiterDO extends DurableObject<Env> {
  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/reset' && request.method === 'POST') {
      await this.ctx.storage.delete('state');
      return Response.json({ ok: true });
    }

    if (url.pathname === '/check' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        limit?: number;
        windowMs?: number;
      };
      const limit = body.limit ?? 10;
      const windowMs = body.windowMs ?? 900_000;
      const now = Date.now();

      const stored = (await this.ctx.storage.get<{ count: number; resetAt: number }>('state')) ?? {
        count: 0,
        resetAt: now + windowMs,
      };

      const state = now > stored.resetAt ? { count: 0, resetAt: now + windowMs } : stored;
      state.count += 1;
      await this.ctx.storage.put('state', state);

      const allowed = state.count <= limit;
      return Response.json({
        allowed,
        remaining: Math.max(0, limit - state.count),
        retryAfterSec: allowed ? 0 : Math.ceil((state.resetAt - now) / 1000),
      });
    }

    return Response.json({ ok: true });
  }
}

/**
 * Durable Workflow for scheduled site backups to R2 (UpdraftPlus parity).
 */
export class BackupWorkflow extends WorkflowEntrypoint<Env, BackupWorkflowParams> {
  override async run(event: WorkflowEvent<BackupWorkflowParams>, step: WorkflowStep) {
    await step.do('export-and-upload-backup', async () => {
      return runSiteBackup(this.env, {
        backupId: event.payload.backupId,
        siteId: event.payload.siteId,
        trigger: event.payload.trigger,
      });
    });
  }
}

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

app.onError((err, c) => {
  return c.json(
    {
      error: err instanceof Error ? err.message : 'Internal Server Error',
    },
    500,
  );
});

app.use(
  '/api/*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  }),
);
app.use('*', authMiddleware);

// Wordfence-style IP Blocklist check via KV
app.use('/api/*', async (c, next) => {
  const ip = c.req.header('CF-Connecting-IP');
  if (ip && (await isIpBlocked(c.env.KV, c.get('siteId'), ip))) {
    return c.json({ error: 'Access denied by IP firewall' }, 403);
  }
  await next();
});

// Edge Full-Page Cache middleware for public SSR routes
app.use('*', async (c, next) => {
  const url = new URL(c.req.url);
  if (
    url.pathname === '/sitemap.xml' ||
    url.pathname === '/robots.txt' ||
    shouldBypassCache(c.req.raw, url)
  ) {
    await next();
    const headers = new Headers(c.res.headers);
    headers.set('X-WPClone-Cache', 'BYPASS');
    c.res = new Response(c.res.body, {
      status: c.res.status,
      statusText: c.res.statusText,
      headers,
    });
    return;
  }

  const epoch = await getCacheEpoch(c.env.KV, c.get('siteId'));
  const cacheKeyUrl = `${url.origin}${url.pathname}${url.search}${url.search ? '&' : '?'}_wpc_v=${epoch}`;
  const cached = await matchEdgeCache(cacheKeyUrl);
  if (cached) {
    c.res = cached;
    return;
  }

  await next();
  c.res = await putEdgeCache(cacheKeyUrl, c.res, 300);
});

app.get('/api/health', async (c) => {
  const checks: {
    d1: { ok: boolean; tables?: number; error?: string };
    r2: { ok: boolean; objectsChecked?: number; error?: string };
  } = {
    d1: { ok: false },
    r2: { ok: false },
  };

  try {
    const db = createDb(c.env.DB);
    const result = await db.all<{ count: number }>(
      sql`SELECT count(*) as count FROM sqlite_master WHERE type = 'table'`,
    );
    checks.d1 = { ok: true, tables: result[0]?.count ?? 0 };
  } catch (error) {
    checks.d1 = { ok: false, error: error instanceof Error ? error.message : 'Unknown D1 error' };
  }

  try {
    const listed = await c.env.BUCKET.list({ limit: 1 });
    checks.r2 = { ok: true, objectsChecked: listed.objects.length };
  } catch (error) {
    checks.r2 = { ok: false, error: error instanceof Error ? error.message : 'Unknown R2 error' };
  }

  const healthy = checks.d1.ok && checks.r2.ok;
  return c.json(
    {
      status: healthy ? 'ok' : 'degraded',
      environment: c.env.ENVIRONMENT,
      checks,
      timestamp: new Date().toISOString(),
    },
    healthy ? 200 : 503,
  );
});

app.get('/api/site', async (c) => {
  try {
    const db = createDb(c.env.DB);
    const [site] = await db.select().from(sites).limit(1);
    if (site) return c.json({ id: site.id, name: site.name, domain: site.domain });
  } catch {
    // Fallback before setup
  }
  return c.json({ id: 'default', name: 'WordPress Clone', domain: 'localhost' });
});

// Public SolidJS Islands assets served via Workers Static Assets
app.get('/web-assets/*', async (c) => {
  if (!c.env.ASSETS) return c.notFound();
  return c.env.ASSETS.fetch(c.req.raw);
});

// Admin SPA served via Cloudflare Workers Static Assets
app.get('/admin', (c) => c.redirect('/admin/', 302));
app.get('/admin/*', async (c) => {
  if (!c.env.ASSETS) {
    return c.text('Admin assets not built. Run: bun run build:admin', 503);
  }
  const res = await c.env.ASSETS.fetch(c.req.raw);
  if (res.status !== 404) return res;
  const fallbackUrl = new URL('/admin/index.html', c.req.url);
  return c.env.ASSETS.fetch(new Request(fallbackUrl, c.req.raw));
});

// API & SEO Routes
app.route('/api/auth', authRoutes);
app.route('/api/backup', backupRoutes);
app.route('/api/cache', cacheRoutes);
app.route('/api/comments', commentRoutes);
app.route('/api/commerce', commerceRoutes);
app.route('/api/contents', contentRoutes);
app.route('/api/forms', formRoutes);
app.route('/api/mailer', mailerRoutes);
app.route('/api/media', mediaRoutes);
app.route('/api/menus', menuRoutes);
app.route('/api/migration', migrationRoutes);
app.route('/api/security', securityRoutes);
app.route('/api/seo', seoRoutes);
app.route('/api/settings', settingsRoutes);
app.route('/api/taxonomies', taxonomyRoutes);
app.route('/', seoRoutes);

// Public SSR Routes (Full Hono JSX)
app.route('/', webRoutes);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (!hooks.hasAction('content:saved')) {
      hooks.addAction('content:saved', async (record: { siteId?: string }) => {
        if (record?.siteId) {
          await bumpCacheEpoch(env.KV, record.siteId);
        }
      });
    }
    return app.fetch(request, env, ctx);
  },
  async queue(batch: MessageBatch<MailQueueMessage>, env: Env): Promise<void> {
    await processEmailBatch(batch, env);
  },
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    const db = createDb(env.DB);
    const now = Date.now();
    await db
      .update(contents)
      .set({ status: 'published', updatedAt: now })
      .where(and(eq(contents.status, 'scheduled'), lte(contents.publishedAt, now)));
  },
};
