# Master Plan: WordPress Clone — 100% Cloudflare Stack

> **Visi:** Membangun CMS modern pengganti WordPress dengan **0% PHP** dan **0% Next.js**, menghadirkan **full parity** fitur inti WordPress serta **Top 10+ plugin terpopuler** sebagai modul *first-party* yang berjalan **100% native di Cloudflare Stack**.

---

## 1. Cloudflare Stack Architecture

Seluruh sistem berjalan native di atas ekosistem Cloudflare tanpa server/VPS eksternal:

| Fungsi | Layanan Cloudflare | Penggunaan di Sistem |
| :--- | :--- | :--- |
| **Compute (API & Public SSR)** | **Cloudflare Workers** | Menjalankan **Hono** (Backend API & Plugin/Hook Engine) dan **Astro** (`@astrojs/cloudflare` untuk Public SSR & SEO). |
| **Admin & Visual Builder Hosting** | **Cloudflare Workers Static Assets** | Hosting SPA Admin Dashboard, Classic/Block Editor (TipTap), dan Visual Page Builder (Puck). |
| **Database** | **Cloudflare D1** | Relational SQLite serverless di Edge (dengan Drizzle ORM `drizzle-orm/d1` + FTS5 untuk full-text search). |
| **Media & Archive Storage** | **Cloudflare R2** | Menyimpan Media Library, gambar produk, file upload form, backup UpdraftPlus, dan paket migrasi (gratis egress). |
| **Edge & Object Cache** | **Cloudflare Cache API + KV** | Full-page HTML caching (pengganti LiteSpeed Cache), cache `site_options`, menu, dan redirect rules. |
| **Rate Limit & State** | **Cloudflare Durable Objects** | Rate limiting ketat, brute-force login lockout, dan session/lock terdistribusi (pengganti Wordfence). |
| **Background Queue** | **Cloudflare Queues** | Antrean kirim email (WP Mail SMTP), webhook form, dan notifikasi order dengan *auto-retry*. |
| **Long-Running Jobs** | **Cloudflare Workflows** | Eksekusi multi-step yang tahan banting untuk **Backup terjadwal** dan **Export/Import Migrasi** tanpa terkena batas CPU Worker. |
| **Scheduler** | **Cloudflare Cron Triggers** | Menjalankan scheduled post publishing, jadwal backup rutin, dan pembersihan sesi/cache lama. |
| **Image Optimization** | **Cloudflare Images** | Auto-konversi WebP/AVIF, resize responsif, dan optimasi gambar otomatis via URL. |
| **Security & Anti-Spam** | **Cloudflare WAF + Turnstile** | Firewall edge, DDoS protection, dan proteksi anti-bot untuk login, komentar, dan form. |

---

## 2. WordPress Core Parity Matrix

Semua fitur inti WordPress yang dibangun di `@wpclone/core` & `@wpclone/db`:

| Fitur WordPress Core | Implementasi di Cloudflare Stack |
| :--- | :--- |
| **Posts, Pages & Custom Post Types (CPT)** | Tabel `contents` di **D1** dengan `type` (`post`, `page`, `product`, custom CPT), `status` (`draft`, `pending`, `published`, `scheduled`, `trash`), `slug`, `parent_id`. |
| **Taxonomies (Categories, Tags, Custom)** | Tabel `taxonomies`, `terms` (hierarkis via `parent_id`), dan `content_terms` di **D1**. |
| **Custom Fields (`postmeta` / ACF-like)** | Kolom `meta_json` (`TEXT` JSON) + registry definisi field per CPT. |
| **Revisions & Autosave** | Tabel `content_revisions` menyimpan snapshot judul, konten, dan layout builder untuk *diff* & *restore*. |
| **Media Library** | Upload langsung ke **Cloudflare R2** via presigned URL, metadata di **D1**, transformasi & WebP/AVIF via **Cloudflare Images**. |
| **Menus & Navigation** | Nested tree JSON di **D1** + di-cache di **Cloudflare KV** per *menu location* (`primary`, `footer`, `mobile`). |
| **Comments & Moderation** | Nested comments (`parent_id`), moderasi (`approved`, `pending`, `spam`, `trash`), proteksi **Cloudflare Turnstile**. |
| **Users, Roles & Capabilities (RBAC)** | 5 Role bawaan WordPress (`Administrator`, `Editor`, `Author`, `Contributor`, `Subscriber`) + *granular capabilities*. |
| **Permalinks & Routing** | Custom permalink structure (`/%postname%/`, `/%year%/%month%/%postname%/`, `/blog/%postname%/`) dirender dinamis via **Astro di Workers**. |
| **Settings / Options API** | Tabel `site_options` di **D1** dengan layer baca cepat di **Cloudflare KV**. |
| **Plugin & Hook System** | `HookRegistry` (`addAction`, `doAction`, `addFilter`, `applyFilters`) + toggle aktif/nonaktif modul dari Admin. |
| **Scheduled Publishing** | **Cloudflare Cron Triggers** tiap menit untuk mempublikasikan konten berstatus `scheduled`. |

