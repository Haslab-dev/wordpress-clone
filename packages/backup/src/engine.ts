/// <reference types="@cloudflare/workers-types" />
import type { Env } from '@wpclone/cf';
import {
  backups,
  comments,
  contents,
  contentTerms,
  coupons,
  createDb,
  desc,
  eq,
  forms,
  formSubmissions,
  media,
  menus,
  orderItems,
  orders,
  products,
  productVariants,
  redirects,
  seoMeta,
  siteOptions,
  sites,
  taxonomies,
  terms,
} from '@wpclone/db';
import { gzipCompressString, gzipDecompressToString } from './gzip';

export interface BackupArchive {
  version: 1;
  siteId: string;
  createdAt: number;
  tables: {
    sites: unknown[];
    siteOptions: unknown[];
    taxonomies: unknown[];
    terms: unknown[];
    menus: unknown[];
    media: unknown[];
    contents: unknown[];
    contentTerms: unknown[];
    seoMeta: unknown[];
    redirects: unknown[];
    comments: unknown[];
    forms: unknown[];
    formSubmissions: unknown[];
    products: unknown[];
    productVariants: unknown[];
    coupons: unknown[];
    orders: unknown[];
    orderItems: unknown[];
  };
  mediaKeys: string[];
}

export async function buildSiteArchive(env: Env, siteId: string): Promise<BackupArchive> {
  const db = createDb(env.DB);
  const [
    siteRows,
    optRows,
    taxRows,
    termRows,
    menuRows,
    mediaRows,
    contentRows,
    ctRows,
    seoRows,
    redirRows,
    commentRows,
    formRows,
    subRows,
    prodRows,
    varRows,
    cpRows,
    ordRows,
    oiRows,
  ] = await Promise.all([
    db.select().from(sites).where(eq(sites.id, siteId)),
    db.select().from(siteOptions).where(eq(siteOptions.siteId, siteId)),
    db.select().from(taxonomies).where(eq(taxonomies.siteId, siteId)),
    db.select().from(terms),
    db.select().from(menus).where(eq(menus.siteId, siteId)),
    db.select().from(media).where(eq(media.siteId, siteId)),
    db.select().from(contents).where(eq(contents.siteId, siteId)),
    db.select().from(contentTerms),
    db.select().from(seoMeta),
    db.select().from(redirects).where(eq(redirects.siteId, siteId)),
    db.select().from(comments),
    db.select().from(forms).where(eq(forms.siteId, siteId)),
    db.select().from(formSubmissions),
    db.select().from(products).where(eq(products.siteId, siteId)),
    db.select().from(productVariants),
    db.select().from(coupons).where(eq(coupons.siteId, siteId)),
    db.select().from(orders).where(eq(orders.siteId, siteId)),
    db.select().from(orderItems),
  ]);

  const r2List = await env.BUCKET.list({ prefix: `${siteId}/` });
  const mediaKeys = r2List.objects.map((o) => o.key);

  return {
    version: 1,
    siteId,
    createdAt: Date.now(),
    tables: {
      sites: siteRows,
      siteOptions: optRows,
      taxonomies: taxRows,
      terms: termRows,
      menus: menuRows,
      media: mediaRows,
      contents: contentRows,
      contentTerms: ctRows,
      seoMeta: seoRows,
      redirects: redirRows,
      comments: commentRows,
      forms: formRows,
      formSubmissions: subRows,
      products: prodRows,
      productVariants: varRows,
      coupons: cpRows,
      orders: ordRows,
      orderItems: oiRows,
    },
    mediaKeys,
  };
}

