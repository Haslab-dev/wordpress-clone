use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
pub struct Site {
    pub id: String,
    pub domain: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct User {
    pub id: String,
    pub email: String,
    pub username: String,
    #[serde(skip_serializing)]
    pub password_hash: String,
    pub display_name: String,
    pub role: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Content {
    pub id: String,
    pub site_id: String,
    #[serde(rename = "type")]
    pub content_type: String,
    pub status: String,
    pub slug: String,
    pub title: String,
    pub excerpt: String,
    pub editor_mode: String,
    pub body_html: String,
    pub builder_json: Option<String>,
    pub author_id: String,
    pub published_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Product {
    pub id: String,
    pub slug: String,
    pub name: String,
    pub product_type: String,
    pub price_cents: i64,
    pub stock_qty: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MenuItem {
    pub id: String,
    pub label: String,
    pub url: String,
}

#[derive(Debug)]
pub enum DomainError {
    NotFound,
    Unauthorized,
    Conflict(String),
    BadRequest(String),
    Internal(String),
}
