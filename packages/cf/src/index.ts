/// <reference types="@cloudflare/workers-types" />

/**
 * Payload for messages pushed to Cloudflare Queues (`MAIL_QUEUE`).
 */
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

/**
 * Parameters for the UpdraftPlus-compatible backup Workflow (`BACKUP_WORKFLOW`).
 */
export interface BackupWorkflowParams {
  backupId: string;
  siteId: string;
  trigger: 'manual' | 'cron';
  includeMediaManifest?: boolean;
}

/**
 * Parameters for the All-in-One Migration Workflow (`MIGRATION_WORKFLOW`).
 */
export interface MigrationWorkflowParams {
  jobId: string;
  siteId: string;
  mode: 'export' | 'import';
  archiveKey?: string;
  sourceDomain?: string;
  targetDomain?: string;
}

/**
 * Typed Cloudflare Worker environment bindings shared across apps and packages.
 */
export interface Env {
  // Core Storage & Data
  DB: D1Database;
  BUCKET: R2Bucket;
  KV: KVNamespace;

  // Rate Limiting & Distributed State
  RATE_LIMITER: DurableObjectNamespace;

  // Async Queues & Durable Workflows
  MAIL_QUEUE: Queue<MailQueueMessage>;
  BACKUP_WORKFLOW: Workflow<BackupWorkflowParams>;
  MIGRATION_WORKFLOW?: Workflow<MigrationWorkflowParams>;

  // Service Bindings & Media
  API_SERVICE?: Fetcher;
  ADMIN_SERVICE?: Fetcher;
  IMAGES?: ImagesBinding;

  // Environment Variables & Secrets
  ENVIRONMENT: 'development' | 'staging' | 'production';
  SITE_URL?: string;
  API_URL?: string;
  ADMIN_URL?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  CF_ACCOUNT_ID?: string;
  CF_IMAGES_TOKEN?: string;
  JWT_SECRET?: string;
}

export type CfBindings = Env;
