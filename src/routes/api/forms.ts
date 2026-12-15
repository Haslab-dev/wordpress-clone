import { createRouter } from '../../lib/kilat';
import { generateId, sha256Hex, slugify } from '../../modules/core';
import { and, createDb, desc, eq, forms, formSubmissions } from '../../db';
import {
  submissionsToCsv,
  validateFormSubmission,
  type FormField,
  type FormSettings,
} from '../../modules/forms';
import { enqueueEmail } from '../../modules/mailer';
import { validateUploadBytes, verifyTurnstile } from '../../modules/security';
import { requireCap } from '../../middleware/auth';

export const formRoutes = createRouter();

formRoutes.get('/', async (c) => {
  const siteId = (c.state.siteId as string);
  const db = createDb(c.env.DB);
  const items = await db
    .select()
    .from(forms)
    .where(eq(forms.siteId, siteId))
    .orderBy(desc(forms.createdAt));

  return c.json({
    items: items.map((f) => ({
      ...f,
      fields: JSON.parse(f.fieldsJson) as FormField[],
      settings: JSON.parse(f.settingsJson) as FormSettings,
    })),
  });
});

formRoutes.get('/:idOrSlug', async (c) => {
  const siteId = (c.state.siteId as string);
  const key = c.req.param('idOrSlug') ?? '';
  const db = createDb(c.env.DB);

  const [form] = await db
    .select()
    .from(forms)
    .where(and(eq(forms.siteId, siteId), eq(forms.slug, key)))
    .limit(1);

  const found =
    form ??
    (
      await db
        .select()
        .from(forms)
        .where(and(eq(forms.siteId, siteId), eq(forms.id, key)))
        .limit(1)
    )[0];

  if (!found) return c.json({ error: 'Form not found' }, 404);

  return c.json({
    item: {
      ...found,
      fields: JSON.parse(found.fieldsJson) as FormField[],
      settings: JSON.parse(found.settingsJson) as FormSettings,
    },
  });
});

formRoutes.post('/', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const body = await c.req.json<{
    title: string;
    slug?: string;
    fields: FormField[];
    settings?: FormSettings;
    notifyEmail?: string;
    webhookUrl?: string;
  }>();

  if (!body.title?.trim()) {
    return c.json({ error: 'title is required' }, 400);
  }

  const db = createDb(c.env.DB);
  const id = generateId();
  const now = Date.now();
  const slug = slugify(body.slug || body.title) || `form-${id.slice(-6)}`;

  const record = {
    id,
    siteId,
    slug,
    title: body.title.trim(),
    fieldsJson: JSON.stringify(body.fields ?? []),
    settingsJson: JSON.stringify(body.settings ?? { submitLabel: 'Send Message' }),
    notifyEmail: body.notifyEmail ?? '',
    webhookUrl: body.webhookUrl ?? '',
    status: 'active' as const,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(forms).values(record);
  return c.json({ item: record }, 201);
});

formRoutes.patch('/:id', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const id = c.req.param('id') ?? '';
  const body = await c.req.json<{
    title?: string;
    fields?: FormField[];
    settings?: FormSettings;
    notifyEmail?: string;
    webhookUrl?: string;
    status?: 'active' | 'inactive';
  }>();

  const db = createDb(c.env.DB);
  await db
    .update(forms)
    .set({
      ...(body.title ? { title: body.title.trim() } : {}),
      ...(body.fields ? { fieldsJson: JSON.stringify(body.fields) } : {}),
      ...(body.settings ? { settingsJson: JSON.stringify(body.settings) } : {}),
      ...(body.notifyEmail !== undefined ? { notifyEmail: body.notifyEmail } : {}),
      ...(body.webhookUrl !== undefined ? { webhookUrl: body.webhookUrl } : {}),
      ...(body.status ? { status: body.status } : {}),
      updatedAt: Date.now(),
    })
    .where(and(eq(forms.id, id), eq(forms.siteId, siteId)));

  return c.json({ ok: true });
});

formRoutes.delete('/:id', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const id = c.req.param('id') ?? '';
  const db = createDb(c.env.DB);
  await db.delete(forms).where(and(eq(forms.id, id), eq(forms.siteId, siteId)));
  return c.json({ deleted: true });
});

/**
 * Public form submission endpoint (supports JSON & multipart/form-data with R2 uploads).
 */
