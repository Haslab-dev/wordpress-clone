use std::{
    fs,
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};

use axum::{
    extract::{Path as AxumPath, Query, State},
    http::{HeaderMap, StatusCode},
    response::{Html, IntoResponse, Redirect, Response},
    routing::{get, post},
    Json, Router,
};
use hmac::Hmac;
use pbkdf2::pbkdf2;
use rand::RngCore;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tower_http::{cors::CorsLayer, services::ServeDir};
use uuid::Uuid;

#[derive(Clone)]
struct AppState {
    db: Arc<Mutex<Connection>>,
    media_dir: PathBuf,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

fn sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    hex::encode(hasher.finalize())
}

fn hash_password(password: &str) -> String {
    let mut salt = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut salt);
    let mut out = [0u8; 32];
    pbkdf2::<Hmac<Sha256>>(password.as_bytes(), &salt, 100_000, &mut out)
        .expect("pbkdf2 failed");
    format!(
        "pbkdf2$100000${}${}",
        hex::encode(salt),
        hex::encode(out)
    )
}

fn verify_password(password: &str, stored: &str) -> bool {
    let parts: Vec<&str> = stored.split('$').collect();
    if parts.len() != 4 || parts[0] != "pbkdf2" {
        return false;
    }
    let Ok(iters) = parts[1].parse::<u32>() else {
        return false;
    };
    let (Ok(salt), Ok(expected)) = (hex::decode(parts[2]), hex::decode(parts[3])) else {
        return false;
    };
    let mut out = vec![0u8; expected.len()];
    if pbkdf2::<Hmac<Sha256>>(password.as_bytes(), &salt, iters, &mut out).is_err() {
        return false;
    }
    out == expected
}

fn slugify(input: &str) -> String {
    input
        .to_lowercase()
        .trim()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '-' })
        .collect::<String>()
        .split('-')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("-")
}

fn open_and_migrate(db_path: &Path, migrations_dir: &Path) -> Connection {
    if let Some(parent) = db_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let conn = Connection::open(db_path).expect("failed to open sqlite");
    conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")
        .expect("pragma failed");
    conn.execute(
        "CREATE TABLE IF NOT EXISTS _wpc_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)",
        [],
    )
    .expect("create migrations table");

    let mut files: Vec<String> = fs::read_dir(migrations_dir)
        .expect("read migrations dir")
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            if name.ends_with(".sql") {
                Some(name)
            } else {
                None
            }
        })
        .collect();
    files.sort();

    for name in files {
        let exists: i64 = conn
            .query_row(
                "SELECT count(*) FROM _wpc_migrations WHERE name = ?1",
                params![&name],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if exists > 0 {
            continue;
        }
        let raw = fs::read_to_string(migrations_dir.join(&name)).expect("read migration");
        let cleaned = raw.replace("--> statement-breakpoint", "");
        conn.execute_batch(&cleaned)
            .unwrap_or_else(|e| panic!("migration {name} failed: {e}"));
        conn.execute(
            "INSERT INTO _wpc_migrations (name, applied_at) VALUES (?1, ?2)",
            params![&name, now_ms()],
        )
        .expect("record migration");
    }
    conn
}

fn default_site_id(conn: &Connection) -> String {
    conn.query_row("SELECT id FROM sites LIMIT 1", [], |r| r.get(0))
        .unwrap_or_else(|_| "default-site".to_string())
}

fn auth_user(conn: &Connection, headers: &HeaderMap) -> Option<(String, String, String)> {
    let auth = headers.get("authorization")?.to_str().ok()?;
    let token = auth.strip_prefix("Bearer ")?.trim();
    if token.is_empty() {
        return None;
    }
    let hash = sha256_hex(token);
    let now = now_ms();
    conn.query_row(
        "SELECT u.id, u.username, u.role, s.expires_at FROM sessions s INNER JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND u.status = 'active' LIMIT 1",
        params![hash],
        |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?)),
    )
    .ok()
    .and_then(|(id, uname, role, exp)| if exp > now { Some((id, uname, role)) } else { None })
}

