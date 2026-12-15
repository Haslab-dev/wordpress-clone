use std::{fs, path::Path, sync::Mutex};

use rusqlite::{params, Connection};
use serde_json::Value;
use uuid::Uuid;

use crate::domain::{Content, DomainError, MenuItem, Product, Site, User};
use super::crypto::now_ms;

pub struct SqliteStore {
    conn: Mutex<Connection>,
}

impl SqliteStore {
    pub fn open_and_migrate(db_path: &Path, migrations_dir: &Path) -> Result<Self, DomainError> {
        if let Some(parent) = db_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let conn = Connection::open(db_path).map_err(|e| DomainError::Internal(e.to_string()))?;
        conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")
            .map_err(|e| DomainError::Internal(e.to_string()))?;
        conn.execute(
            "CREATE TABLE IF NOT EXISTS _wpc_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)",
            [],
        )
        .map_err(|e| DomainError::Internal(e.to_string()))?;

        let mut files: Vec<String> = fs::read_dir(migrations_dir)
            .map_err(|e| DomainError::Internal(e.to_string()))?
            .filter_map(|e| e.ok())
            .filter_map(|e| {
                let name = e.file_name().to_string_lossy().to_string();
                name.ends_with(".sql").then_some(name)
            })
            .collect();
        files.sort();

        for name in files {
            let exists: i64 = conn
                .query_row("SELECT count(*) FROM _wpc_migrations WHERE name = ?1", params![&name], |r| r.get(0))
                .unwrap_or(0);
            if exists > 0 {
                continue;
            }
            let raw = fs::read_to_string(migrations_dir.join(&name))
                .map_err(|e| DomainError::Internal(e.to_string()))?;
            let cleaned = raw.replace("--> statement-breakpoint", "");
            conn.execute_batch(&cleaned)
                .map_err(|e| DomainError::Internal(format!("migration {name}: {e}")))?;
            conn.execute(
                "INSERT INTO _wpc_migrations (name, applied_at) VALUES (?1, ?2)",
                params![&name, now_ms()],
            )
            .map_err(|e| DomainError::Internal(e.to_string()))?;
        }

        Ok(Self { conn: Mutex::new(conn) })
    }

    pub fn table_count(&self) -> i64 {
        let db = self.conn.lock().unwrap();
        db.query_row("SELECT count(*) FROM sqlite_master WHERE type = 'table'", [], |r| r.get(0))
            .unwrap_or(0)
    }

    pub fn default_site_id(&self) -> String {
        let db = self.conn.lock().unwrap();
        db.query_row("SELECT id FROM sites LIMIT 1", [], |r| r.get(0))
            .unwrap_or_else(|_| "default-site".to_string())
    }

    pub fn get_site(&self, site_id: &str) -> Site {
        let db = self.conn.lock().unwrap();
        db.query_row(
            "SELECT id, domain, name FROM sites WHERE id = ?1 LIMIT 1",
            params![site_id],
            |r| Ok(Site { id: r.get(0)?, domain: r.get(1)?, name: r.get(2)? }),
        )
        .unwrap_or(Site {
            id: "default".to_string(),
            domain: "localhost".to_string(),
            name: "WordPress Clone".to_string(),
        })
    }

    pub fn count_users(&self) -> i64 {
        let db = self.conn.lock().unwrap();
        db.query_row("SELECT count(*) FROM users", [], |r| r.get(0)).unwrap_or(0)
    }

    pub fn create_site_and_admin(&self, site: &Site, admin: &User, now: i64) -> Result<(), DomainError> {
        let db = self.conn.lock().unwrap();
        db.execute(
            "INSERT INTO sites (id, domain, name, settings_json, created_at) VALUES (?1, ?2, ?3, '{}', ?4)",
            params![&site.id, &site.domain, &site.name, now],
        )
        .map_err(|e| DomainError::Internal(e.to_string()))?;
        db.execute(
            "INSERT INTO users (id, email, username, password_hash, display_name, role, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'active', ?7)",
            params![&admin.id, &admin.email, &admin.username, &admin.password_hash, &admin.display_name, &admin.role, now],
        )
        .map_err(|e| DomainError::Internal(e.to_string()))?;
        db.execute(
            "INSERT INTO contents (id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, author_id, published_at, meta_json, created_at, updated_at) VALUES (?1, ?2, 'post', 'published', 'hello-world', 'Hello World!', 'Welcome to WPClone Rust Axum Clean Architecture.', 'block', '<p>Running on Rust Axum + Clean Architecture + SQLite!</p>', ?3, ?4, '{}', ?4, ?4)",
            params![Uuid::new_v4().to_string(), &site.id, &admin.id, now],
        )
        .map_err(|e| DomainError::Internal(e.to_string()))?;
        Ok(())
    }

