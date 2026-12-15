import { Database } from "bun:sqlite";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import KilatJS from "kilatjs/core";

const PORT = Number(process.env.PORT || 8787);
const DB_PATH = process.env.WPCLONE_DB_PATH || "./data/wpclone-bun.db";
const MIGRATIONS_DIR = resolve(process.env.WPCLONE_MIGRATIONS_DIR || "./src/db/migrations");
const PUBLIC_DIR = resolve(process.env.WPCLONE_PUBLIC_DIR || "./public");

// ── SQLite + Shared Migrations ──────────────────────────────────────────────
await Bun.$`mkdir -p ${resolve(DB_PATH, "..")}`.quiet();
const db = new Database(DB_PATH, { create: true });
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
db.exec(
  "CREATE TABLE IF NOT EXISTS _wpc_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)",
);

const applied = new Set(
  db
    .query<{ name: string }, []>("SELECT name FROM _wpc_migrations")
    .all()
    .map((r) => r.name),
);

for (const file of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort()) {
  if (applied.has(file)) continue;
  const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
  db.exec(sql);
  db.query("INSERT INTO _wpc_migrations (name, applied_at) VALUES (?1, ?2)").run(file, Date.now());
}

function defaultSiteId(): string {
  const row = db.query<{ id: string }, []>("SELECT id FROM sites LIMIT 1").get();
  return row?.id ?? "site_default";
}

function esc(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// ── KilatJS App ─────────────────────────────────────────────────────────────
const app = new KilatJS();

app.use(async (ctx, next) => {
  const res = await next();
  res.headers.set("Access-Control-Allow-Origin", "*");
  res.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  return res;
});

app.get("/api/health", (ctx) => {
  const row = db
    .query<{ cnt: number }, []>(
      "SELECT count(*) as cnt FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
    )
    .get();
  return ctx.json({
    status: "ok",
    adapter: "kilatjs-bun",
    tables: row?.cnt ?? 0,
    db: "bun:sqlite",
  });
});

app.get("/api/contents", (ctx) => {
  const siteId = defaultSiteId();
  const type = ctx.query.get("type") || "post";
  const items = db
    .query(
      "SELECT id, site_id as siteId, type, status, slug, title, excerpt, editor_mode as editorMode, body_html as bodyHtml, published_at as publishedAt, updated_at as updatedAt FROM contents WHERE site_id = ?1 AND type = ?2 ORDER BY created_at DESC LIMIT 50",
    )
    .all(siteId, type);
  return ctx.json({ items, total: items.length });
});

app.get("/admin", () => new Response(Bun.file(join(PUBLIC_DIR, "admin/index.html"))));
app.get("/admin/", () => new Response(Bun.file(join(PUBLIC_DIR, "admin/index.html"))));
app.get("/admin/*", (ctx) => {
  const rel = ctx.params["*"] || "index.html";
  const candidate = join(PUBLIC_DIR, "admin", rel);
  try {
    if (statSync(candidate).isFile()) return new Response(Bun.file(candidate));
  } catch {
    // fallback to SPA index.html
  }
  return new Response(Bun.file(join(PUBLIC_DIR, "admin/index.html")));
});

app.get("/web-assets/*", (ctx) => {
  const rel = ctx.params["*"] || "";
  return new Response(Bun.file(join(PUBLIC_DIR, "web-assets", rel)));
});

app.get("/", (ctx) => {
  const siteId = defaultSiteId();
  const site = db.query<{ name: string }, [string]>("SELECT name FROM sites WHERE id = ?1").get(siteId);
  const posts = db
    .query<{ slug: string; title: string; excerpt: string }, [string]>(
      "SELECT slug, title, excerpt FROM contents WHERE site_id = ?1 AND type = 'post' ORDER BY created_at DESC LIMIT 20",
    )
    .all(siteId);

  const cards =
    posts.length === 0
      ? `<p class="text-slate-500">No posts published yet. <a href="/admin/" class="underline">Open Admin</a></p>`
      : posts
          .map(
            (p) =>
              `<article class="rounded-xl border border-slate-200 bg-white p-6"><h2><a href="/${esc(p.slug)}">${esc(p.title)}</a></h2><p>${esc(p.excerpt)}</p></article>`,
          )
          .join("");

  return ctx.html(
    `<!doctype html><html><head><meta charset="utf-8"><title>${esc(site?.name || "WordPress Clone")}</title><link rel="stylesheet" href="/web-assets/style.css"><script defer src="/web-assets/alpine.min.js"></script></head><body class="bg-slate-50 text-slate-900 p-8"><main class="max-w-4xl mx-auto"><h1 class="text-3xl font-bold mb-6">${esc(site?.name || "WordPress Clone")} (KilatJS v0.2.0)</h1><div class="grid gap-4">${cards}</div></main></body></html>`,
  );
});

app.listen(PORT, () => {
  console.log(`⚡ WordPress Clone (KilatJS v0.2.0 Bun Adapter) listening on http://localhost:${PORT}`);
});
