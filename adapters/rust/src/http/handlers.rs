use std::sync::Arc;

use http::StatusCode;
use kilatrs::{Ctx, IntoResponse, KilatResponse};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::app::{AuthService, ContentService};
use crate::domain::{DomainError, User};
use crate::infra::sqlite::SqliteStore;
use crate::ssr::{render_builder_html, render_page, render_post_cards};

#[derive(Clone)]
pub struct AppState {
    pub store: Arc<SqliteStore>,
    pub auth: AuthService,
    pub content: ContentService,
}

impl IntoResponse for DomainError {
    fn into_response(self) -> KilatResponse {
        let (status, msg) = match self {
            DomainError::NotFound => (StatusCode::NOT_FOUND, "Not found".to_string()),
            DomainError::Unauthorized => (StatusCode::UNAUTHORIZED, "Unauthorized".to_string()),
            DomainError::Conflict(m) => (StatusCode::CONFLICT, m),
            DomainError::BadRequest(m) => (StatusCode::BAD_REQUEST, m),
            DomainError::Internal(m) => (StatusCode::INTERNAL_SERVER_ERROR, m),
        };
        (status, kilatrs::Json(json!({ "error": msg }))).into_response()
    }
}

fn app_state(c: &Ctx) -> &AppState {
    c.state::<AppState>()
        .expect("AppState must be registered with Router::with_state")
}

fn extract_bearer_token(c: &Ctx) -> Option<String> {
    if let Some(auth) = c.header("authorization") {
        if let Some(tok) = auth.strip_prefix("Bearer ") {
            return Some(tok.trim().to_string());
        }
    }
    if let Some(val) = c.cookie("wpc_session") {
        return Some(val.to_string());
    }
    None
}

fn require_user(c: &Ctx) -> Result<User, DomainError> {
    let state = app_state(c);
    let token = extract_bearer_token(c).ok_or(DomainError::Unauthorized)?;
    state
        .auth
        .authenticate_token(&token)
        .ok_or(DomainError::Unauthorized)
}

// ── Health & Setup ──────────────────────────────────────────────────────────

pub async fn health(c: Ctx) -> KilatResponse {
    let state = app_state(&c);
    let tables = state.store.table_count();
    c.json(
        StatusCode::OK,
        &json!({
            "status": "ok",
            "adapter": "kilatrs-clean",
            "tables": tables,
            "db": "sqlite"
        }),
    )
}

pub async fn setup_status(c: Ctx) -> KilatResponse {
    let state = app_state(&c);
    c.json(
        StatusCode::OK,
        &json!({
            "needsSetup": state.auth.needs_setup(),
            "adapter": "kilatrs-clean"
        }),
    )
}

#[derive(Deserialize)]
pub struct SetupRequest {
    #[serde(rename = "siteName")]
    site_name: Option<String>,
    username: String,
    email: String,
    password: String,
}

pub async fn setup(mut c: Ctx) -> KilatResponse {
    let body: SetupRequest = match c.json_body().await {
        Ok(b) => b,
        Err(e) => return e.into_response(),
    };
    let state = app_state(&c);
    match state.auth.setup(
        body.site_name.as_deref().unwrap_or("My WordPress Clone"),
        &body.username,
        &body.email,
        &body.password,
    ) {
        Ok((token, site, admin)) => c.json(
            StatusCode::CREATED,
            &json!({
                "token": token,
                "site": site,
                "user": admin
            }),
        ),
        Err(e) => e.into_response(),
    }
}

#[derive(Deserialize)]
pub struct LoginRequest {
    #[serde(alias = "username", alias = "email")]
    identifier: String,
    password: String,
}

pub async fn login(mut c: Ctx) -> KilatResponse {
    let body: LoginRequest = match c.json_body().await {
        Ok(b) => b,
        Err(e) => return e.into_response(),
    };
    let state = app_state(&c);
    match state.auth.login(&body.identifier, &body.password) {
        Ok((token, user)) => c.json(
            StatusCode::OK,
            &json!({
                "token": token,
                "user": user
            }),
        ),
        Err(e) => e.into_response(),
    }
}

