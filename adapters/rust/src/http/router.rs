use std::path::Path;

use kilatrs::{
    cors,
    routing::{get, post},
    Router,
};

use super::handlers::{self, AppState};

pub fn build_router(state: AppState, public_dir: &Path) -> Router {
    let api_routes = Router::new()
        .route("/health", get(handlers::health))
        .route("/auth/setup-status", get(handlers::setup_status))
        .route("/auth/setup", post(handlers::setup))
        .route("/auth/login", post(handlers::login))
        .route("/auth/me", get(handlers::me))
        .route("/contents", get(handlers::list_contents).post(handlers::create_content))
        .route("/contents/{id}", get(handlers::get_content).delete(handlers::delete_content))
        .route("/options", get(handlers::get_options))
        .route("/products", get(handlers::list_products));

    let admin_dir = public_dir.join("admin");
    let web_assets_dir = public_dir.join("web-assets");

    Router::new()
        .nest("/api", api_routes)
        .static_dir("/web-assets", &web_assets_dir)
        .spa_dir("/admin", &admin_dir)
        .route("/", get(handlers::ssr_home))
        .route("/shop", get(handlers::ssr_shop))
        .route("/search", get(handlers::ssr_search))
        .route("/{*slug}", get(handlers::ssr_slug))
        .layer(cors())
        .with_state(state)
}
