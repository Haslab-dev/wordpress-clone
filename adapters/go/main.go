package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"html"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/auth"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/db"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/ssr"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/google/uuid"
)

type App struct {
	DB         *sql.DB
	MediaDir   string
	PublicDir  string
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func (a *App) defaultSiteID() string {
	var id string
	if err := a.DB.QueryRow(`SELECT id FROM sites LIMIT 1`).Scan(&id); err == nil {
		return id
	}
	return "default-site"
}

func (a *App) currentUser(c *fiber.Ctx) (string, string, string) {
	hdr := c.Get("Authorization")
	if !strings.HasPrefix(hdr, "Bearer ") {
		return "", "", ""
	}
	token := strings.TrimSpace(strings.TrimPrefix(hdr, "Bearer "))
	if token == "" {
		return "", "", ""
	}
	tokenHash := auth.Sha256Hex(token)
	var uid, uname, role string
	var expiresAt int64
	err := a.DB.QueryRow(`
		SELECT u.id, u.username, u.role, s.expires_at
		FROM sessions s INNER JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = ? AND u.status = 'active' LIMIT 1`, tokenHash).Scan(&uid, &uname, &role, &expiresAt)
	if err != nil || expiresAt <= time.Now().UnixMilli() {
		return "", "", ""
	}
	return uid, uname, role
}

func main() {
	port := envOr("PORT", "8787")
	dbPath := envOr("WPCLONE_DB_PATH", "./data/wpclone.db")
	migrationsDir := envOr("WPCLONE_MIGRATIONS_DIR", "../../src/db/migrations")
	publicDir := envOr("WPCLONE_PUBLIC_DIR", "../../public")
	mediaDir := envOr("WPCLONE_MEDIA_DIR", "./data/media")

	_ = os.MkdirAll(mediaDir, 0o755)
	conn, err := db.OpenAndMigrate(dbPath, migrationsDir)
	if err != nil {
		log.Fatalf("database init failed: %v", err)
	}
	defer conn.Close()

	a := &App{DB: conn, MediaDir: mediaDir, PublicDir: publicDir}

	app := fiber.New(fiber.Config{DisableStartupMessage: false})
	app.Use("/api/*", cors.New())

	// Static assets (/admin/ & /web-assets/)
	app.Static("/admin", filepath.Join(publicDir, "admin"))
	app.Static("/web-assets", filepath.Join(publicDir, "web-assets"))

	// Health & Site
	app.Get("/api/health", func(c *fiber.Ctx) error {
		var tables int
		err := a.DB.QueryRow(`SELECT count(*) FROM sqlite_master WHERE type = 'table'`).Scan(&tables)
		return c.JSON(fiber.Map{
			"status": "ok",
			"engine": "go-fiber",
			"checks": fiber.Map{
				"sqlite": fiber.Map{"ok": err == nil, "tables": tables},
				"storage": fiber.Map{"ok": true, "dir": a.MediaDir},
			},
		})
	})

	app.Get("/api/site", func(c *fiber.Ctx) error {
		var id, name, domain string
		if err := a.DB.QueryRow(`SELECT id, name, domain FROM sites LIMIT 1`).Scan(&id, &name, &domain); err == nil {
			return c.JSON(fiber.Map{"id": id, "name": name, "domain": domain})
		}
		return c.JSON(fiber.Map{"id": "default", "name": "WordPress Clone", "domain": "localhost"})
	})

	// Auth
	app.Get("/api/auth/status", func(c *fiber.Ctx) error {
		var count int
		_ = a.DB.QueryRow(`SELECT count(*) FROM users`).Scan(&count)
		return c.JSON(fiber.Map{"initialized": count > 0})
	})

	a.postAuthSetup(app)
	a.postAuthLogin(app)
	app.Get("/api/auth/me", func(c *fiber.Ctx) error {
		uid, uname, role := a.currentUser(c)
		if uid == "" {
			return c.Status(401).JSON(fiber.Map{"error": "Unauthorized"})
		}
		return c.JSON(fiber.Map{"id": uid, "username": uname, "displayName": uname, "role": role})
	})

	// Contents CRUD + FTS5
	app.Get("/api/contents", a.listContents)
	app.Get("/api/contents/by-slug/:slug", a.getContentBySlug)
	app.Get("/api/contents/:id", a.getContentByID)
	app.Post("/api/contents", a.createContent)
	app.Delete("/api/contents/:id", a.deleteContent)

	// Media
	app.Get("/api/media", a.listMedia)
	app.Post("/api/media/upload", a.uploadMedia)
	app.Get("/api/media/file/*", func(c *fiber.Ctx) error {
		key := c.Params("*")
		return c.SendFile(filepath.Join(a.MediaDir, filepath.Clean("/"+key)))
	})

	// Menus, Settings, SEO, Forms, Commerce
	app.Get("/api/menus/:location", a.getMenu)
	app.Put("/api/menus/:location", a.putMenu)
	app.Get("/api/settings/options", a.getOptions)
	app.Put("/api/settings/options", a.putOptions)
	app.Get("/api/commerce/products", a.listProducts)
	app.Post("/api/commerce/products", a.createProduct)
	app.Get("/sitemap.xml", a.sitemapXML)
	app.Get("/robots.txt", func(c *fiber.Ctx) error {
		c.Set("Content-Type", "text/plain; charset=utf-8")
		return c.SendString("User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n")
	})

	// Public SSR Routes
	app.Get("/", a.renderHome)
	app.Get("/shop", a.renderShop)
	app.Get("/*", a.renderSlug)

	log.Printf("WPClone Go Fiber adapter listening on :%s", port)
	log.Fatal(app.Listen(":" + port))
}

func (a *App) postAuthSetup(app *fiber.App) {
	app.Post("/api/auth/setup", func(c *fiber.Ctx) error {
		var body struct {
			SiteName string `json:"siteName"`
			Email    string `json:"email"`
			Username string `json:"username"`
			Password string `json:"password"`
		}
		if err := c.BodyParser(&body); err != nil || body.Email == "" || body.Username == "" || body.Password == "" {
			return c.Status(400).JSON(fiber.Map{"error": "email, username, and password are required"})
		}
		var count int
		_ = a.DB.QueryRow(`SELECT count(*) FROM users`).Scan(&count)
		if count > 0 {
			return c.Status(409).JSON(fiber.Map{"error": "Already initialized"})
		}
		now := time.Now().UnixMilli()
		siteID := uuid.NewString()
		userID := uuid.NewString()
		hash, err := auth.HashPassword(body.Password)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		siteName := body.SiteName
		if siteName == "" {
			siteName = "WordPress Clone"
		}
		_, _ = a.DB.Exec(`INSERT INTO sites (id, domain, name, settings_json, created_at) VALUES (?, 'localhost', ?, '{}', ?)`, siteID, siteName, now)
		_, _ = a.DB.Exec(`INSERT INTO users (id, email, username, password_hash, display_name, role, status, created_at) VALUES (?, ?, ?, ?, ?, 'administrator', 'active', ?)`,
			userID, strings.ToLower(body.Email), body.Username, hash, body.Username, now)
		_, _ = a.DB.Exec(`INSERT INTO contents (id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, author_id, published_at, meta_json, created_at, updated_at) VALUES (?, ?, 'post', 'published', 'hello-world', 'Hello World!', 'Welcome to WPClone Go Fiber adapter.', 'block', '<p>Running on Go Fiber + SQLite!</p>', ?, ?, '{}', ?, ?)`,
			uuid.NewString(), siteID, userID, now, now, now)

		token := auth.GenerateToken(32)
		_, _ = a.DB.Exec(`INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
			uuid.NewString(), userID, auth.Sha256Hex(token), now+7*24*3600*1000)

		return c.Status(201).JSON(fiber.Map{
			"token": token,
			"user":  fiber.Map{"id": userID, "email": body.Email, "username": body.Username, "displayName": body.Username, "role": "administrator"},
		})
	})
}

func (a *App) postAuthLogin(app *fiber.App) {
	app.Post("/api/auth/login", func(c *fiber.Ctx) error {
		var body struct {
			Identifier string `json:"identifier"`
			Password   string `json:"password"`
		}
		if err := c.BodyParser(&body); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "Invalid JSON"})
		}
		var uid, email, uname, hash, role string
		err := a.DB.QueryRow(`SELECT id, email, username, password_hash, role FROM users WHERE email = ? OR username = ? LIMIT 1`,
			strings.ToLower(body.Identifier), body.Identifier).Scan(&uid, &email, &uname, &hash, &role)
		if err != nil || !auth.VerifyPassword(body.Password, hash) {
			return c.Status(401).JSON(fiber.Map{"error": "Invalid credentials"})
		}
		token := auth.GenerateToken(32)
		now := time.Now().UnixMilli()
		_, _ = a.DB.Exec(`INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
			uuid.NewString(), uid, auth.Sha256Hex(token), now+7*24*3600*1000)
		return c.JSON(fiber.Map{
			"token": token,
			"user":  fiber.Map{"id": uid, "email": email, "username": uname, "displayName": uname, "role": role},
		})
	})
}

func (a *App) listContents(c *fiber.Ctx) error {
	siteID := a.defaultSiteID()
	typ := c.Query("type", "post")
	q := strings.TrimSpace(c.Query("q"))
	var rows *sql.Rows
	var err error
	if q != "" {
		rows, err = a.DB.Query(`SELECT c.id, c.title, c.slug, c.status, c.editor_mode, c.updated_at FROM contents_fts f INNER JOIN contents c ON c.id = f.content_id WHERE f.site_id = ? AND contents_fts MATCH ? LIMIT 20`, siteID, q+"*")
	} else {
		rows, err = a.DB.Query(`SELECT id, title, slug, status, editor_mode, updated_at FROM contents WHERE site_id = ? AND type = ? ORDER BY created_at DESC LIMIT 50`, siteID, typ)
	}
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	defer rows.Close()
	items := []fiber.Map{}
	for rows.Next() {
		var id, title, slug, status, mode string
		var updatedAt int64
		if err := rows.Scan(&id, &title, &slug, &status, &mode, &updatedAt); err == nil {
			items = append(items, fiber.Map{"id": id, "title": title, "slug": slug, "status": status, "editorMode": mode, "updatedAt": updatedAt})
		}
	}
	return c.JSON(fiber.Map{"items": items})
}

func (a *App) getContentBySlug(c *fiber.Ctx) error {
	var id, title, slug, status, mode, bodyHTML string
	err := a.DB.QueryRow(`SELECT id, title, slug, status, editor_mode, body_html FROM contents WHERE site_id = ? AND slug = ? LIMIT 1`,
		a.defaultSiteID(), c.Params("slug")).Scan(&id, &title, &slug, &status, &mode, &bodyHTML)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Not found"})
	}
	return c.JSON(fiber.Map{"item": fiber.Map{"id": id, "title": title, "slug": slug, "status": status, "editorMode": mode, "bodyHtml": bodyHTML}})
}

