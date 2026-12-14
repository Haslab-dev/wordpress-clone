/// <reference types="@cloudflare/workers-types" />
import type { Env, MailQueueMessage } from '@wpclone/cf';
import { generateId } from '@wpclone/core';
import { and, createDb, eq, emailLogs, siteOptions, type Database } from '@wpclone/db';
import { sendViaProvider, type MailProviderConfig } from './providers';

export async function getMailConfig(db: Database, siteId: string): Promise<MailProviderConfig> {
  const [opt] = await db
    .select()
    .from(siteOptions)
    .where(and(eq(siteOptions.siteId, siteId), eq(siteOptions.key, 'mail_config')))
    .limit(1);

  if (opt) {
    try {
      return JSON.parse(opt.valueJson) as MailProviderConfig;
    } catch {
      // ignore invalid JSON
    }
  }
  return {
    provider: 'console',
    fromEmail: 'noreply@localhost',
    fromName: 'WordPress Clone',
  };
}

export async function enqueueEmail(
  env: Pick<Env, 'MAIL_QUEUE'>,
  db: Database,
  params: Omit<MailQueueMessage, 'id'>,
): Promise<{ id: string; status: 'queued' | 'sent' | 'failed' }> {
  const id = generateId();
  const now = Date.now();
  const config = await getMailConfig(db, params.siteId);
  const message: MailQueueMessage = { ...params, id, attempt: 0 };

  await db.insert(emailLogs).values({
    id,
    siteId: params.siteId,
    toAddressesJson: JSON.stringify(params.to),
    subject: params.subject,
    provider: config.provider,
    status: 'queued',
    attempts: 0,
    payloadJson: JSON.stringify(message),
    createdAt: now,
    updatedAt: now,
  });

  try {
    await env.MAIL_QUEUE.send(message);
    return { id, status: 'queued' };
  } catch {
    // Fallback synchronous delivery if queue binding is unavailable
    try {
      await sendViaProvider(config, message);
      await db
        .update(emailLogs)
        .set({ status: 'sent', attempts: 1, updatedAt: Date.now() })
        .where(eq(emailLogs.id, id));
      return { id, status: 'sent' };
    } catch (err) {
      await db
        .update(emailLogs)
        .set({
          status: 'failed',
          attempts: 1,
          errorMessage: err instanceof Error ? err.message : 'Send failed',
          updatedAt: Date.now(),
        })
        .where(eq(emailLogs.id, id));
      return { id, status: 'failed' };
    }
  }
}

export async function processEmailBatch(
  batch: MessageBatch<MailQueueMessage>,
  env: Env,
): Promise<void> {
  const db = createDb(env.DB);

  for (const msg of batch.messages) {
    const payload = msg.body;
    const config = await getMailConfig(db, payload.siteId);
    const attempt = (payload.attempt ?? 0) + 1;

    try {
      await sendViaProvider(config, payload);
      await db
        .update(emailLogs)
        .set({
          status: 'sent',
          provider: config.provider,
          attempts: attempt,
          errorMessage: null,
          updatedAt: Date.now(),
        })
        .where(eq(emailLogs.id, payload.id));
      msg.ack();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown mail error';
      await db
        .update(emailLogs)
        .set({
          status: 'failed',
          provider: config.provider,
          attempts: attempt,
          errorMessage,
          updatedAt: Date.now(),
        })
        .where(eq(emailLogs.id, payload.id));

      if (msg.attempts < 3) {
        msg.retry();
      } else {
        msg.ack();
      }
    }
  }
}