#[tokio::main]
async fn main() {
    let port = std::env::var("PORT").unwrap_or_else(|_| "8787".to_string());
    let db_path = PathBuf::from(
        std::env::var("WPCLONE_DB_PATH").unwrap_or_else(|_| "./data/wpclone-rust.db".to_string()),
    );
    let migrations_dir = PathBuf::from(
        std::env::var("WPCLONE_MIGRATIONS_DIR")
            .unwrap_or_else(|_| "../../src/db/migrations".to_string()),
    );
    let public_dir = PathBuf::from(
        std::env::var("WPCLONE_PUBLIC_DIR").unwrap_or_else(|_| "../../public".to_string()),
    );
    let media_dir = PathBuf::from(
        std::env::var("WPCLONE_MEDIA_DIR").unwrap_or_else(|_| "./data/media".to_string()),
    );
    let _ = fs::create_dir_all(&media_dir);

    let conn = open_and_migrate(&db_path, &migrations_dir);
    let state = AppState {
        db: Arc::new(Mutex::new(conn)),
        media_dir,
    };

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/site", get(site_info))
        .route("/api/auth/status", get(auth_status))
        .route("/api/auth/setup", post(auth_setup))
        .route("/api/auth/login", post(auth_login))
        .route("/api/auth/me", get(auth_me))
        .route("/api/contents", get(list_contents).post(create_content))
        .route("/api/contents/by-slug/{slug}", get(get_content_by_slug))
        .route("/api/contents/{id}", get(get_content_by_id).delete(delete_content))
        .route("/api/settings/options", get(get_options))
        .route("/api/menus/{location}", get(get_menu))
        .route("/api/commerce/products", get(list_products))
        .route("/sitemap.xml", get(sitemap_xml))
        .route("/robots.txt", get(robots_txt))
        .route("/admin", get(|| async { Redirect::temporary("/admin/") }))
        .nest_service("/admin/", ServeDir::new(public_dir.join("admin")))
        .nest_service("/web-assets/", ServeDir::new(public_dir.join("web-assets")))
        .route("/", get(render_home))
        .route("/{*slug}", get(render_slug))
        .layer(CorsLayer::permissive())
        .with_state(state);

    let addr: SocketAddr = format!("0.0.0.0:{port}").parse().expect("valid addr");
    println!("WPClone Rust Axum adapter listening on http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}

async fn health(State(st): State<AppState>) -> Json<Value> {
    let db = st.db.lock().unwrap();
    let tables: i64 = db
        .query_row(
            "SELECT count(*) FROM sqlite_master WHERE type = 'table'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    Json(json!({
        "status": "ok",
        "engine": "rust-axum",
        "checks": {
            "sqlite": { "ok": tables > 0, "tables": tables },
            "storage": { "ok": true, "dir": st.media_dir.to_string_lossy() }
        }
    }))
}

async fn site_info(State(st): State<AppState>) -> Json<Value> {
    let db = st.db.lock().unwrap();
    let row: Result<(String, String, String), _> =
        db.query_row("SELECT id, name, domain FROM sites LIMIT 1", [], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        });
    match row {
        Ok((id, name, domain)) => Json(json!({ "id": id, "name": name, "domain": domain })),
        Err(_) => Json(json!({ "id": "default", "name": "WordPress Clone", "domain": "localhost" })),
    }
}

