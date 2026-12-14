import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

// -----------------------------------------------------------------------------
// 1. Sites & Options
// -----------------------------------------------------------------------------

export const sites = sqliteTable(
  'sites',
  {
    id: text('id').primaryKey(),
    domain: text('domain').notNull(),
    name: text('name').notNull(),
    settingsJson: text('settings_json').notNull().default('{}'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [uniqueIndex('sites_domain_uidx').on(table.domain)],
);

export const siteOptions = sqliteTable(
  'site_options',
  {
    siteId: text('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    valueJson: text('value_json').notNull().default('null'),
    autoload: integer('autoload', { mode: 'boolean' }).notNull().default(true),
  },
  (table) => [
    primaryKey({ columns: [table.siteId, table.key] }),
    index('site_options_autoload_idx').on(table.siteId, table.autoload),
  ],
);

// -----------------------------------------------------------------------------
// 2. Users & Sessions (RBAC)
// -----------------------------------------------------------------------------

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    username: text('username').notNull(),
    passwordHash: text('password_hash').notNull(),
    displayName: text('display_name').notNull(),
    role: text('role', {
      enum: ['administrator', 'editor', 'author', 'contributor', 'subscriber'],
    })
      .notNull()
      .default('subscriber'),
    totpSecret: text('totp_secret'),
    status: text('status', { enum: ['active', 'inactive', 'locked'] })
      .notNull()
      .default('active'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('users_email_uidx').on(table.email),
    uniqueIndex('users_username_uidx').on(table.username),
  ],
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    ip: text('ip'),
    userAgent: text('user_agent'),
    expiresAt: integer('expires_at').notNull(),
  },
  (table) => [
    uniqueIndex('sessions_token_hash_uidx').on(table.tokenHash),
    index('sessions_user_id_idx').on(table.userId),
    index('sessions_expires_at_idx').on(table.expiresAt),
  ],
);

// -----------------------------------------------------------------------------
// 3. Media Library (Cloudflare R2 + Cloudflare Images)
// -----------------------------------------------------------------------------

export const media = sqliteTable(
  'media',
  {
    id: text('id').primaryKey(),
    siteId: text('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'cascade' }),
    r2Key: text('r2_key').notNull(),
    cfImageId: text('cf_image_id'),
    filename: text('filename').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    width: integer('width'),
    height: integer('height'),
    altText: text('alt_text').notNull().default(''),
    caption: text('caption').notNull().default(''),
    uploadedBy: text('uploaded_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('media_r2_key_uidx').on(table.r2Key),
    index('media_site_created_idx').on(table.siteId, table.createdAt),
  ],
);

// -----------------------------------------------------------------------------
// 4. Contents (Posts, Pages, Custom Post Types) & Revisions
// -----------------------------------------------------------------------------

export const contents = sqliteTable(
  'contents',
  {
    id: text('id').primaryKey(),
    siteId: text('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'cascade' }),
    type: text('type').notNull().default('post'),
    status: text('status', {
      enum: ['draft', 'pending', 'published', 'scheduled', 'trash'],
    })
      .notNull()
      .default('draft'),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    excerpt: text('excerpt').notNull().default(''),
    editorMode: text('editor_mode', { enum: ['classic', 'block', 'builder'] })
      .notNull()
      .default('block'),
    bodyHtml: text('body_html').notNull().default(''),
    bodyJson: text('body_json'),
    builderJson: text('builder_json'),
    featuredMediaId: text('featured_media_id').references(() => media.id, {
      onDelete: 'set null',
    }),
    authorId: text('author_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    parentId: text('parent_id'),
    publishedAt: integer('published_at'),
    metaJson: text('meta_json').notNull().default('{}'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('contents_site_type_slug_uidx').on(
      table.siteId,
      table.type,
      table.slug,
    ),
    index('contents_site_status_published_idx').on(
      table.siteId,
      table.status,
      table.publishedAt,
    ),
    index('contents_author_idx').on(table.authorId),
  ],
);

export const contentRevisions = sqliteTable(
  'content_revisions',
  {
    id: text('id').primaryKey(),
    contentId: text('content_id')
      .notNull()
      .references(() => contents.id, { onDelete: 'cascade' }),
    authorId: text('author_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    snapshotJson: text('snapshot_json').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('content_revisions_content_created_idx').on(
      table.contentId,
      table.createdAt,
    ),
  ],
);

// -----------------------------------------------------------------------------
// 5. Taxonomies & Terms
// -----------------------------------------------------------------------------

export const taxonomies = sqliteTable(
  'taxonomies',
  {
    id: text('id').primaryKey(),
    siteId: text('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    hierarchical: integer('hierarchical', { mode: 'boolean' })
      .notNull()
      .default(false),
    objectTypesJson: text('object_types_json').notNull().default('["post"]'),
  },
  (table) => [
    uniqueIndex('taxonomies_site_slug_uidx').on(table.siteId, table.slug),
  ],
);

export const terms = sqliteTable(
  'terms',
  {
    id: text('id').primaryKey(),
    taxonomyId: text('taxonomy_id')
      .notNull()
      .references(() => taxonomies.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    parentId: text('parent_id'),
  },
  (table) => [
    uniqueIndex('terms_taxonomy_slug_uidx').on(table.taxonomyId, table.slug),
  ],
);

export const contentTerms = sqliteTable(
  'content_terms',
  {
    contentId: text('content_id')
      .notNull()
      .references(() => contents.id, { onDelete: 'cascade' }),
    termId: text('term_id')
      .notNull()
      .references(() => terms.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.contentId, table.termId] }),
    index('content_terms_term_idx').on(table.termId),
  ],
);

// -----------------------------------------------------------------------------
// 6. Menus & Navigation
// -----------------------------------------------------------------------------

export const menus = sqliteTable(
  'menus',
  {
    id: text('id').primaryKey(),
    siteId: text('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    location: text('location').notNull(),
    itemsJson: text('items_json').notNull().default('[]'),
  },
  (table) => [
    uniqueIndex('menus_site_location_uidx').on(table.siteId, table.location),
  ],
);

// -----------------------------------------------------------------------------
// 7. Comments & Moderation
// -----------------------------------------------------------------------------

export const comments = sqliteTable(
  'comments',
  {
    id: text('id').primaryKey(),
    contentId: text('content_id')
      .notNull()
      .references(() => contents.id, { onDelete: 'cascade' }),
    parentId: text('parent_id'),
    authorUserId: text('author_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    authorName: text('author_name').notNull(),
    authorEmail: text('author_email').notNull(),
    body: text('body').notNull(),
    status: text('status', { enum: ['approved', 'pending', 'spam', 'trash'] })
      .notNull()
      .default('pending'),
    ipHash: text('ip_hash'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('comments_content_status_idx').on(table.contentId, table.status),
  ],
);

// -----------------------------------------------------------------------------
// 8. SEO & Redirects (Phase 2 — Yoast SEO Parity)
// -----------------------------------------------------------------------------

export const seoMeta = sqliteTable(
  'seo_meta',
  {
    contentId: text('content_id')
      .primaryKey()
      .references(() => contents.id, { onDelete: 'cascade' }),
    focusKeyword: text('focus_keyword').notNull().default(''),
    titleTemplate: text('title_template').notNull().default(''),
    metaDescription: text('meta_description').notNull().default(''),
    canonicalUrl: text('canonical_url').notNull().default(''),
    robots: text('robots').notNull().default('index,follow'),
    ogTitle: text('og_title').notNull().default(''),
    ogDescription: text('og_description').notNull().default(''),
    ogImageId: text('og_image_id').references(() => media.id, {
      onDelete: 'set null',
    }),
    twitterCard: text('twitter_card').notNull().default('summary_large_image'),
    schemaType: text('schema_type').notNull().default('Article'),
    schemaJson: text('schema_json').notNull().default('{}'),
    updatedAt: integer('updated_at').notNull(),
  },
);

export const redirects = sqliteTable(
  'redirects',
  {
    id: text('id').primaryKey(),
    siteId: text('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'cascade' }),
    sourcePath: text('source_path').notNull(),
    targetUrl: text('target_url').notNull(),
    statusCode: integer('status_code').notNull().default(301),
    hits: integer('hits').notNull().default(0),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('redirects_site_source_uidx').on(table.siteId, table.sourcePath),
  ],
);

// -----------------------------------------------------------------------------
// 9. Security (Phase 3 — Wordfence Parity)
// -----------------------------------------------------------------------------

export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    siteId: text('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull().default(''),
    targetId: text('target_id').notNull().default(''),
    ipHash: text('ip_hash').notNull().default(''),
    metadataJson: text('metadata_json').notNull().default('{}'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('audit_logs_site_created_idx').on(table.siteId, table.createdAt),
    index('audit_logs_action_idx').on(table.action),
  ],
);

export const ipRules = sqliteTable(
  'ip_rules',
  {
    id: text('id').primaryKey(),
    siteId: text('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'cascade' }),
    ip: text('ip').notNull(),
    ruleType: text('rule_type', { enum: ['block', 'allow'] })
      .notNull()
      .default('block'),
    reason: text('reason').notNull().default(''),
    expiresAt: integer('expires_at'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('ip_rules_site_ip_uidx').on(table.siteId, table.ip),
  ],
);

// -----------------------------------------------------------------------------
// 10. Mailer (Phase 3 — WP Mail SMTP Parity)
// -----------------------------------------------------------------------------

export const emailLogs = sqliteTable(
  'email_logs',
  {
    id: text('id').primaryKey(),
    siteId: text('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'cascade' }),
    toAddressesJson: text('to_addresses_json').notNull(),
    subject: text('subject').notNull(),
    provider: text('provider').notNull().default('console'),
    status: text('status', { enum: ['queued', 'sent', 'failed'] })
      .notNull()
      .default('queued'),
    attempts: integer('attempts').notNull().default(0),
    errorMessage: text('error_message'),
    payloadJson: text('payload_json').notNull().default('{}'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('email_logs_site_created_idx').on(table.siteId, table.createdAt),
    index('email_logs_status_idx').on(table.status),
  ],
);

// -----------------------------------------------------------------------------
// 11. Forms (Phase 4 — Contact Form 7 & WPForms Parity)
// -----------------------------------------------------------------------------

export const forms = sqliteTable(
  'forms',
  {
    id: text('id').primaryKey(),
    siteId: text('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    fieldsJson: text('fields_json').notNull().default('[]'),
    settingsJson: text('settings_json').notNull().default('{}'),
    notifyEmail: text('notify_email').notNull().default(''),
    webhookUrl: text('webhook_url').notNull().default(''),
    status: text('status', { enum: ['active', 'inactive'] })
      .notNull()
      .default('active'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('forms_site_slug_uidx').on(table.siteId, table.slug),
  ],
);

export const formSubmissions = sqliteTable(
  'form_submissions',
  {
    id: text('id').primaryKey(),
    formId: text('form_id')
      .notNull()
      .references(() => forms.id, { onDelete: 'cascade' }),
    dataJson: text('data_json').notNull(),
    filesJson: text('files_json').notNull().default('[]'),
    ipHash: text('ip_hash').notNull().default(''),
    userAgent: text('user_agent').notNull().default(''),
    status: text('status', { enum: ['new', 'read', 'spam'] })
      .notNull()
      .default('new'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('form_submissions_form_created_idx').on(table.formId, table.createdAt),
  ],
);
