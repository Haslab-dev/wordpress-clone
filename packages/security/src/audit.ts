/// <reference types="@cloudflare/workers-types" />
import { generateId, sha256Hex } from '@wpclone/core';
import { auditLogs, type Database } from '@wpclone/db';

export async function logAuditEvent(
  db: Database,
  params: {
    siteId: string;
    userId?: string | null;
    action: string;
    targetType?: string;
    targetId?: string;
    ip?: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  const ipHash = params.ip ? await sha256Hex(params.ip) : '';
  await db.insert(auditLogs).values({
    id: generateId(),
    siteId: params.siteId,
    userId: params.userId ?? null,
    action: params.action,
    targetType: params.targetType ?? '',
    targetId: params.targetId ?? '',
    ipHash,
    metadataJson: JSON.stringify(params.metadata ?? {}),
    createdAt: Date.now(),
  });
}

export async function isIpBlocked(
  kv: KVNamespace,
  siteId: string,
  ip: string,
): Promise<boolean> {
  const val = await kv.get(`ipblock:${siteId}:${ip}`);
  return val !== null;
}

export async function setIpBlock(
  kv: KVNamespace,
  siteId: string,
  ip: string,
  reason: string,
  ttlSeconds?: number,
): Promise<void> {
  await kv.put(
    `ipblock:${siteId}:${ip}`,
    JSON.stringify({ reason, blockedAt: Date.now() }),
    ttlSeconds ? { expirationTtl: ttlSeconds } : undefined,
  );
}

export async function removeIpBlock(
  kv: KVNamespace,
  siteId: string,
  ip: string,
): Promise<void> {
  await kv.delete(`ipblock:${siteId}:${ip}`);
}
