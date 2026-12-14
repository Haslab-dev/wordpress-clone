# Master Plan: WordPress Clone — Full Hono on Cloudflare Stack

> **Visi:** Membangun CMS modern pengganti WordPress dengan **0% PHP**, **0% Next.js**, dan **tanpa monorepo/Turborepo overhead** — berjalan dalam **1 Cloudflare Worker tunggal (Full Hono)** + Workers Static Assets dengan **full core parity** serta **Top 10+ plugin terpopuler** sebagai modul *first-party*.

---

## 1. Arsitektur Full Hono + Cloudflare Stack

| Fungsi | Layanan Cloudflare | Penggunaan di Sistem |
| :--- | :--- | :--- |
| **Unified Compute & Public SSR** | **Cloudflare Workers (Hono)** | Menjalankan **Hono** + **Hono JSX** + **Alpine.js** (local & global state via `Alpine.store`) untuk Public SSR SEO-penuh, REST API, Plugin/Hook Engine, Queue Consumer, Cron Triggers, Durable Objects, dan Workflows dalam 1 Worker. |
| **Admin & Visual Builder** | **Cloudflare Workers Static Assets** | SPA Admin Dashboard, TipTap Classic/Block Editor, dan Puck Visual Page Builder dibuild ke `public/admin/` dan dilayani langsung oleh Worker yang sama. |
| **Database** | **Cloudflare D1** | Relational SQLite serverless di Edge (Drizzle ORM `drizzle-orm/d1` + FTS5 untuk full-text search). |
| **Media & Archive Storage** | **Cloudflare R2** | Media Library, upload form, produk digital, serta arsip backup & migrasi `.wpc.json.gz`. |
| **Edge & Object Cache** | **Cloudflare Cache API + KV** | Full-page HTML caching (`X-WPClone-Cache: HIT/MISS/BYPASS`), cache `site_options`, menu, dan redirect rules. |
| **Rate Limit & State** | **Cloudflare Durable Objects** | `RateLimiterDO` untuk brute-force login lockout & rate limiting form. |
| **Background Queue** | **Cloudflare Queues** | `MAIL_QUEUE` untuk antrean kirim email dengan *auto-retry*. |
| **Long-Running Jobs** | **Cloudflare Workflows** | `BackupWorkflow` untuk ekspor D1 & manifest R2 berkala tanpa terkena batas CPU Worker. |
| **Scheduler** | **Cloudflare Cron Triggers** | Scheduled post publishing & pemeliharaan berkala. |
| **Image & Security** | **Cloudflare Images + WAF + Turnstile** | Optimasi gambar (`/cdn-cgi/image/...`), firewall edge, dan anti-bot. |

---

## 2. Struktur Proyek (Single Worker, Zero Turborepo)

```text
wordpress-clone/
├── src/
│   ├── index.ts                 # Hono entry, RateLimiterDO, BackupWorkflow, queue & scheduled
│   ├── env.ts                   # Typed Cloudflare Env bindings
│   ├── db/
│   │   ├── schema.ts            # 26 tabel Drizzle ORM (Core, SEO, Security, Mailer, Forms, Commerce, Backup)
│   │   ├── index.ts             # createDb(d1)
│   │   └── migrations/          # SQL migrations + FTS5 triggers
│   ├── modules/                 # First-party WordPress Core & Plugin Parity Modules
│   │   ├── core/                # Auth (Web Crypto PBKDF2), 5-role RBAC, HookRegistry
│   │   ├── builder/             # Puck zero-JS SSR HTML renderer & schema
│   │   ├── seo/                 # Meta tags, JSON-LD, Sitemap XML, Robots.txt, Analyzer
│   │   ├── cache/               # Cache API, KV Epoch, Cloudflare Images helper
│   │   ├── security/            # Turnstile, 2FA TOTP, Magic-Byte Upload Guard, Audit Log, KV IP Blocklist
│   │   ├── mailer/              # Queues mailer + Resend/Postmark/Brevo/Mailgun
│   │   ├── forms/               # Form validator, progressive HTML renderer, CSV export
│   │   ├── commerce/            # Cart pricing, Stripe/Midtrans/Xendit gateways & webhooks
│   │   ├── backup/              # Gzip archive export to R2, retention, one-click restore
│   │   └── migration/           # .wpc.json.gz export/import, domain search-replace, WXR XML importer
│   ├── middleware/
│   │   ├── auth.ts              # Bearer token session auth & capability guards
│   │   └── edge-cache.ts        # Edge full-page HTML caching middleware
│   ├── routes/
│   │   ├── api/                 # REST API endpoints (/api/*)
│   │   └── web/                 # Public SSR routes (/, /:slug, /shop, /product/:slug, /cart, /my-account)
│   └── views/
│       └── Layout.tsx           # Hono JSX SSR Layout dengan 4 tema bawaan
├── admin/                       # Vite + React 19 + Tailwind CSS v4 + TipTap + Puck SPA
├── public/admin/                # Output build static assets untuk Workers Assets
├── infra/cloudflare/            # Template & script provisioning resource Cloudflare
├── drizzle.config.ts
├── package.json                 # Single root package.json
├── tsconfig.json
└── wrangler.jsonc               # Single Wrangler config
```

---

## 3. Roadmap Phase 0–6 (Completed)

- **Phase 0:** Single Worker Hono + Drizzle D1 + Typed `Env` + Admin SPA + Provisioning.
- **Phase 1:** Auth & 5-role RBAC, HookRegistry, CRUD Contents/Taxonomies/Menus/Comments/Settings, FTS5 Search, R2 Media Library, TipTap Classic/Block Editor, Hono JSX Public SSR, Cron Scheduled Publishing.
- **Phase 2:** Puck Visual Page Builder (17 widget + Zero-JS SSR) & Yoast SEO (Meta, JSON-LD, Sitemap, Robots, Analyzer, KV 301 Redirects).
- **Phase 3:** LiteSpeed Edge Cache (Cache API + KV Epoch + Images), Wordfence Security (Turnstile, `RateLimiterDO`, 2FA TOTP, Upload Guard, Audit Log, KV IP Blocklist), WP Mail SMTP (`MAIL_QUEUE` + HTTP providers).
- **Phase 4:** Contact Form 7 & WPForms (Builder, `[form id="..."]`, R2 upload, Honeypot, Turnstile, Inbox & CSV Export).
- **Phase 5:** WooCommerce (Simple/Variable/Digital Products, Cart, Coupons, Checkout, Stripe/Midtrans/Xendit Webhooks, Stock Decrement, `/shop`, `/product/:slug`, `/cart`, `/my-account`).
- **Phase 6:** UpdraftPlus Backup (`BackupWorkflow` + gzip R2 + retention + restore) & All-in-One Migration (`.wpc.json.gz`, Domain Search & Replace, WXR XML Importer).
