package main

import (
	"log"
	"os"

	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/app"
	router "github.com/Haslab-dev/wordpress-clone/adapters/go/internal/http"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/http/handlers"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/infra/sqlite"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/infra/storage"
)

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func main() {
	port := envOr("PORT", "8787")
	conn, err := sqlite.OpenAndMigrate(
		envOr("WPCLONE_DB_PATH", "./data/wpclone.db"),
		envOr("WPCLONE_MIGRATIONS_DIR", "../../src/db/migrations"),
	)
	if err != nil {
		log.Fatalf("db init failed: %v", err)
	}
	defer conn.Close()

	store, err := storage.NewLocalStorage(envOr("WPCLONE_MEDIA_DIR", "./data/media"))
	if err != nil {
		log.Fatalf("storage init failed: %v", err)
	}

	userRepo := sqlite.NewUserRepo(conn)
	contentRepo := sqlite.NewContentRepo(conn)
	mediaRepo := sqlite.NewMediaRepo(conn)
	siteRepo := sqlite.NewSiteRepo(conn)
	commerceRepo := sqlite.NewCommerceRepo(conn)

	authSvc := app.NewAuthService(userRepo)
	contentSvc := app.NewContentService(contentRepo)

	apiHandlers := &handlers.APIHandlers{
		Auth:     authSvc,
		Contents: contentSvc,
		Sites:    siteRepo,
		Media:    mediaRepo,
		Commerce: commerceRepo,
		Storage:  store,
	}
	webHandlers := &handlers.WebHandlers{
		Contents: contentSvc,
		Sites:    siteRepo,
		Commerce: commerceRepo,
	}

	r := router.NewRouter(authSvc, apiHandlers, webHandlers, envOr("WPCLONE_PUBLIC_DIR", "../../public"))
	log.Fatal(r.Listen(":" + port))
}