---

## 3. Top 10+ Favourite Plugins Parity Matrix

Setiap plugin populer dibangun sebagai modul *first-party* yang terintegrasi penuh dengan Cloudflare bindings:

### 1. Elementor → `@wpclone/builder`
* **Visual Drag-and-Drop Page Builder** (Puck) di Admin SPA.
* **JSON AST Storage:** Layout (Section → Container/Grid → Widget) disimpan sebagai JSON bersih di **D1**.
* **Widget Parity:** Heading, Rich Text, Image, Video, Button, Spacer, Divider, Columns/Grid, Tabs, Accordion, Carousel, Pricing Table, Testimonial, Embed/HTML, Dynamic Post Grid, Form Embed, Product Grid.
* **Fitur Pro Bawaan:** Responsive breakpoint controls (Desktop/Tablet/Mobile), Global Colors & Typography, Reusable Header/Footer & Section Templates, Undo/Redo, Live Preview.
* **SSR Rendering:** Komponen widget dirender di **Cloudflare Workers (Astro SSR)** menjadi HTML murni tanpa JS bloat.

### 2. Yoast SEO → `@wpclone/seo`
* **Meta & Social Tags:** Title template (`%%title%% %%sep%% %%sitename%%`), meta description, canonical, `robots`, OpenGraph & Twitter Cards.
* **Structured Data (JSON-LD):** Auto-generate `Organization`, `WebSite`, `Article`, `Product`, `BreadcrumbList`, dan `FAQPage`.
* **XML Sitemaps & Robots:** Endpoint dinamis `/sitemap.xml` & `/robots.txt` langsung dari Workers + di-cache di **Cloudflare Cache API**.
* **SEO & Readability Analyzer:** Analisis *real-time* di editor (fokus keyword, panjang kalimat, struktur heading, alt image).
* **Redirect Manager:** 301/302/410 redirects otomatis saat slug berubah, disimpan di **D1** + disinkronkan ke **Cloudflare KV** untuk lookup sub-millisecond di Edge.

### 3. Classic Editor (+ Block Editor) → `@wpclone/editor`
* **Dual-Mode Editor** berbasis **TipTap**:
  * **Mode Classic:** Toolbar lengkap ala TinyMCE (Format, Heading, Lists, Table, Link, Insert Media R2, HTML Source View).
  * **Mode Block:** Slash command (`/`), drag-handle antar blok, embed, callout, code block.
* Dapat dipilih secara global di Site Settings maupun per-post.

### 4. Contact Form 7 & WPForms → `@wpclone/forms`
* **Dual Mode Form Creation:**
  * **Visual Drag-and-Drop Builder (ala WPForms):** Text, Email, Textarea, Select, Radio, Checkbox, File Upload (ke **R2**), Date, Multi-step, Conditional Logic.
  * **Quick Shortcode Mode (ala CF7):** Embed ringkas `[form id="contact"]` atau lewat Widget Builder.
* **Anti-Spam:** **Cloudflare Turnstile** + Honeypot + Rate Limit di **Durable Objects**.
* **Entries & Actions:** Simpan *submission* ke **D1** (inbox + export CSV), kirim email via **Cloudflare Queues** (`@wpclone/mailer`), dan trigger Webhook.