pub async fn me(c: Ctx) -> KilatResponse {
    match require_user(&c) {
        Ok(user) => c.json(StatusCode::OK, &json!({ "user": user })),
        Err(e) => e.into_response(),
    }
}

// ── Contents ────────────────────────────────────────────────────────────────

pub async fn list_contents(c: Ctx) -> KilatResponse {
    let state = app_state(&c);
    let site_id = state.store.default_site_id();
    let ctype = c.query("type").unwrap_or("post");
    let q = c.query("q");
    let items = state.content.list(&site_id, ctype, q);
    c.json(StatusCode::OK, &json!({ "items": items, "total": items.len() }))
}

pub async fn get_content(c: Ctx) -> KilatResponse {
    let state = app_state(&c);
    let id = c.param("id").unwrap_or("");
    match state.content.get_by_id(id) {
        Ok(item) => c.json(StatusCode::OK, &json!({ "item": item })),
        Err(e) => e.into_response(),
    }
}

#[derive(Deserialize)]
pub struct CreateContentRequest {
    #[serde(rename = "type")]
    content_type: Option<String>,
    title: String,
    slug: Option<String>,
    excerpt: Option<String>,
    #[serde(rename = "bodyJson", alias = "builderJson")]
    body_json: Option<Value>,
    #[serde(rename = "bodyHtml")]
    body_html: Option<String>,
    status: Option<String>,
    #[serde(rename = "editorMode")]
    editor_mode: Option<String>,
}

pub async fn create_content(mut c: Ctx) -> KilatResponse {
    let user = match require_user(&c) {
        Ok(u) => u,
        Err(e) => return e.into_response(),
    };
    let body: CreateContentRequest = match c.json_body().await {
        Ok(b) => b,
        Err(e) => return e.into_response(),
    };
    let state = app_state(&c);
    let site_id = state.store.default_site_id();
    let builder_json_str = body.body_json.map(|v| match v {
        Value::String(s) => s,
        other => other.to_string(),
    });
    match state.content.create(
        &site_id,
        &user.id,
        body.content_type.as_deref().unwrap_or("post"),
        &body.title,
        body.slug.as_deref(),
        body.excerpt.as_deref(),
        builder_json_str,
        body.body_html.as_deref(),
        body.status.as_deref(),
        body.editor_mode.as_deref(),
    ) {
        Ok(created) => c.json(StatusCode::CREATED, &json!({ "item": created })),
        Err(e) => e.into_response(),
    }
}

pub async fn delete_content(c: Ctx) -> KilatResponse {
    if let Err(e) = require_user(&c) {
        return e.into_response();
    }
    let state = app_state(&c);
    let id = c.param("id").unwrap_or("");
    match state.content.delete(id) {
        Ok(()) => c.json(StatusCode::OK, &json!({ "deleted": true })),
        Err(e) => e.into_response(),
    }
}

// ── Options & Commerce ──────────────────────────────────────────────────────

pub async fn get_options(c: Ctx) -> KilatResponse {
    let state = app_state(&c);
    let site_id = state.store.default_site_id();
    let options = state.store.get_options(&site_id);
    c.json(StatusCode::OK, &json!({ "options": options }))
}

pub async fn list_products(c: Ctx) -> KilatResponse {
    let state = app_state(&c);
    let site_id = state.store.default_site_id();
    let products = state.store.list_products(&site_id);
    c.json(StatusCode::OK, &json!({ "items": products }))
}

// ── Public SSR ──────────────────────────────────────────────────────────────

pub async fn ssr_home(c: Ctx) -> KilatResponse {
    let state = app_state(&c);
    let site_id = state.store.default_site_id();
    let site = state.store.get_site(&site_id);
    let menus = state.store.get_menu(&site_id, "primary");
    let posts = state.content.list(&site_id, "post", None);

    let main_html = format!(
        "<section class=\"mb-10\"><h1 class=\"text-3xl font-extrabold tracking-tight text-slate-900 mb-2\">{}</h1><p class=\"text-slate-600\">Fast SSR powered by KilatRS Clean Architecture</p></section>{}",
        site.name,
        render_post_cards(&posts)
    );

    c.html(
        StatusCode::OK,
        render_page(&site, "Home", "WordPress Clone", &menus, &main_html),
    )
}