async fn auth_status(State(st): State<AppState>) -> Json<Value> {
    let db = st.db.lock().unwrap();
    let count: i64 = db
        .query_row("SELECT count(*) FROM users", [], |r| r.get(0))
        .unwrap_or(0);
    Json(json!({ "initialized": count > 0 }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SetupReq {
    site_name: Option<String>,
    email: String,
    username: String,
    password: String,
}

async fn auth_setup(State(st): State<AppState>, Json(body): Json<SetupReq>) -> Response {
    let db = st.db.lock().unwrap();
    let count: i64 = db
        .query_row("SELECT count(*) FROM users", [], |r| r.get(0))
        .unwrap_or(0);
    if count > 0 {
        return (StatusCode::CONFLICT, Json(json!({ "error": "Already initialized" }))).into_response();
    }
    let now = now_ms();
    let site_id = Uuid::new_v4().to_string();
    let user_id = Uuid::new_v4().to_string();
    let site_name = body.site_name.unwrap_or_else(|| "WordPress Clone".to_string());
    let pass_hash = hash_password(&body.password);

    let _ = db.execute(
        "INSERT INTO sites (id, domain, name, settings_json, created_at) VALUES (?1, 'localhost', ?2, '{}', ?3)",
        params![&site_id, &site_name, now],
    );
    let _ = db.execute(
        "INSERT INTO users (id, email, username, password_hash, display_name, role, status, created_at) VALUES (?1, ?2, ?3, ?4, ?3, 'administrator', 'active', ?5)",
        params![&user_id, body.email.to_lowercase(), &body.username, &pass_hash, now],
    );
    let _ = db.execute(
        "INSERT INTO contents (id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, author_id, published_at, meta_json, created_at, updated_at) VALUES (?1, ?2, 'post', 'published', 'hello-world', 'Hello World!', 'Welcome to WPClone Rust Axum adapter.', 'block', '<p>Running on Rust Axum + SQLite!</p>', ?3, ?4, '{}', ?4, ?4)",
        params![Uuid::new_v4().to_string(), &site_id, &user_id, now],
    );

    let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let _ = db.execute(
        "INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?1, ?2, ?3, ?4)",
        params![Uuid::new_v4().to_string(), &user_id, sha256_hex(&token), now + 7 * 24 * 3600 * 1000],
    );

    (
        StatusCode::CREATED,
        Json(json!({
            "token": token,
            "user": { "id": user_id, "email": body.email, "username": body.username, "displayName": body.username, "role": "administrator" }
        })),
    )
        .into_response()
}

#[derive(Deserialize)]
struct LoginReq {
    identifier: String,
    password: String,
}

async fn auth_login(State(st): State<AppState>, Json(body): Json<LoginReq>) -> Response {
    let db = st.db.lock().unwrap();
    let row: Result<(String, String, String, String, String), _> = db.query_row(
        "SELECT id, email, username, password_hash, role FROM users WHERE email = ?1 OR username = ?2 LIMIT 1",
        params![body.identifier.to_lowercase(), &body.identifier],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    );
    let Ok((uid, email, uname, hash, role)) = row else {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "Invalid credentials" }))).into_response();
    };
    if !verify_password(&body.password, &hash) {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "Invalid credentials" }))).into_response();
    }
    let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let now = now_ms();
    let _ = db.execute(
        "INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?1, ?2, ?3, ?4)",
        params![Uuid::new_v4().to_string(), &uid, sha256_hex(&token), now + 7 * 24 * 3600 * 1000],
    );
    Json(json!({
        "token": token,
        "user": { "id": uid, "email": email, "username": uname, "displayName": uname, "role": role }
    }))
    .into_response()
}

async fn auth_me(State(st): State<AppState>, headers: HeaderMap) -> Response {
    let db = st.db.lock().unwrap();
    match auth_user(&db, &headers) {
        Some((id, uname, role)) => {
            Json(json!({ "id": id, "username": uname, "displayName": uname, "role": role })).into_response()
        }
        None => (StatusCode::UNAUTHORIZED, Json(json!({ "error": "Unauthorized" }))).into_response(),
    }
}

#[derive(Deserialize)]
struct ListQuery {
    #[serde(rename = "type")]
    typ: Option<String>,
    q: Option<String>,
}