### 5. LiteSpeed Cache → `@wpclone/cache`
* **Edge Full-Page Caching:** Menggunakan **Cloudflare Cache API** dengan `Cache-Control` + `stale-while-revalidate`.
* **Smart Auto-Purge:** Saat post, menu, atau produk diperbarui, sistem otomatis menghapus cache URL terkait via Cache API / Cloudflare Purge API.
* **Object Cache:** Caching query `site_options`, menu, dan redirect di **Cloudflare KV**.
* **Media Optimization:** Auto-WebP/AVIF & responsive `srcset` via **Cloudflare Images** + native lazy loading.
* **Admin Controls:** Tombol *Purge All Cache*, *Purge Current Page*, serta bypass rule untuk `/cart`, `/checkout`, `/admin`.

### 6. WooCommerce → `@wpclone/commerce`
* **Catalog:** Simple Product, Variable Product (harga/stok per varian), Digital/Downloadable Product (file private di **R2** dengan presigned download link), SKU, Inventory tracking, Product Categories & Attributes.
* **Cart & Checkout:** Cart state di **D1/KV**, Coupon/Discount engine, Tax rules, Shipping Zones & Rates.
* **Payment Gateways:** Integrasi via Fetch API di Workers untuk **Stripe**, **Midtrans / Xendit**, dan **Manual Bank Transfer / COD** beserta endpoint webhook verifikasi signature.
* **Order & Customer Portal:** Status order (`pending`, `processing`, `completed`, `cancelled`, `refunded`), invoice, email otomatis via **Cloudflare Queues**, halaman `/my-account`.

### 7. Wordfence Security → `@wpclone/security`
* **Edge Firewall & Bot Defense:** **Cloudflare WAF** + **Cloudflare Turnstile** pada login, registrasi, komentar, dan form.
* **Brute-Force & Rate Limiting:** Counter per IP/username di **Cloudflare Durable Objects** untuk lockout otomatis.
* **Auth Hardening:** **2FA (TOTP)**, session management di **D1/KV** (revoke all sessions), password hashing Web Crypto (`PBKDF2`/`scrypt`).
* **Upload & Content Guard:** Validasi *magic bytes* file sebelum upload ke **R2**, sanitasi HTML/SVG, Audit Log lengkap di **D1**, dan IP Blocklist di **KV**.

### 8. WP Mail SMTP → `@wpclone/mailer`
* **Queue-Powered Email Delivery:** Semua email dikirim melalui **Cloudflare Queues** dengan *exponential backoff retry* agar request user tetap instan.
* **Provider Support (Workers-Native HTTP API):** **Resend**, **AWS SES**, **Postmark**, **Mailgun**, **Brevo**, serta **Cloudflare Email Routing**.
* **Email Logs & Testing:** Log pengiriman di **D1**, status sent/failed, retry manual, dan tombol *Send Test Email*.

### 9. UpdraftPlus → `@wpclone/backup`
* **Scheduled Automated Backups:** Dipicu oleh **Cloudflare Cron Triggers** (harian/mingguan/bulanan).
* **Durable Multi-Step Backup:** Dijalankan via **Cloudflare Workflows** untuk mengekspor seluruh tabel **D1** secara bertahap (chunked NDJSON/SQL terkompresi) + manifest daftar aset **R2**, lalu menyimpannya ke bucket/prefix backup di **R2**.
* **Retention & Restore:** Auto-hapus backup lama sesuai kebijakan retensi, download arsip, dan *One-Click Restore* via **Cloudflare Workflows**.

### 10. All-in-One WP Migration → `@wpclone/migration`
* **Full Site Export/Import:** Dijalankan lewat **Cloudflare Workflows** untuk mengemas seluruh database **D1** + manifest/aset **R2** ke paket `.wpc.tar.gz` di **R2**.
* **Domain Search & Replace:** Penggantian URL domain lama ke domain baru secara otomatis di seluruh tabel dan JSON Page Builder saat import.
* **WordPress WXR Importer:** Importer opsional untuk memigrasikan post, page, kategori, dan media dari situs WordPress lama ke sistem ini.

---

## 4. Database Schema Blueprint (Cloudflare D1 — SQLite + Drizzle ORM)

Semua tabel menggunakan `TEXT` (UUIDv7) untuk primary key, `INTEGER` (Unix timestamp ms) untuk waktu, `INTEGER` (cents/minor unit) untuk harga, dan `TEXT` untuk payload JSON.

