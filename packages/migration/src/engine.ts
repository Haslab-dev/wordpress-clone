/// <reference types="@cloudflare/workers-types" />
import {
  buildSiteArchive,
  gzipCompressString,
  gzipDecompressToString,
  restoreArchiveToD1,
  type BackupArchive,
} from '@wpclone/backup';
import type { Env } from '@wpclone/cf';
import { generateId, slugify } from '@wpclone/core';
import { contents, createDb } from '@wpclone/db';
import { deepReplaceDomain } from './search-replace';
import { parseWxrXml } from './wxr';

export async function exportMigrationBundle(env: Env, siteId: string) {
  const archive = await buildSiteArchive(env, siteId);
  const compressed = await gzipCompressString(JSON.stringify(archive));
  const r2Key = `migrations/${siteId}/export-${Date.now()}.wpc.json.gz`;

  await env.BUCKET.put(r2Key, compressed, {
    httpMetadata: { contentType: 'application/gzip' },
  });

  return { r2Key, buffer: compressed, archive };
}

export async function importMigrationBundle(
  env: Env,
  params: {
    siteId: string;
    archiveBuffer: ArrayBuffer;
    sourceDomain?: string;
    targetDomain?: string;
  },
) {
  const rawJson = await gzipDecompressToString(params.archiveBuffer);
  let archive = JSON.parse(rawJson) as BackupArchive;

  if (params.sourceDomain && params.targetDomain) {
    archive = deepReplaceDomain(archive, params.sourceDomain, params.targetDomain);
  }

  return restoreArchiveToD1(env, archive, params.siteId);
}

export async function importWxrXml(
  env: Env,
  params: {
    siteId: string;
    authorId: string;
    xml: string;
  },
): Promise<{ importedCount: number }> {
  const items = parseWxrXml(params.xml);
  const db = createDb(env.DB);
  const now = Date.now();
  let importedCount = 0;

  for (const item of items) {
    const id = generateId();
    const slug = slugify(item.slug || item.title) || `wx-${id.slice(-6)}`;
    await db
      .insert(contents)
      .values({
        id,
        siteId: params.siteId,
        type: item.type,
        status: item.status,
        slug: `${slug}-${id.slice(-4)}`,
        title: item.title,
        excerpt: item.excerpt,
        editorMode: 'classic',
        bodyHtml: item.bodyHtml,
        authorId: params.authorId,
        publishedAt: item.status === 'published' ? now : null,
        metaJson: '{}',
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
    importedCount += 1;
  }

  return { importedCount };
}
