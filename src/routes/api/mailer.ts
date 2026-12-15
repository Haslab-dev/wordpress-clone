import { createRouter } from '../../lib/kilat';
import { createDb, desc, emailLogs, eq, siteOptions } from '../../db';
import { enqueueEmail, getMailConfig, type MailProviderConfig } from '../../modules/mailer';
import { requireCap } from '../../middleware/auth';

export const mailerRoutes = createRouter();

mailerRoutes.get('/logs', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const db = createDb(c.env.DB);
  const items = await db
    .select()
    .from(emailLogs)
    .where(eq(emailLogs.siteId, siteId))
    .orderBy(desc(emailLogs.createdAt))
    .limit(100);

  return c.json({ items });
});

mailerRoutes.get('/config', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const db = createDb(c.env.DB);
  const config = await getMailConfig(db, siteId);
  return c.json({
    config: {
      ...config,
      apiKey: config.apiKey ? '••••••••' : '',
    },
  });
});

mailerRoutes.put('/config', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const body = await c.req.json<MailProviderConfig>();
  const db = createDb(c.env.DB);
  const existing = await getMailConfig(db, siteId);

  const nextConfig: MailProviderConfig = {
    provider: body.provider || existing.provider,
    fromEmail: body.fromEmail || existing.fromEmail,
    fromName: body.fromName ?? existing.fromName,
    domain: body.domain ?? existing.domain,
    apiKey: body.apiKey && !body.apiKey.startsWith('••') ? body.apiKey : existing.apiKey,
  };

  await db
    .insert(siteOptions)
    .values({
      siteId,
      key: 'mail_config',
      valueJson: JSON.stringify(nextConfig),
      autoload: false,
    })
    .onConflictDoUpdate({
      target: [siteOptions.siteId, siteOptions.key],
      set: { valueJson: JSON.stringify(nextConfig) },
    });

  return c.json({ ok: true });
});

mailerRoutes.post('/test', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const body = await c.req.json<{ to: string; subject?: string }>();
  if (!body.to?.trim()) {
    return c.json({ error: 'to email is required' }, 400);
  }

  const db = createDb(c.env.DB);
  const result = await enqueueEmail(c.env, db, {
    siteId,
    to: [body.to.trim()],
    subject: body.subject?.trim() || 'WPClone Test Email',
    html: '<p>This is a test email sent via <strong>WPClone Mailer</strong> (Cloudflare Queues).</p>',
  });

  return c.json(result, 201);
});