### Tabel Inti (Core CMS)
* `sites` — `id`, `domain`, `name`, `settings_json`, `created_at`
* `users` — `id`, `email`, `username`, `password_hash`, `display_name`, `role`, `totp_secret`, `status`, `created_at`
* `sessions` — `id`, `user_id`, `token_hash`, `ip`, `user_agent`, `expires_at`
* `contents` — `id`, `site_id`, `type`, `status`, `slug`, `title`, `excerpt`, `editor_mode`, `body_html`, `body_json`, `builder_json`, `featured_media_id`, `author_id`, `parent_id`, `published_at`, `meta_json`, `created_at`, `updated_at`
* `contents_fts` — SQLite **FTS5** virtual table untuk pencarian konten instan.
* `content_revisions` — `id`, `content_id`, `author_id`, `snapshot_json`, `created_at`
* `taxonomies`, `terms`, `content_terms`
* `media` — `id`, `site_id`, `r2_key`, `cf_image_id`, `filename`, `mime_type`, `size_bytes`, `width`, `height`, `alt_text`, `caption`, `uploaded_by`, `created_at`
* `menus` — `id`, `site_id`, `name`, `location`, `items_json`
* `comments` — `id`, `content_id`, `parent_id`, `author_user_id`, `author_name`, `author_email`, `body`, `status`, `ip_hash`, `created_at`
* `site_options` — `site_id`, `key`, `value_json`, `autoload`

### Tabel Modul Plugin
* **SEO:** `seo_meta`, `redirects`
* **Forms:** `forms`, `form_submissions`
* **Commerce:** `products`, `product_variants`, `coupons`, `carts`, `orders`, `order_items`
* **Security:** `audit_logs`, `ip_rules`
* **Mailer:** `email_logs`
* **Backup:** `backups`

---

## 5. Struktur Monorepo

```text
wordpress-clone/
├── apps/
│   ├── api/                 # Cloudflare Worker: Hono API, Hooks, Queue Consumer, Cron & Workflows
│   ├── web/                 # Cloudflare Worker: Astro SSR Public Renderer + SEO + Edge Cache
│   └── admin/               # Cloudflare Workers Static Assets: Vite + React Admin & Visual Builder
├── packages/
│   ├── cf/                  # Typed Cloudflare Bindings (D1, R2, KV, DO, Queues, Workflows, Images, Turnstile)
│   ├── core/                # Auth, RBAC, HookRegistry (Actions/Filters), Settings, Types
│   ├── db/                  # Drizzle ORM (D1/SQLite) Schema, Migrations, Seeders
│   ├── editor/              # Classic Editor & Block Editor (TipTap)
│   ├── builder/             # Elementor-like Visual Page Builder (Puck) + Shared Widget Schema
│   ├── seo/                 # Yoast-like Meta, JSON-LD, Sitemap XML, Redirects, Analyzer
│   ├── forms/               # Contact Form 7 & WPForms Engine + Turnstile
│   ├── cache/               # LiteSpeed-like Edge Cache API, KV Object Cache, Images Opt
│   ├── commerce/            # WooCommerce-like Products, Cart, Checkout, Payments, Orders
│   ├── security/            # Wordfence-like Durable Objects Rate Limit, 2FA, Audit Log, Guard
│   ├── mailer/              # WP Mail SMTP-like Queues Mailer (Resend/SES/Postmark) & Logs
│   ├── backup/              # UpdraftPlus-like Cron + Workflows Scheduled Backup to R2
│   └── migration/           # All-in-One Migration Workflows Export/Import + WP WXR Importer
├── infra/
│   └── cloudflare/          # wrangler.jsonc templates & Cloudflare resource provisioning scripts
├── docs/
├── PLAN.md
└── README.md
```

---

## 6. Phased Execution Roadmap

### Phase 0: Cloudflare Foundation & Monorepo Setup (Minggu 1)
* Setup pnpm workspace + Turborepo + TypeScript strict config.
* Setup `wrangler.jsonc` dengan bindings lokal/remote: **D1**, **R2**, **KV**, **Durable Objects**, **Queues**, **Workflows**.
* Setup `packages/db` (Drizzle ORM untuk D1 + migrasi awal) dan `packages/cf`.
* Bootstrap `apps/api` (Hono Worker), `apps/web` (Astro `@astrojs/cloudflare`), dan `apps/admin` (Vite + React + Tailwind).
* **Verifikasi:** `wrangler dev` berjalan lokal; deploy awal ke Cloudflare Workers sukses membaca D1 & R2.