async fn list_contents(State(st): State<AppState>, Query(query): Query<ListQuery>) -> Json<Value> {
    let db = st.db.lock().unwrap();
    let site_id = default_site_id(&db);
    let typ = query.typ.unwrap_or_else(|| "post".to_string());
    let mut items = Vec::new();

    if let Some(q) = query.q.filter(|s| !s.trim().is_empty()) {
        if let Ok(mut stmt) = db.prepare(
            "SELECT c.id, c.title, c.slug, c.status, c.editor_mode, c.updated_at FROM contents_fts f INNER JOIN contents c ON c.id = f.content_id WHERE f.site_id = ?1 AND contents_fts MATCH ?2 LIMIT 20",
        ) {
            let match_q = format!("{}*", q.trim());
            if let Ok(rows) = stmt.query_map(params![site_id, match_q], |r| {
                Ok(json!({
                    "id": r.get::<_, String>(0)?,
                    "title": r.get::<_, String>(1)?,
                    "slug": r.get::<_, String>(2)?,
                    "status": r.get::<_, String>(3)?,
                    "editorMode": r.get::<_, String>(4)?,
                    "updatedAt": r.get::<_, i64>(5)?
                }))
            }) {
                for r in rows.flatten() {
                    items.push(r);
                }
            }
        }
    } else if let Ok(mut stmt) = db.prepare(
        "SELECT id, title, slug, status, editor_mode, updated_at FROM contents WHERE site_id = ?1 AND type = ?2 ORDER BY created_at DESC LIMIT 50",
    ) {
        if let Ok(rows) = stmt.query_map(params![site_id, typ], |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "title": r.get::<_, String>(1)?,
                "slug": r.get::<_, String>(2)?,
                "status": r.get::<_, String>(3)?,
                "editorMode": r.get::<_, String>(4)?,
                "updatedAt": r.get::<_, i64>(5)?
            }))
        }) {
            for r in rows.flatten() {
                items.push(r);
            }
        }
    }

    Json(json!({ "items": items }))
}

async fn get_content_by_slug(State(st): State<AppState>, AxumPath(slug): AxumPath<String>) -> Response {
    let db = st.db.lock().unwrap();
    let site_id = default_site_id(&db);
    let row: Result<Value, _> = db.query_row(
        "SELECT id, title, slug, status, editor_mode, body_html FROM contents WHERE site_id = ?1 AND slug = ?2 LIMIT 1",
        params![site_id, slug],
        |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "title": r.get::<_, String>(1)?,
                "slug": r.get::<_, String>(2)?,
                "status": r.get::<_, String>(3)?,
                "editorMode": r.get::<_, String>(4)?,
                "bodyHtml": r.get::<_, String>(5)?
            }))
        },
    );
    match row {
        Ok(item) => Json(json!({ "item": item })).into_response(),
        Err(_) => (StatusCode::NOT_FOUND, Json(json!({ "error": "Not found" }))).into_response(),
    }
}

async fn get_content_by_id(State(st): State<AppState>, AxumPath(id): AxumPath<String>) -> Response {
    let db = st.db.lock().unwrap();
    let row: Result<Value, _> = db.query_row(
        "SELECT id, title, slug, status, editor_mode, body_html, excerpt FROM contents WHERE id = ?1 LIMIT 1",
        params![id],
        |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "title": r.get::<_, String>(1)?,
                "slug": r.get::<_, String>(2)?,
                "status": r.get::<_, String>(3)?,
                "editorMode": r.get::<_, String>(4)?,
                "bodyHtml": r.get::<_, String>(5)?,
                "excerpt": r.get::<_, String>(6)?
            }))
        },
    );
    match row {
        Ok(item) => Json(json!({ "item": item })).into_response(),
        Err(_) => (StatusCode::NOT_FOUND, Json(json!({ "error": "Not found" }))).into_response(),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateContentReq {
    #[serde(rename = "type")]
    typ: Option<String>,
    status: Option<String>,
    title: String,
    slug: Option<String>,
    excerpt: Option<String>,
    editor_mode: Option<String>,
    body_html: Option<String>,
}

async fn create_content(
    State(st): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<CreateContentReq>,
) -> Response {
    let db = st.db.lock().unwrap();
    let Some((uid, _, _)) = auth_user(&db, &headers) else {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "Unauthorized" }))).into_response();
    };
    let id = Uuid::new_v4().to_string();
    let now = now_ms();
    let slug = body
        .slug
        .map(|s| slugify(&s))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| format!("{}-{}", slugify(&body.title), &id[id.len() - 6..]));

    let _ = db.execute(
        "INSERT INTO contents (id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, author_id, published_at, meta_json, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, '{}', ?11, ?11)",
        params![
            &id,
            default_site_id(&db),
            body.typ.unwrap_or_else(|| "post".to_string()),
            body.status.unwrap_or_else(|| "draft".to_string()),
            &slug,
            &body.title,
            body.excerpt.unwrap_or_default(),
            body.editor_mode.unwrap_or_else(|| "block".to_string()),
            body.body_html.unwrap_or_default(),
            &uid,
            now
        ],
    );
    (StatusCode::CREATED, Json(json!({ "item": { "id": id, "slug": slug, "title": body.title } }))).into_response()
}