func (a *App) getContentByID(c *fiber.Ctx) error {
	var id, title, slug, status, mode, bodyHTML, excerpt string
	var builderJSON sql.NullString
	err := a.DB.QueryRow(`SELECT id, title, slug, status, editor_mode, body_html, excerpt, builder_json FROM contents WHERE id = ? LIMIT 1`,
		c.Params("id")).Scan(&id, &title, &slug, &status, &mode, &bodyHTML, &excerpt, &builderJSON)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Not found"})
	}
	return c.JSON(fiber.Map{"item": fiber.Map{"id": id, "title": title, "slug": slug, "status": status, "editorMode": mode, "bodyHtml": bodyHTML, "excerpt": excerpt, "builderJson": builderJSON.String}})
}

func (a *App) createContent(c *fiber.Ctx) error {
	uid, _, _ := a.currentUser(c)
	if uid == "" {
		return c.Status(401).JSON(fiber.Map{"error": "Unauthorized"})
	}
	var body struct {
		Type        string  `json:"type"`
		Status      string  `json:"status"`
		Title       string  `json:"title"`
		Slug        string  `json:"slug"`
		Excerpt     string  `json:"excerpt"`
		EditorMode  string  `json:"editorMode"`
		BodyHTML    string  `json:"bodyHtml"`
		BuilderJSON *string `json:"builderJson"`
	}
	if err := c.BodyParser(&body); err != nil || body.Title == "" {
		return c.Status(400).JSON(fiber.Map{"error": "title is required"})
	}
	id := uuid.NewString()
	now := time.Now().UnixMilli()
	typ := body.Type
	if typ == "" {
		typ = "post"
	}
	status := body.Status
	if status == "" {
		status = "draft"
	}
	mode := body.EditorMode
	if mode == "" {
		mode = "block"
	}
	slug := auth.Slugify(body.Slug)
	if slug == "" {
		slug = auth.Slugify(body.Title) + "-" + id[len(id)-6:]
	}
	_, err := a.DB.Exec(`INSERT INTO contents (id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, builder_json, author_id, published_at, meta_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, ?)`,
		id, a.defaultSiteID(), typ, status, slug, body.Title, body.Excerpt, mode, body.BodyHTML, body.BuilderJSON, uid, now, now, now)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	return c.Status(201).JSON(fiber.Map{"item": fiber.Map{"id": id, "slug": slug, "title": body.Title, "status": status}})
}