### Phase 1: WordPress Core CMS & Classic/Block Editor (Minggu 2–3)
* Implementasi Auth & 5-role RBAC + Hook System (`packages/core`).
* CRUD Posts, Pages, CPT, Taxonomies, Revisions, Menus, Comments, Settings, FTS5 Search.
* Media Library (presigned upload ke **R2** + integrasi **Cloudflare Images**).
* Implementasi `@wpclone/editor` (TipTap dual-mode: Classic & Block).
* Public SSR di **Astro Workers** + Scheduled Publishing via **Cron Triggers**.
* **Verifikasi:** Login admin, tulis post (Classic/Block), upload media ke R2, tampil SSR cepat di Edge.

### Phase 2: Visual Page Builder (Elementor) & SEO (Yoast) (Minggu 4–6)
* Implementasi `@wpclone/builder` (Puck) dengan 15+ widget inti, responsive controls, global styles, dan header/footer builder.
* Astro SSR renderer untuk JSON Page Builder (zero-JS HTML output).
* Implementasi `@wpclone/seo`: meta editor, keyword/readability analyzer, JSON-LD, `/sitemap.xml`, `/robots.txt`, dan 301 Redirects di **KV**.
* **Verifikasi:** Buat landing page drag-and-drop; cek HTML SSR, validasi JSON-LD, Lighthouse SEO & Performance > 95.

### Phase 3: Edge Cache (LiteSpeed), Security (Wordfence) & Mailer (WP Mail SMTP) (Minggu 7–8)
* Implementasi `@wpclone/cache`: Cloudflare Cache API + auto-purge saat konten diedit + KV object cache + Cloudflare Images.
* Implementasi `@wpclone/security`: Cloudflare Turnstile, Durable Objects login rate limit/lockout, 2FA TOTP, Audit Log, upload magic-byte guard, KV IP blocklist.
* Implementasi `@wpclone/mailer`: Cloudflare Queues email consumer (Resend/SES/Postmark) + email logs + test email.
* **Verifikasi:** Cache HIT/MISS & auto-purge bekerja; brute-force lockout & 2FA aktif; email terkirim via Queues dan tercatat di D1.

### Phase 4: Forms (Contact Form 7 & WPForms) (Minggu 9)
* Implementasi `@wpclone/forms`: Visual drag-and-drop builder + quick shortcode embed, file upload ke **R2**, **Turnstile** anti-spam, submissions inbox + CSV export + email & webhook via Queues.
* **Verifikasi:** Embed form di halaman builder, submit data, tervalidasi Turnstile, masuk inbox D1, dan notifikasi email terkirim.

### Phase 5: E-Commerce (WooCommerce) (Minggu 10–13)
* Implementasi `@wpclone/commerce`: Simple, Variable & Digital Products (R2 presigned downloads), SKU/Stock, Cart, Coupons, Tax, Shipping Zones.
* Payment Gateway integration (Stripe, Midtrans/Xendit, Bank Transfer) + webhook handler di Workers.
* Order dashboard, `/my-account`, invoice, dan Product JSON-LD SEO.
* **Verifikasi:** Alur belanja end-to-end (pilih varian → cart → kupon → checkout sandbox → webhook update order → stok berkurang & email terkirim).

### Phase 6: Backup (UpdraftPlus) & Migration (All-in-One) (Minggu 14–15)
* Implementasi `@wpclone/backup`: **Cron Triggers** + **Cloudflare Workflows** untuk export D1 & manifest R2 berkala, retensi otomatis, dan one-click restore.
* Implementasi `@wpclone/migration`: Full site export/import `.wpc.tar.gz` via **Workflows** + domain search-and-replace + WordPress WXR XML importer.
* **Verifikasi:** Jalankan scheduled backup ke R2, export penuh situs, lalu import ke instance/domain Cloudflare baru dengan seluruh konten, builder, produk, dan media utuh.
