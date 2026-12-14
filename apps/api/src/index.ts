import {
  DurableObject,
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from 'cloudflare:workers';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { BackupWorkflowParams, Env, MailQueueMessage } from '@wpclone/cf';
import { and, contents, createDb, eq, lte, sites, sql } from '@wpclone/db';
import { authMiddleware, type AppVariables } from './middleware/auth';
import { authRoutes } from './routes/auth';
import { commentRoutes } from './routes/comments';
import { contentRoutes } from './routes/contents';
import { mediaRoutes } from './routes/media';
import { menuRoutes } from './routes/menus';
import { seoRoutes } from './routes/seo';
import { settingsRoutes } from './routes/settings';
import { taxonomyRoutes } from './routes/taxonomies';

/**
 * Durable Object stub for rate limiting & brute-force protection (Wordfence parity).
 */
export class RateLimiterDO extends DurableObject<Env> {
  override async fetch(_request: Request): Promise<Response> {
    return Response.json({ ok: true });
  }
}

/**
 * Durable Workflow stub for scheduled site backups to R2 (UpdraftPlus parity).
 */
export class BackupWorkflow extends WorkflowEntrypoint<Env, BackupWorkflowParams> {
  override async run(event: WorkflowEvent<BackupWorkflowParams>, step: WorkflowStep) {
    await step.do('record-backup-start', async () => {
      return { backupId: event.payload.backupId, startedAt: Date.now() };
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
app.route('/', seoRoutes);

export default {
  fetch: app.fetch,
  async queue(batch: MessageBatch<MailQueueMessage>, _env: Env): Promise<void> {
    for (const message of batch.messages) {
      message.ack();
    }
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
