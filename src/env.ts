/// <reference types="@cloudflare/workers-types" />

export interface MailQueueMessage {
  id: string;
  siteId: string;
  to: string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  attempt?: number;
}

export interface BackupWorkflowParams {
  backupId: string;
  siteId: string;
  trigger: 'manual' | 'cron';
  includeMediaManifest?: boolean;
}

export interface MigrationWorkflowParams {
  jobId: string;
  siteId: string;
  mode: 'export' | 'import';
  archiveKey?: string;
  sourceDomain?: string;
  targetDomain?: string;
}

/**
 * Typed Cloudflare Worker environment bindings for the unified Full Hono Worker.
 */
export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  BUCKET: R2Bucket;
  KV: KVNamespace;
  RATE_LIMITER: DurableObjectNamespace;
  MAIL_QUEUE: Queue<MailQueueMessage>;
  BACKUP_WORKFLOW: Workflow<BackupWorkflowParams>;
  IMAGES?: ImagesBinding;

  ENVIRONMENT: 'development' | 'staging' | 'production';
  SITE_URL?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  CF_ACCOUNT_ID?: string;
  CF_IMAGES_TOKEN?: string;
  JWT_SECRET?: string;
}