func (a *App) deleteContent(c *fiber.Ctx) error {
	uid, _, _ := a.currentUser(c)
	if uid == "" {
		return c.Status(401).JSON(fiber.Map{"error": "Unauthorized"})
	}
	_, _ = a.DB.Exec(`DELETE FROM contents WHERE id = ?`, c.Params("id"))
	return c.JSON(fiber.Map{"deleted": true})
}

func (a *App) listMedia(c *fiber.Ctx) error {
	rows, err := a.DB.Query(`SELECT id, r2_key, filename, mime_type, size_bytes FROM media WHERE site_id = ? ORDER BY created_at DESC LIMIT 100`, a.defaultSiteID())
	if err != nil {
		return c.JSON(fiber.Map{"items": []interface{}{}})
	}
	defer rows.Close()
	items := []fiber.Map{}
	for rows.Next() {
		var id, key, fn, mime string
		var sz int64
		if err := rows.Scan(&id, &key, &fn, &mime, &sz); err == nil {
			items = append(items, fiber.Map{"id": id, "filename": fn, "mimeType": mime, "sizeBytes": sz, "url": "/api/media/file/" + key})
		}
	}
	return c.JSON(fiber.Map{"items": items})
}

func (a *App) uploadMedia(c *fiber.Ctx) error {
	uid, _, _ := a.currentUser(c)
	if uid == "" {
		return c.Status(401).JSON(fiber.Map{"error": "Unauthorized"})
	}
	fh, err := c.FormFile("file")
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "file is required"})
	}
	id := uuid.NewString()
	key := fmt.Sprintf("%s-%s", id[len(id)-8:], filepath.Base(fh.Filename))
	if err := c.SaveFile(fh, filepath.Join(a.MediaDir, key)); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	_, _ = a.DB.Exec(`INSERT INTO media (id, site_id, r2_key, filename, mime_type, size_bytes, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		id, a.defaultSiteID(), key, fh.Filename, fh.Header.Get("Content-Type"), fh.Size, uid, time.Now().UnixMilli())
	return c.Status(201).JSON(fiber.Map{"item": fiber.Map{"id": id, "filename": fh.Filename, "url": "/api/media/file/" + key}})
}

func (a *App) getMenu(c *fiber.Ctx) error {
	var raw string
	if err := a.DB.QueryRow(`SELECT items_json FROM menus WHERE site_id = ? AND location = ? LIMIT 1`, a.defaultSiteID(), c.Params("location")).Scan(&raw); err != nil {
		return c.JSON(fiber.Map{"location": c.Params("location"), "items": []interface{}{}})
	}
	var items []interface{}
	_ = json.Unmarshal([]byte(raw), &items)
	return c.JSON(fiber.Map{"location": c.Params("location"), "items": items})
}

func (a *App) putMenu(c *fiber.Ctx) error {
	uid, _, _ := a.currentUser(c)
	if uid == "" {
		return c.Status(401).JSON(fiber.Map{"error": "Unauthorized"})
	}
	var body struct {
		Items interface{} `json:"items"`
	}
	_ = c.BodyParser(&body)
	b, _ := json.Marshal(body.Items)
	_, _ = a.DB.Exec(`INSERT INTO menus (id, site_id, name, location, items_json) VALUES (?, ?, 'Primary', ?, ?) ON CONFLICT(site_id, location) DO UPDATE SET items_json = excluded.items_json`,
		uuid.NewString(), a.defaultSiteID(), c.Params("location"), string(b))
	return c.JSON(fiber.Map{"ok": true})
}

func (a *App) getOptions(c *fiber.Ctx) error {
	rows, _ := a.DB.Query(`SELECT key, value_json FROM site_options WHERE site_id = ?`, a.defaultSiteID())
	opts := map[string]interface{}{}
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var k, vj string
			if rows.Scan(&k, &vj) == nil {
				var val interface{}
				_ = json.Unmarshal([]byte(vj), &val)
				opts[k] = val
			}
		}
	}
	return c.JSON(fiber.Map{"options": opts})
}

func (a *App) putOptions(c *fiber.Ctx) error {
	uid, _, _ := a.currentUser(c)
	if uid == "" {
		return c.Status(401).JSON(fiber.Map{"error": "Unauthorized"})
	}
	var body struct {
		Options map[string]interface{} `json:"options"`
	}
	_ = c.BodyParser(&body)
	siteID := a.defaultSiteID()
	for k, v := range body.Options {
		b, _ := json.Marshal(v)
		_, _ = a.DB.Exec(`INSERT INTO site_options (site_id, key, value_json, autoload) VALUES (?, ?, ?, 1) ON CONFLICT(site_id, key) DO UPDATE SET value_json = excluded.value_json`,
			siteID, k, string(b))
	}
	return c.JSON(fiber.Map{"ok": true})
}

func (a *App) listProducts(c *fiber.Ctx) error {
	rows, _ := a.DB.Query(`SELECT id, slug, name, product_type, price_cents, stock_qty FROM products WHERE site_id = ? ORDER BY created_at DESC`, a.defaultSiteID())
	items := []fiber.Map{}
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var id, slug, name, ptype string
			var price, stock int
			if rows.Scan(&id, &slug, &name, &ptype, &price, &stock) == nil {
				items = append(items, fiber.Map{"id": id, "slug": slug, "name": name, "productType": ptype, "priceCents": price, "stockQty": stock})
			}
		}
	}
	return c.JSON(fiber.Map{"items": items})
}

func (a *App) createProduct(c *fiber.Ctx) error {
	uid, _, _ := a.currentUser(c)
	if uid == "" {
		return c.Status(401).JSON(fiber.Map{"error": "Unauthorized"})
	}
	var body struct {
		Name       string `json:"name"`
		Slug       string `json:"slug"`
		PriceCents int    `json:"priceCents"`
		StockQty   int    `json:"stockQty"`
	}
	if err := c.BodyParser(&body); err != nil || body.Name == "" {
		return c.Status(400).JSON(fiber.Map{"error": "name required"})
	}
	id := uuid.NewString()
	slug := auth.Slugify(body.Slug)
	if slug == "" {
		slug = auth.Slugify(body.Name)
	}
	now := time.Now().UnixMilli()
	_, _ = a.DB.Exec(`INSERT INTO products (id, site_id, slug, name, product_type, price_cents, stock_qty, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'simple', ?, ?, 'published', ?, ?)`,
		id, a.defaultSiteID(), slug, body.Name, body.PriceCents, body.StockQty, now, now)
	return c.Status(201).JSON(fiber.Map{"item": fiber.Map{"id": id, "slug": slug, "name": body.Name}})
}

func (a *App) sitemapXML(c *fiber.Ctx) error {
	c.Set("Content-Type", "application/xml; charset=utf-8")
	return c.SendString(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>/</loc></url></urlset>`)
}