export async function runSiteBackup(
  env: Env,
  params: {
    backupId: string;
    siteId: string;
    trigger: 'manual' | 'cron';
    keepLast?: number;
  },
) {
  const db = createDb(env.DB);
  const r2Key = `backups/${params.siteId}/${params.backupId}.wpc.json.gz`;
  const now = Date.now();

  await db
    .insert(backups)
    .values({
      id: params.backupId,
      siteId: params.siteId,
      r2Key,
      triggerType: params.trigger,
      status: 'running',
      sizeBytes: 0,
      tablesCount: 0,
      mediaCount: 0,
      createdAt: now,
    })
    .onConflictDoNothing();

  try {
    const archive = await buildSiteArchive(env, params.siteId);
    const compressed = await gzipCompressString(JSON.stringify(archive));

    await env.BUCKET.put(r2Key, compressed, {
      httpMetadata: { contentType: 'application/gzip' },
    });

    await db
      .update(backups)
      .set({
        status: 'completed',
        sizeBytes: compressed.byteLength,
        tablesCount: Object.keys(archive.tables).length,
        mediaCount: archive.mediaKeys.length,
        completedAt: Date.now(),
      })
      .where(eq(backups.id, params.backupId));

    // Retention policy
    const keepLast = params.keepLast ?? 10;
    const allBackups = await db
      .select()
      .from(backups)
      .where(eq(backups.siteId, params.siteId))
      .orderBy(desc(backups.createdAt));

    for (const old of allBackups.slice(keepLast)) {
      await env.BUCKET.delete(old.r2Key).catch(() => null);
      await db.delete(backups).where(eq(backups.id, old.id));
    }

    return {
      ok: true,
      backupId: params.backupId,
      r2Key,
      sizeBytes: compressed.byteLength,
    };
  } catch (err) {
    await db
      .update(backups)
      .set({
        status: 'failed',
        errorMessage: err instanceof Error ? err.message : 'Backup failed',
        completedAt: Date.now(),
      })
      .where(eq(backups.id, params.backupId));
    throw err;
  }
}

export async function restoreArchiveToD1(
  env: Env,
  archive: BackupArchive,
  targetSiteId: string,
): Promise<{ restoredContents: number; restoredMenus: number; restoredForms: number; restoredProducts: number }> {
  const db = createDb(env.DB);
  let restoredContents = 0;
  let restoredMenus = 0;
  let restoredForms = 0;
  let restoredProducts = 0;

  for (const row of archive.tables.siteOptions as Array<typeof siteOptions.$inferInsert>) {
    await db
      .insert(siteOptions)
      .values({ ...row, siteId: targetSiteId })
      .onConflictDoUpdate({
        target: [siteOptions.siteId, siteOptions.key],
        set: { valueJson: row.valueJson },
      });
  }

  for (const row of archive.tables.menus as Array<typeof menus.$inferInsert>) {
    await db
      .insert(menus)
      .values({ ...row, siteId: targetSiteId })
      .onConflictDoUpdate({
        target: [menus.siteId, menus.location],
        set: { name: row.name, itemsJson: row.itemsJson },
      });
    restoredMenus += 1;
  }

  for (const row of archive.tables.contents as Array<typeof contents.$inferInsert>) {
    await db
      .insert(contents)
      .values({ ...row, siteId: targetSiteId })
      .onConflictDoUpdate({
        target: contents.id,
        set: {
          title: row.title,
          slug: row.slug,
          status: row.status,
          bodyHtml: row.bodyHtml,
          bodyJson: row.bodyJson,
          builderJson: row.builderJson,
          updatedAt: Date.now(),
        },
      });
    restoredContents += 1;
  }

  for (const row of archive.tables.forms as Array<typeof forms.$inferInsert>) {
    await db
      .insert(forms)
      .values({ ...row, siteId: targetSiteId })
      .onConflictDoUpdate({
        target: [forms.siteId, forms.slug],
        set: { title: row.title, fieldsJson: row.fieldsJson, settingsJson: row.settingsJson },
      });
    restoredForms += 1;
  }

  for (const row of archive.tables.products as Array<typeof products.$inferInsert>) {
    await db
      .insert(products)
      .values({ ...row, siteId: targetSiteId })
      .onConflictDoUpdate({
        target: [products.siteId, products.slug],
        set: { name: row.name, priceCents: row.priceCents, stockQty: row.stockQty },
      });
    restoredProducts += 1;
  }

  for (const row of archive.tables.redirects as Array<typeof redirects.$inferInsert>) {
    await db
      .insert(redirects)
      .values({ ...row, siteId: targetSiteId })
      .onConflictDoUpdate({
        target: [redirects.siteId, redirects.sourcePath],
        set: { targetUrl: row.targetUrl, statusCode: row.statusCode },
      });
  }

  return { restoredContents, restoredMenus, restoredForms, restoredProducts };
}

export async function restoreSiteBackup(env: Env, backupId: string) {
  const db = createDb(env.DB);
  const [bk] = await db.select().from(backups).where(eq(backups.id, backupId)).limit(1);
  if (!bk) throw new Error('Backup not found');

  const obj = await env.BUCKET.get(bk.r2Key);
  if (!obj) throw new Error('Backup archive missing in R2');

  const jsonStr = await gzipDecompressToString(await obj.arrayBuffer());
  const archive = JSON.parse(jsonStr) as BackupArchive;
  return restoreArchiveToD1(env, archive, bk.siteId);
}