async fn delete_content(
    State(st): State<AppState>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<String>,
) -> Response {
    let db = st.db.lock().unwrap();
    if auth_user(&db, &headers).is_none() {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "Unauthorized" }))).into_response();
    }
    let _ = db.execute("DELETE FROM contents WHERE id = ?1", params![id]);
    Json(json!({ "deleted": true })).into_response()
}

async fn get_options(State(st): State<AppState>) -> Json<Value> {
    let db = st.db.lock().unwrap();
    let mut map = serde_json::Map::new();
    if let Ok(mut stmt) = db.prepare("SELECT key, value_json FROM site_options WHERE site_id = ?1") {
        let sid = default_site_id(&db);
        if let Ok(rows) = stmt.query_map(params![sid], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
            for (k, vj) in rows.flatten() {
                if let Ok(val) = serde_json::from_str::<Value>(&vj) {
                    map.insert(k, val);
                }
            }
        }
    }
    Json(json!({ "options": map }))
}

async fn get_menu(State(st): State<AppState>, AxumPath(loc): AxumPath<String>) -> Json<Value> {
    let db = st.db.lock().unwrap();
    let raw: String = db
        .query_row(
            "SELECT items_json FROM menus WHERE site_id = ?1 AND location = ?2 LIMIT 1",
            params![default_site_id(&db), &loc],
            |r| r.get(0),
        )
        .unwrap_or_else(|_| "[]".to_string());
    let items: Value = serde_json::from_str(&raw).unwrap_or_else(|_| json!([]));
    Json(json!({ "location": loc, "items": items }))
}

async fn list_products(State(st): State<AppState>) -> Json<Value> {
    let db = st.db.lock().unwrap();
    let mut items = Vec::new();
    if let Ok(mut stmt) = db.prepare(
        "SELECT id, slug, name, product_type, price_cents, stock_qty FROM products WHERE site_id = ?1 ORDER BY created_at DESC",
    ) {
        let sid = default_site_id(&db);
        if let Ok(rows) = stmt.query_map(params![sid], |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "slug": r.get::<_, String>(1)?,
                "name": r.get::<_, String>(2)?,
                "productType": r.get::<_, String>(3)?,
                "priceCents": r.get::<_, i64>(4)?,
                "stockQty": r.get::<_, i64>(5)?
            }))
        }) {
            for r in rows.flatten() {
                items.push(r);
            }
        }
    }
    Json(json!({ "items": items }))
}

async fn sitemap_xml() -> Response {
    (
        [(axum::http::header::CONTENT_TYPE, "application/xml; charset=utf-8")],
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?><urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\"><url><loc>/</loc></url></urlset>",
    )
        .into_response()
}

async fn robots_txt() -> Response {
    (
        [(axum::http::header::CONTENT_TYPE, "text/plain; charset=utf-8")],
        "User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n",
    )
        .into_response()
}