func (a *App) siteMeta() (string, string, []ssr.MenuItem) {
	siteID := a.defaultSiteID()
	siteName := "WordPress Clone"
	themeID := "twentytwentyfive"
	_ = a.DB.QueryRow(`SELECT name FROM sites WHERE id = ?`, siteID).Scan(&siteName)
	var tj string
	if a.DB.QueryRow(`SELECT value_json FROM site_options WHERE site_id = ? AND key = 'active_theme'`, siteID).Scan(&tj) == nil {
		_ = json.Unmarshal([]byte(tj), &themeID)
	}
	var mj string
	var menu []ssr.MenuItem
	if a.DB.QueryRow(`SELECT items_json FROM menus WHERE site_id = ? AND location = 'primary'`, siteID).Scan(&mj) == nil {
		_ = json.Unmarshal([]byte(mj), &menu)
	}
	return siteName, themeID, menu
}

func (a *App) renderHome(c *fiber.Ctx) error {
	siteName, themeID, menu := a.siteMeta()
	rows, _ := a.DB.Query(`SELECT title, slug, excerpt FROM contents WHERE site_id = ? AND type = 'post' AND status = 'published' ORDER BY published_at DESC LIMIT 20`, a.defaultSiteID())
	var body strings.Builder
	body.WriteString(fmt.Sprintf(`<h1>%s</h1>`, html.EscapeString(siteName)))
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var title, slug, excerpt string
			if rows.Scan(&title, &slug, &excerpt) == nil {
				body.WriteString(fmt.Sprintf(`<article class="wpc-card"><h2 style="margin:0 0 0.5rem;"><a href="/%s">%s</a></h2><p style="margin:0;">%s</p></article>`,
					html.EscapeString(slug), html.EscapeString(title), html.EscapeString(excerpt)))
			}
		}
	}
	c.Set("Content-Type", "text/html; charset=utf-8")
	return c.SendString(ssr.RenderPage("Home", siteName, themeID, menu, body.String()))
}