    pub fn find_user_by_identifier(&self, ident: &str) -> Result<User, DomainError> {
        let db = self.conn.lock().unwrap();
        db.query_row(
            "SELECT id, email, username, password_hash, display_name, role, status FROM users WHERE email = ?1 OR username = ?2 LIMIT 1",
            params![ident.to_lowercase(), ident],
            |r| {
                Ok(User {
                    id: r.get(0)?,
                    email: r.get(1)?,
                    username: r.get(2)?,
                    password_hash: r.get(3)?,
                    display_name: r.get(4)?,
                    role: r.get(5)?,
                    status: r.get(6)?,
                })
            },
        )
        .map_err(|_| DomainError::Unauthorized)
    }

    pub fn create_session(&self, id: &str, user_id: &str, token_hash: &str, expires_at: i64) -> Result<(), DomainError> {
        let db = self.conn.lock().unwrap();
        db.execute(
            "INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?1, ?2, ?3, ?4)",
            params![id, user_id, token_hash, expires_at],
        )
        .map_err(|e| DomainError::Internal(e.to_string()))?;
        Ok(())
    }

    pub fn find_user_by_session(&self, token_hash: &str, now: i64) -> Option<User> {
        let db = self.conn.lock().unwrap();
        db.query_row(
            "SELECT u.id, u.email, u.username, u.password_hash, u.display_name, u.role, u.status, s.expires_at FROM sessions s INNER JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND u.status = 'active' LIMIT 1",
            params![token_hash],
            |r| {
                Ok((
                    User {
                        id: r.get(0)?,
                        email: r.get(1)?,
                        username: r.get(2)?,
                        password_hash: r.get(3)?,
                        display_name: r.get(4)?,
                        role: r.get(5)?,
                        status: r.get(6)?,
                    },
                    r.get::<_, i64>(7)?,
                ))
            },
        )
        .ok()
        .and_then(|(u, exp)| if exp > now { Some(u) } else { None })
    }

    pub fn list_contents(&self, site_id: &str, content_type: &str, query: Option<&str>) -> Vec<Content> {
        let db = self.conn.lock().unwrap();
        let mut items = Vec::new();
        if let Some(q) = query.filter(|s| !s.trim().is_empty()) {
            if let Ok(mut stmt) = db.prepare(
                "SELECT c.id, c.site_id, c.type, c.status, c.slug, c.title, c.excerpt, c.editor_mode, c.body_html, c.builder_json, COALESCE(c.author_id,''), COALESCE(c.published_at,0), c.updated_at FROM contents_fts f INNER JOIN contents c ON c.id = f.content_id WHERE f.site_id = ?1 AND contents_fts MATCH ?2 LIMIT 50",
            ) {
                let mq = format!("{}*", q.trim());
                if let Ok(rows) = stmt.query_map(params![site_id, mq], Self::map_content) {
                    items.extend(rows.flatten());
                }
            }
        } else if let Ok(mut stmt) = db.prepare(
            "SELECT id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, builder_json, COALESCE(author_id,''), COALESCE(published_at,0), updated_at FROM contents WHERE site_id = ?1 AND type = ?2 ORDER BY created_at DESC LIMIT 50",
        ) {
            if let Ok(rows) = stmt.query_map(params![site_id, content_type], Self::map_content) {
                items.extend(rows.flatten());
            }
        }
        items
    }

