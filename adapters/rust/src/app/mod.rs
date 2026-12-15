use std::sync::Arc;

use uuid::Uuid;

use crate::domain::{Content, DomainError, Site, User};
use crate::infra::crypto::{hash_password, now_ms, sha256_hex, slugify, verify_password};
use crate::infra::sqlite::SqliteStore;

#[derive(Clone)]
pub struct AuthService {
    store: Arc<SqliteStore>,
}

impl AuthService {
    pub fn new(store: Arc<SqliteStore>) -> Self {
        Self { store }
    }

    pub fn needs_setup(&self) -> bool {
        self.store.count_users() == 0
    }

    pub fn setup(
        &self,
        site_name: &str,
        username: &str,
        email: &str,
        password: &str,
    ) -> Result<(String, Site, User), DomainError> {
        if self.store.count_users() > 0 {
            return Err(DomainError::Conflict("Site already initialized".into()));
        }
        if username.trim().is_empty() || email.trim().is_empty() || password.len() < 6 {
            return Err(DomainError::BadRequest(
                "Invalid username, email, or password (min 6 chars)".into(),
            ));
        }

        let now = now_ms();
        let site = Site {
            id: format!("site_{}", Uuid::new_v4().simple()),
            domain: "localhost".to_string(),
            name: if site_name.trim().is_empty() {
                "My WordPress Clone".to_string()
            } else {
                site_name.trim().to_string()
            },
        };

        let admin = User {
            id: format!("usr_{}", Uuid::new_v4().simple()),
            email: email.trim().to_lowercase(),
            username: username.trim().to_string(),
            password_hash: hash_password(password),
            display_name: username.trim().to_string(),
            role: "administrator".to_string(),
            status: "active".to_string(),
        };

        self.store.create_site_and_admin(&site, &admin, now)?;
        let token = self.issue_session(&admin.id)?;
        Ok((token, site, admin))
    }

    pub fn login(&self, identifier: &str, password: &str) -> Result<(String, User), DomainError> {
        let user = self
            .store
            .find_user_by_identifier(&identifier.trim().to_lowercase())?;
        if !verify_password(password, &user.password_hash) {
            return Err(DomainError::Unauthorized);
        }
        let token = self.issue_session(&user.id)?;
        Ok((token, user))
    }

    pub fn authenticate_token(&self, token: &str) -> Option<User> {
        if token.trim().is_empty() {
            return None;
        }
        let hash = sha256_hex(token.trim());
        self.store.find_user_by_session(&hash, now_ms())
    }

    fn issue_session(&self, user_id: &str) -> Result<String, DomainError> {
        let token = format!("wpc_{}_{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
        let hash = sha256_hex(&token);
        let id = format!("sess_{}", Uuid::new_v4().simple());
        let expires_at = now_ms() + 7 * 24 * 60 * 60 * 1000;
        self.store.create_session(&id, user_id, &hash, expires_at)?;
        Ok(token)
    }
}

#[derive(Clone)]
pub struct ContentService {
    store: Arc<SqliteStore>,
}

impl ContentService {
    pub fn new(store: Arc<SqliteStore>) -> Self {
        Self { store }
    }

    pub fn list(&self, site_id: &str, content_type: &str, query: Option<&str>) -> Vec<Content> {
        self.store.list_contents(site_id, content_type, query)
    }

    pub fn get_by_id(&self, id: &str) -> Result<Content, DomainError> {
        self.store.find_content_by_id(id)
    }

    pub fn get_published_by_slug(&self, site_id: &str, slug: &str) -> Result<Content, DomainError> {
        self.store.find_content_by_slug(site_id, slug, true)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn create(
        &self,
        site_id: &str,
        author_id: &str,
        content_type: &str,
        title: &str,
        slug: Option<&str>,
        excerpt: Option<&str>,
        builder_json: Option<String>,
        body_html: Option<&str>,
        status: Option<&str>,
        editor_mode: Option<&str>,
    ) -> Result<Content, DomainError> {
        if title.trim().is_empty() {
            return Err(DomainError::BadRequest("Title is required".into()));
        }

        let resolved_slug = match slug {
            Some(s) if !s.trim().is_empty() => slugify(s),
            _ => slugify(title),
        };
        let now = now_ms();
        let resolved_status = match status {
            Some("publish") | None => "published".to_string(),
            Some(s) => s.to_string(),
        };

        let content = Content {
            id: format!("cnt_{}", Uuid::new_v4().simple()),
            site_id: site_id.to_string(),
            content_type: if content_type.trim().is_empty() {
                "post".to_string()
            } else {
                content_type.to_string()
            },
            status: resolved_status.clone(),
            slug: resolved_slug,
            title: title.trim().to_string(),
            excerpt: excerpt.unwrap_or("").to_string(),
            editor_mode: editor_mode.unwrap_or("classic").to_string(),
            body_html: body_html.unwrap_or("").to_string(),
            builder_json,
            author_id: author_id.to_string(),
            published_at: if resolved_status == "published" { now } else { 0 },
            updated_at: now,
        };

        self.store.create_content(&content)?;
        Ok(content)
    }

    pub fn delete(&self, id: &str) -> Result<(), DomainError> {
        self.store.delete_content(id)
    }
}
