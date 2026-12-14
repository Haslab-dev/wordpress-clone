# WordPress Clone — 100% Cloudflare Stack

Modern WordPress alternative dibangun tanpa PHP dan tanpa Next.js, dengan **full core parity** serta **Top 10+ plugin terpopuler** sebagai modul bawaan (*first-party packages*), berjalan **100% native di Cloudflare Stack**.

## Cloudflare Stack
- **Compute (API & Public SSR):** Cloudflare Workers (Hono + Astro `@astrojs/cloudflare`)
- **Admin & Visual Builder:** Cloudflare Workers Static Assets (Vite + React + Puck + TipTap)
- **Database:** Cloudflare D1 (SQLite + Drizzle ORM + FTS5)
- **Storage:** Cloudflare R2
- **Cache & State:** Cloudflare Cache API, KV, Durable Objects
- **Async & Scheduling:** Cloudflare Queues, Workflows, Cron Triggers
- **Media & Security:** Cloudflare Images, WAF, Turnstile

## Plugin Parity Bawaan
1. **Elementor** → `packages/builder`
2. **Yoast SEO** → `packages/seo`
3. **Classic Editor (+ Block Editor)** → `packages/editor`
4. **Contact Form 7 & WPForms** → `packages/forms`
5. **LiteSpeed Cache** → `packages/cache`
6. **WooCommerce** → `packages/commerce`
7. **Wordfence Security** → `packages/security`
8. **WP Mail SMTP** → `packages/mailer`
9. **UpdraftPlus** → `packages/backup`
10. **All-in-One WP Migration** → `packages/migration`

## Dokumentasi
- Lihat [PLAN.md](./PLAN.md) untuk arsitektur Cloudflare Stack lengkap, skema D1, dan roadmap Phase 0–6.