fn render_shell(title: &str, site_name: &str, body_html: &str) -> Html<String> {
    Html(format!(
        r#"<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{title} — {site_name}</title>
  <style>
    body {{ margin:0; font-family:system-ui,-apple-system,sans-serif; line-height:1.65; color:#0f172a; background:#fff; }}
    a {{ color:#2271b1; }}
    .container {{ max-width:960px; margin:0 auto; padding:0 1.25rem; }}
    header.site-header {{ border-bottom:1px solid #e2e8f0; }}
    .header-inner {{ display:flex; align-items:center; justify-content:space-between; padding:1rem 0; gap:1rem; flex-wrap:wrap; }}
    .brand {{ font-size:1.2rem; font-weight:700; color:#0f172a; text-decoration:none; }}
    nav.primary-nav {{ display:flex; gap:1rem; align-items:center; }}
    main.site-main {{ padding:2.5rem 0; min-height:70vh; }}
    .wpc-card {{ background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:1.5rem; margin-bottom:1rem; }}
    footer.site-footer {{ border-top:1px solid #e2e8f0; padding:1.5rem 0; color:#64748b; font-size:0.85rem; }}
  </style>
</head>
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a href="/" class="brand">{site_name}</a>
      <nav class="primary-nav">
        <a href="/shop">Shop</a>
        <a href="/cart" x-data>Cart (<span x-text="$store.cart.count">0</span>)</a>
        <a href="/admin/">Admin</a>
        <div x-data="wpcSearch"><form action="/" method="get"><input type="search" name="q" x-model="query" x-on:input="onInput()" placeholder="Search..." style="padding:0.35rem 0.65rem;border-radius:6px;border:1px solid #cbd5e1;" /></form></div>
      </nav>
    </div>
  </header>
  <main class="container site-main">{body_html}</main>
  <footer class="site-footer"><div class="container">{site_name} · Engine: Rust Axum + SQLite · Alpine.js</div></footer>
  <script src="/web-assets/wpc-alpine.js" defer></script>
  <script src="/web-assets/alpine.min.js" defer></script>
</body>
</html>"#
    ))
}

async fn render_home(State(st): State<AppState>) -> Html<String> {
    let db = st.db.lock().unwrap();
    let sid = default_site_id(&db);
    let site_name: String = db
        .query_row("SELECT name FROM sites WHERE id = ?1", params![&sid], |r| r.get(0))
        .unwrap_or_else(|_| "WordPress Clone".to_string());

    let mut body = format!("<h1>{site_name}</h1>");
    if let Ok(mut stmt) = db.prepare(
        "SELECT title, slug, excerpt FROM contents WHERE site_id = ?1 AND type = 'post' AND status = 'published' ORDER BY published_at DESC LIMIT 20",
    ) {
        if let Ok(rows) = stmt.query_map(params![&sid], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?))
        }) {
            for (title, slug, excerpt) in rows.flatten() {
                body.push_str(&format!(
                    "<article class=\"wpc-card\"><h2 style=\"margin:0 0 0.5rem;\"><a href=\"/{slug}\">{title}</a></h2><p style=\"margin:0;\">{excerpt}</p></article>"
                ));
            }
        }
    }
    render_shell("Home", &site_name, &body)
}

async fn render_slug(State(st): State<AppState>, AxumPath(slug): AxumPath<String>) -> Response {
    let db = st.db.lock().unwrap();
    let sid = default_site_id(&db);
    let site_name: String = db
        .query_row("SELECT name FROM sites WHERE id = ?1", params![&sid], |r| r.get(0))
        .unwrap_or_else(|_| "WordPress Clone".to_string());

    let clean = slug.trim_matches('/');
    let row: Result<(String, String), _> = db.query_row(
        "SELECT title, body_html FROM contents WHERE site_id = ?1 AND slug = ?2 AND status = 'published' LIMIT 1",
        params![&sid, clean],
        |r| Ok((r.get(0)?, r.get(1)?)),
    );
    match row {
        Ok((title, html_body)) => {
            render_shell(&title, &site_name, &format!("<article><h1>{title}</h1>{html_body}</article>"))
                .into_response()
        }
        Err(_) => (StatusCode::NOT_FOUND, render_shell("Not Found", &site_name, "<h1>404 — Not Found</h1>")).into_response(),
    }
}
