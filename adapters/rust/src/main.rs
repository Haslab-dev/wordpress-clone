mod app;
mod domain;
mod http;
mod infra;
mod ssr;

use std::{env, path::PathBuf, sync::Arc};

use app::{AuthService, ContentService};
use http::{handlers::AppState, router::build_router};
use infra::sqlite::SqliteStore;

#[tokio::main]
async fn main() {
    let port = env::var("PORT").unwrap_or_else(|_| "8787".to_string());
    let db_path = PathBuf::from(
        env::var("WPCLONE_DB_PATH").unwrap_or_else(|_| "./data/wpclone.db".to_string()),
    );
    let migrations_dir = PathBuf::from(
        env::var("WPCLONE_MIGRATIONS_DIR")
            .unwrap_or_else(|_| "../../src/db/migrations".to_string()),
    );
    let public_dir = PathBuf::from(
        env::var("WPCLONE_PUBLIC_DIR").unwrap_or_else(|_| "../../public".to_string()),
    );

    let store = Arc::new(
        SqliteStore::open_and_migrate(&db_path, &migrations_dir)
            .expect("Failed to initialize SQLite store and run migrations"),
    );

    let state = AppState {
        auth: AuthService::new(store.clone()),
        content: ContentService::new(store.clone()),
        store,
    };

    let app = build_router(state, &public_dir);
    let addr = format!("0.0.0.0:{port}");
    println!("WordPress Clone (KilatRS v0.1.0 Clean Architecture) listening on http://{addr}");

    app.listen(&addr)
        .await
        .expect("KilatRS server exited with error");
}
