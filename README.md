# WordPress Clone — 100% Cloudflare Stack (Full Hono)

Modern WordPress alternative dibangun dengan **Full Hono** (1 Cloudflare Worker tunggal + Workers Static Assets), **0% PHP**, **0% Next.js**, dan **tanpa Turborepo/monorepo overhead**.

## Cloudflare Stack
- **Compute & Public SSR:** Cloudflare Workers (**Hono** + **Hono JSX** + **Alpine.js** untuk Public SSR interaktif, REST API, Hook Engine, Queue Consumer, Cron & Workflows)
- **Admin & Visual Builder:** Cloudflare Workers Static Assets (`public/admin`, dibuild dari `admin/` dengan Vite + React + TipTap + Puck)
- **Database:** Cloudflare D1 (SQLite + Drizzle ORM + FTS5)
- **Storage:** Cloudflare R2
- **Cache & State:** Cloudflare Cache API, KV, Durable Objects
- **Async & Scheduling:** Cloudflare Queues, Workflows, Cron Triggers
- **Media & Security:** Cloudflare Images, WAF, Turnstile

## Plugin Parity Bawaan (`src/modules/*`)
1. **Elementor** → `src/modules/builder` + `admin/src/components/PuckConfig.tsx`
2. **Yoast SEO** → `src/modules/seo`
3. **Classic Editor (+ Block Editor)** → `admin/src/components/WpEditor.tsx`
4. **Contact Form 7 & WPForms** → `src/modules/forms`
5. **LiteSpeed Cache** → `src/modules/cache`
6. **WooCommerce** → `src/modules/commerce`
7. **Wordfence Security** → `src/modules/security`
8. **WP Mail SMTP** → `src/modules/mailer`
9. **UpdraftPlus** → `src/modules/backup`
10. **All-in-One WP Migration** → `src/modules/migration`

## Quick Start

### 1. Cloudflare Edge Engine (Full Hono — Default)
```bash
bun install
bun run db:migrate:local
bun run dev
```

### 2. VPS Engine — Go Fiber (`adapters/go`)
```bash
bun run dev:go
```

### 3. VPS Engine — Rust Axum (`adapters/rust`)
```bash
bun run dev:rust
```

Semua engine menyajikan kontrak yang sama di **1 port** (`:8787`):
- Public SSR (SEO + Alpine.js): `http://localhost:8787/`
- Admin Dashboard (React + TipTap + Puck): `http://localhost:8787/admin/`
- API Health: `http://localhost:8787/api/health`

Lihat [PLAN.md](./PLAN.md) untuk arsitektur lengkap, skema D1, dan roadmap Phase 0–6.