func (a *App) renderShop(c *fiber.Ctx) error {
	siteName, themeID, menu := a.siteMeta()
	rows, _ := a.DB.Query(`SELECT name, slug, price_cents FROM products WHERE site_id = ? AND status = 'published'`, a.defaultSiteID())
	var body strings.Builder
	body.WriteString(`<h1>Shop</h1>`)
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var name, slug string
			var price int
			if rows.Scan(&name, &slug, &price) == nil {
				body.WriteString(fmt.Sprintf(`<article class="wpc-card"><h2><a href="/product/%s">%s</a></h2><div>$%.2f</div></article>`,
					html.EscapeString(slug), html.EscapeString(name), float64(price)/100))
			}
		}
	}
	c.Set("Content-Type", "text/html; charset=utf-8")
	return c.SendString(ssr.RenderPage("Shop", siteName, themeID, menu, body.String()))
}

func (a *App) renderSlug(c *fiber.Ctx) error {
	siteName, themeID, menu := a.siteMeta()
	slug := strings.Trim(c.Params("*"), "/")
	var title, mode, bodyHTML string
	var builderJSON sql.NullString
	err := a.DB.QueryRow(`SELECT title, editor_mode, body_html, builder_json FROM contents WHERE site_id = ? AND slug = ? AND status = 'published' LIMIT 1`,
		a.defaultSiteID(), slug).Scan(&title, &mode, &bodyHTML, &builderJSON)
	if err != nil {
		c.Status(404)
		c.Set("Content-Type", "text/html; charset=utf-8")
		return c.SendString(ssr.RenderPage("Not Found", siteName, themeID, menu, `<h1>404 — Not Found</h1>`))
	}
	rendered := bodyHTML
	if mode == "builder" && builderJSON.Valid {
		rendered = ssr.RenderBuilderHTML(builderJSON.String)
	}
	c.Set("Content-Type", "text/html; charset=utf-8")
	return c.SendString(ssr.RenderPage(title, siteName, themeID, menu, fmt.Sprintf(`<article><h1>%s</h1>%s</article>`, html.EscapeString(title), rendered)))
}