    pub fn find_content_by_slug(&self, site_id: &str, slug: &str, published_only: bool) -> Result<Content, DomainError> {
        let db = self.conn.lock().unwrap();
        let sql = if published_only {
            "SELECT id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, builder_json, COALESCE(author_id,''), COALESCE(published_at,0), updated_at FROM contents WHERE site_id = ?1 AND slug = ?2 AND status IN ('published', 'publish') LIMIT 1"
        } else {
            "SELECT id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, builder_json, COALESCE(author_id,''), COALESCE(published_at,0), updated_at FROM contents WHERE site_id = ?1 AND slug = ?2 LIMIT 1"
        };
        db.query_row(sql, params![site_id, slug], Self::map_content)
            .map_err(|_| DomainError::NotFound)
    }

    pub fn find_content_by_id(&self, id: &str) -> Result<Content, DomainError> {
        let db = self.conn.lock().unwrap();
        db.query_row(
            "SELECT id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, builder_json, COALESCE(author_id,''), COALESCE(published_at,0), updated_at FROM contents WHERE id = ?1 LIMIT 1",
            params![id],
            Self::map_content,
        )
        .map_err(|_| DomainError::NotFound)
    }

    pub fn create_content(&self, c: &Content) -> Result<(), DomainError> {
        let db = self.conn.lock().unwrap();
        db.execute(
            "INSERT INTO contents (id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, builder_json, author_id, published_at, meta_json, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, '{}', ?13, ?13)",
            params![&c.id, &c.site_id, &c.content_type, &c.status, &c.slug, &c.title, &c.excerpt, &c.editor_mode, &c.body_html, &c.builder_json, &c.author_id, c.published_at, c.updated_at],
        )
        .map_err(|e| DomainError::Internal(e.to_string()))?;
        Ok(())
    }

    pub fn delete_content(&self, id: &str) -> Result<(), DomainError> {
        let db = self.conn.lock().unwrap();
        db.execute("DELETE FROM contents WHERE id = ?1", params![id])
            .map_err(|e| DomainError::Internal(e.to_string()))?;
        Ok(())
    }

    pub fn get_options(&self, site_id: &str) -> serde_json::Map<String, Value> {
        let db = self.conn.lock().unwrap();
        let mut map = serde_json::Map::new();
        if let Ok(mut stmt) = db.prepare("SELECT key, value_json FROM site_options WHERE site_id = ?1") {
            if let Ok(rows) = stmt.query_map(params![site_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
                for (k, vj) in rows.flatten() {
                    if let Ok(val) = serde_json::from_str::<Value>(&vj) {
                        map.insert(k, val);
                    }
                }
            }
        }
        map
    }

    pub fn get_menu(&self, site_id: &str, location: &str) -> Vec<MenuItem> {
        let db = self.conn.lock().unwrap();
        let raw: String = db
            .query_row(
                "SELECT items_json FROM menus WHERE site_id = ?1 AND location = ?2 LIMIT 1",
                params![site_id, location],
                |r| r.get(0),
            )
            .unwrap_or_else(|_| "[]".to_string());
        serde_json::from_str(&raw).unwrap_or_default()
    }

    pub fn list_products(&self, site_id: &str) -> Vec<Product> {
        let db = self.conn.lock().unwrap();
        let mut items = Vec::new();
        if let Ok(mut stmt) = db.prepare(
            "SELECT id, slug, name, product_type, price_cents, stock_qty FROM products WHERE site_id = ?1 ORDER BY created_at DESC",
        ) {
            if let Ok(rows) = stmt.query_map(params![site_id], |r| {
                Ok(Product {
                    id: r.get(0)?,
                    slug: r.get(1)?,
                    name: r.get(2)?,
                    product_type: r.get(3)?,
                    price_cents: r.get(4)?,
                    stock_qty: r.get(5)?,
                })
            }) {
                items.extend(rows.flatten());
            }
        }
        items
    }

    fn map_content(r: &rusqlite::Row<'_>) -> rusqlite::Result<Content> {
        Ok(Content {
            id: r.get(0)?,
            site_id: r.get(1)?,
            content_type: r.get(2)?,
            status: r.get(3)?,
            slug: r.get(4)?,
            title: r.get(5)?,
            excerpt: r.get(6)?,
            editor_mode: r.get(7)?,
            body_html: r.get(8)?,
            builder_json: r.get(9)?,
            author_id: r.get(10)?,
            published_at: r.get(11)?,
            updated_at: r.get(12)?,
        })
    }
}