formRoutes.post('/:slug/submit', async (c) => {
  const siteId = (c.state.siteId as string);
  const slug = c.req.param('slug') ?? '';
  const ip = c.req.header('CF-Connecting-IP') ?? '127.0.0.1';

  // Rate limit via Durable Object (max 20 submissions / 10 min per IP)
  const doId = c.env.RATE_LIMITER.idFromName(`form:${siteId}:${ip}`);
  const limiter = c.env.RATE_LIMITER.get(doId);
  const limitRes = await limiter.fetch('https://limiter.internal/check', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ limit: 20, windowMs: 10 * 60 * 1000 }),
  });
  const limitData = (await limitRes.json()) as { allowed: boolean };
  if (!limitData.allowed) {
    return c.json({ error: 'Too many submissions. Please try again later.' }, 429);
  }

  const db = createDb(c.env.DB);
  const [form] = await db
    .select()
    .from(forms)
    .where(and(eq(forms.siteId, siteId), eq(forms.slug, slug), eq(forms.status, 'active')))
    .limit(1);

  if (!form) return c.json({ error: 'Form not found' }, 404);

  const fields = JSON.parse(form.fieldsJson) as FormField[];
  const settings = JSON.parse(form.settingsJson) as FormSettings;

  const data: Record<string, string> = {};
  const uploadedFiles: Array<{ field: string; r2Key: string; filename: string }> = [];
  let honeypot = '';
  let turnstileToken = '';
  let redirectUrl = '';

  const contentType = c.req.header('content-type') ?? '';
  if (contentType.includes('multipart/form-data') || contentType.includes('application/x-www-form-urlencoded')) {
    const fd = await c.req.formData();
    for (const [key, val] of fd.entries()) {
      if (key === '_wpc_hp') {
        honeypot = String(val);
      } else if (key === 'cf-turnstile-response' || key === 'turnstileToken') {
        turnstileToken = String(val);
      } else if (key === '_redirect') {
        redirectUrl = String(val);
      } else if (typeof val === 'string') {
        data[key] = val;
      } else {
        const fileObj = val as unknown as {
          name: string;
          type: string;
          size: number;
          arrayBuffer: () => Promise<ArrayBuffer>;
        };
        if (fileObj.size > 0) {
          const buf = await fileObj.arrayBuffer();
          const guard = validateUploadBytes(buf, fileObj.type || 'application/octet-stream');
          if (!guard.valid) {
            return c.json({ error: guard.reason ?? 'Invalid file upload' }, 400);
          }
          const r2Key = `${siteId}/forms/${form.slug}/${generateId()}-${fileObj.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          await c.env.BUCKET.put(r2Key, guard.sanitizedBuffer ?? buf, {
            httpMetadata: { contentType: fileObj.type || 'application/octet-stream' },
          });
          uploadedFiles.push({ field: key, r2Key, filename: fileObj.name });
          data[key] = r2Key;
        }
      }
    }
  } else {
    const json = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    honeypot = String(json._wpc_hp ?? '');
    turnstileToken = String(json.turnstileToken ?? json['cf-turnstile-response'] ?? '');
    redirectUrl = String(json._redirect ?? '');
    for (const [k, v] of Object.entries(json)) {
      if (!k.startsWith('_') && k !== 'turnstileToken' && k !== 'cf-turnstile-response') {
        data[k] = String(v ?? '');
      }
    }
  }

  // Honeypot check
  if (honeypot.trim() !== '') {
    return c.json({ error: 'Spam detected' }, 400);
  }

  // Turnstile verification if enabled
  if (settings.enableTurnstile) {
    const ts = await verifyTurnstile(turnstileToken, c.env.TURNSTILE_SECRET, ip);
    if (!ts.success) {
      return c.json({ error: 'Turnstile verification failed' }, 403);
    }
  }

  // Field validation
  const validation = validateFormSubmission(fields, data);
  if (!validation.valid) {
    return c.json({ error: 'Validation failed', errors: validation.errors }, 400);
  }

  const submissionId = generateId();
  const now = Date.now();
  await db.insert(formSubmissions).values({
    id: submissionId,
    formId: form.id,
    dataJson: JSON.stringify(data),
    filesJson: JSON.stringify(uploadedFiles),
    ipHash: await sha256Hex(ip),
    userAgent: c.req.header('User-Agent') ?? '',
    status: 'new',
    createdAt: now,
  });

  // Notify via Cloudflare Queues (../../modules/mailer)
  let mailResult: { id: string; status: string } | null = null;
  if (form.notifyEmail.trim()) {
    const rowsHtml = Object.entries(data)
      .map(([k, v]) => `<li><strong>${k}:</strong> ${v}</li>`)
      .join('');
    mailResult = await enqueueEmail(c.env, db, {
      siteId,
      to: [form.notifyEmail.trim()],
      subject: `New submission: ${form.title}`,
      html: `<h3>New submission for ${form.title}</h3><ul>${rowsHtml}</ul>`,
    });
  }

  // Optional Webhook
  if (form.webhookUrl.trim()) {
    c.executionCtx?.waitUntil(
      fetch(form.webhookUrl.trim(), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          formId: form.id,
          formSlug: form.slug,
          submissionId,
          data,
          files: uploadedFiles,
          createdAt: now,
        }),
      }).catch(() => null),
    );
  }

  if (redirectUrl) {
    const sep = redirectUrl.includes('?') ? '&' : '?';
    return c.redirect(`${redirectUrl}${sep}submitted=1`, 303);
  }

  return c.json(
    {
      ok: true,
      submissionId,
      message: settings.successMessage || 'Thank you for your submission!',
      mail: mailResult,
    },
    201,
  );
});

formRoutes.get('/:id/submissions', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const id = c.req.param('id') ?? '';
  const db = createDb(c.env.DB);
  const items = await db
    .select()
    .from(formSubmissions)
    .where(eq(formSubmissions.formId, id))
    .orderBy(desc(formSubmissions.createdAt))
    .limit(200);

  return c.json({ items });
});

formRoutes.get('/:id/submissions.csv', async (c) => {
  const userOrRes = requireCap(c, 'manage_options');
  if (userOrRes instanceof Response) return userOrRes;

  const siteId = (c.state.siteId as string);
  const id = c.req.param('id') ?? '';
  const db = createDb(c.env.DB);

  const [form] = await db
    .select()
    .from(forms)
    .where(and(eq(forms.id, id), eq(forms.siteId, siteId)))
    .limit(1);

  if (!form) return c.json({ error: 'Form not found' }, 404);

  const fields = JSON.parse(form.fieldsJson) as FormField[];
  const items = await db
    .select()
    .from(formSubmissions)
    .where(eq(formSubmissions.formId, id))
    .orderBy(desc(formSubmissions.createdAt))
    .limit(1000);

  const csv = submissionsToCsv(fields, items);
  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${form.slug}-submissions.csv"`,
    },
  });
});