pub async fn ssr_shop(c: Ctx) -> KilatResponse {
    let state = app_state(&c);
    let site_id = state.store.default_site_id();
    let site = state.store.get_site(&site_id);
    let menus = state.store.get_menu(&site_id, "primary");
    let products = state.store.list_products(&site_id);

    let body = if products.is_empty() {
        "<p class=\"text-slate-500\">No products available yet.</p>".to_string()
    } else {
        let cards: String = products
            .iter()
            .map(|p| {
                let dollars = p.price_cents as f64 / 100.0;
                format!(
                    "<div class=\"rounded-xl border border-slate-200 bg-white p-5\"><h3 class=\"font-bold text-slate-900\">{}</h3><p class=\"text-indigo-600 font-semibold mt-1\">${:.2}</p></div>",
                    p.name, dollars
                )
            })
            .collect::<Vec<_>>()
            .join("\n");
        format!("<div class=\"grid gap-6 sm:grid-cols-3\">{cards}</div>")
    };

    c.html(
        StatusCode::OK,
        render_page(
            &site,
            "Shop",
            "Browse products",
            &menus,
            &format!("<h1 class=\"text-3xl font-bold mb-6\">Shop</h1>{body}"),
        ),
    )
}

pub async fn ssr_search(c: Ctx) -> KilatResponse {
    let state = app_state(&c);
    let site_id = state.store.default_site_id();
    let site = state.store.get_site(&site_id);
    let menus = state.store.get_menu(&site_id, "primary");
    let term = c.query("q").unwrap_or("");
    let posts = state
        .content
        .list(&site_id, "post", if term.is_empty() { None } else { Some(term) });

    let body = format!(
        "<h1 class=\"text-3xl font-bold mb-4\">Search</h1>\
         <form method=\"GET\" action=\"/search\" class=\"mb-8 flex gap-2\">\
           <input type=\"text\" name=\"q\" value=\"{}\" placeholder=\"Search posts...\" class=\"flex-1 rounded-lg border border-slate-300 px-4 py-2\" />\
           <button type=\"submit\" class=\"px-5 py-2 rounded-lg bg-slate-900 text-white font-medium\">Search</button>\
         </form>{}",
        term.replace('"', "&quot;"),
        render_post_cards(&posts)
    );
    c.html(
        StatusCode::OK,
        render_page(&site, "Search", "Search site content", &menus, &body),
    )
}

pub async fn ssr_slug(c: Ctx) -> KilatResponse {
    let state = app_state(&c);
    let clean_slug = c.param("slug").unwrap_or("").trim_matches('/');
    let site_id = state.store.default_site_id();
    let site = state.store.get_site(&site_id);
    let menus = state.store.get_menu(&site_id, "primary");

    let item = match state.content.get_published_by_slug(&site_id, clean_slug) {
        Ok(i) => i,
        Err(e) => return e.into_response(),
    };
    let content_html = if item.editor_mode == "builder" {
        if let Some(ref bjson) = item.builder_json {
            let rendered = render_builder_html(bjson);
            if rendered.is_empty() {
                item.body_html.clone()
            } else {
                rendered
            }
        } else {
            item.body_html.clone()
        }
    } else {
        item.body_html.clone()
    };

    let article = format!(
        "<article class=\"prose prose-slate max-w-none bg-white rounded-2xl border border-slate-200 p-8\">\
           <h1 class=\"text-3xl font-extrabold mb-4\">{}</h1>\
           <div>{}</div>\
         </article>",
        item.title, content_html
    );

    c.html(
        StatusCode::OK,
        render_page(&site, &item.title, &item.excerpt, &menus, &article),
    )
}
