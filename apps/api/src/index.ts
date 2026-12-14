import {
  DurableObject,
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from 'cloudflare:workers';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { runSiteBackup } from '@wpclone/backup';
import { bumpCacheEpoch } from '@wpclone/cache';
import type { BackupWorkflowParams, Env, MailQueueMessage } from '@wpclone/cf';
import { hooks } from '@wpclone/core';
import { and, contents, createDb, eq, lte, sites, sql } from '@wpclone/db';
import { processEmailBatch } from '@wpclone/mailer';
import { isIpBlocked } from '@wpclone/security';
import { authMiddleware, type AppVariables } from './middleware/auth';
import { authRoutes } from './routes/auth';
import { backupRoutes } from './routes/backup';
import { cacheRoutes } from './routes/cache';
import { commentRoutes } from './routes/comments';
import { commerceRoutes } from './routes/commerce';
import { contentRoutes } from './routes/contents';
import { formRoutes } from './routes/forms';
import { mailerRoutes } from './routes/mailer';
import { mediaRoutes } from './routes/media';
import { menuRoutes } from './routes/menus';
import { migrationRoutes } from './routes/migration';
import { securityRoutes } from './routes/security';
import { seoRoutes } from './routes/seo';
import { settingsRoutes } from './routes/settings';
import { taxonomyRoutes } from './routes/taxonomies';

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

app.get('/', (c) => {
  return c.json({
    name: 'wpclone-api',
    environment: c.env.ENVIRONMENT,
    status: 'ok',
  });
});

/**
 * Healthcheck endpoint verifying live D1 and R2 bindings.
 */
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
    checks.d1 = {
      ok: true,
      tables: result[0]?.count ?? 0,
    };
  } catch (error) {
    checks.d1 = {
      ok: false,
      error: error instanceof Error ? error.message : 'Unknown D1 error',
    };
  }

  try {
    const listed = await c.env.BUCKET.list({ limit: 1 });
    checks.r2 = {
      ok: true,
      objectsChecked: listed.objects.length,
    };
  } catch (error) {
    checks.r2 = {
      ok: false,
      error: error instanceof Error ? error.message : 'Unknown R2 error',
    };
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

/**
 * Public site metadata endpoint consumed by Astro SSR (`apps/web`).
 */
app.get('/api/site', async (c) => {
  try {
    const db = createDb(c.env.DB);
    const [site] = await db.select().from(sites).limit(1);
    if (site) {
      return c.json({
        id: site.id,
        name: site.name,
        domain: site.domain,
      });
    }
  } catch {
    // Fallback when migrations/seed haven't run yet
  }

  return c.json({
    id: 'default',
    name: 'WordPress Clone',
    domain: 'localhost',
  });
});

app.route('/api/auth', authRoutes);
app.route('/api/contents', contentRoutes);
app.route('/api/media', mediaRoutes);
app.route('/api/taxonomies', taxonomyRoutes);
app.route('/api/menus', menuRoutes);
app.route('/api/comments', commentRoutes);
app.route('/api/settings', settingsRoutes);
app.route('/api/seo', seoRoutes);
app.route('/api/backup', backupRoutes);
app.route('/api/cache', cacheRoutes);
app.route('/api/commerce', commerceRoutes);
app.route('/api/forms', formRoutes);
app.route('/api/migration', migrationRoutes);
app.route('/api/security', securityRoutes);
app.route('/api/mailer', mailerRoutes);
app.route('/', seoRoutes);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // Register per-request auto-purge hook once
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
