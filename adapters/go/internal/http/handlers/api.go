package handlers

import (
	"encoding/json"
	"io"
	"path/filepath"
	"time"

	kilatgo "github.com/Haslab-dev/KilatGo"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/app"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/domain"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/http/middleware"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/infra/crypto"
	"github.com/google/uuid"
)

type M = map[string]any

type APIHandlers struct {
	Auth     *app.AuthService
	Contents *app.ContentService
	Sites    domain.SiteRepository
	Media    domain.MediaRepository
	Commerce domain.CommerceRepository
	Storage  domain.StorageProvider
}

func (h *APIHandlers) Health(c *kilatgo.Ctx) error {
	tables, err := h.Sites.TableCount()
	return c.JSON(200, M{
		"status": "ok",
		"engine": "kilatgo-clean",
		"checks": M{
			"sqlite":  M{"ok": err == nil, "tables": tables},
			"storage": M{"ok": true},
		},
	})
}

func (h *APIHandlers) SiteInfo(c *kilatgo.Ctx) error {
	site, err := h.Sites.GetSite(h.Sites.DefaultSiteID())
	if err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	return c.JSON(200, site)
}

func (h *APIHandlers) AuthStatus(c *kilatgo.Ctx) error {
	ok, _ := h.Auth.IsInitialized()
	return c.JSON(200, M{"initialized": ok})
}

func (h *APIHandlers) AuthSetup(c *kilatgo.Ctx) error {
	var body struct {
		SiteName string `json:"siteName"`
		Email    string `json:"email"`
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := c.BodyParser(&body); err != nil {
		return c.JSON(400, M{"error": "Invalid JSON"})
	}
	token, user, err := h.Auth.Setup(body.SiteName, body.Email, body.Username, body.Password)
	if err == domain.ErrInvalidInput {
		return c.JSON(400, M{"error": err.Error()})
	}
	if err == domain.ErrConflict {
		return c.JSON(409, M{"error": err.Error()})
	}
	if err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	return c.JSON(201, M{"token": token, "user": user})
}

func (h *APIHandlers) AuthLogin(c *kilatgo.Ctx) error {
	var body struct {
		Identifier string `json:"identifier"`
		Password   string `json:"password"`
	}
	if err := c.BodyParser(&body); err != nil {
		return c.JSON(400, M{"error": "Invalid JSON"})
	}
	token, user, err := h.Auth.Login(body.Identifier, body.Password)
	if err != nil {
		return c.JSON(401, M{"error": "Invalid credentials"})
	}
	return c.JSON(200, M{"token": token, "user": user})
}

func (h *APIHandlers) AuthMe(c *kilatgo.Ctx) error {
	return c.JSON(200, middleware.CurrentUser(c))
}

func (h *APIHandlers) ListContents(c *kilatgo.Ctx) error {
	items, err := h.Contents.List(h.Sites.DefaultSiteID(), c.Query("type", "post"), c.Query("q"))
	if err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	return c.JSON(200, M{"items": items})
}

func (h *APIHandlers) GetContentBySlug(c *kilatgo.Ctx) error {
	publishedOnly := middleware.CurrentUser(c) == nil
	item, err := h.Contents.GetBySlug(h.Sites.DefaultSiteID(), c.Params("slug"), publishedOnly)
	if err == domain.ErrNotFound {
		return c.JSON(404, M{"error": "Not found"})
	}
	if err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	return c.JSON(200, M{"item": item})
}

func (h *APIHandlers) GetContentByID(c *kilatgo.Ctx) error {
	item, err := h.Contents.GetByID(c.Params("id"))
	if err == domain.ErrNotFound {
		return c.JSON(404, M{"error": "Not found"})
	}
	if err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	return c.JSON(200, M{"item": item})
}

func (h *APIHandlers) CreateContent(c *kilatgo.Ctx) error {
	var body domain.Content
	if err := c.BodyParser(&body); err != nil {
		return c.JSON(400, M{"error": "Invalid JSON"})
	}
	user := middleware.CurrentUser(c)
	item, err := h.Contents.Create(h.Sites.DefaultSiteID(), user.ID, body)
	if err == domain.ErrInvalidInput {
		return c.JSON(400, M{"error": "title is required"})
	}
	if err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	return c.JSON(201, M{"item": item})
}

func (h *APIHandlers) UpdateContent(c *kilatgo.Ctx) error {
	var body domain.Content
	if err := c.BodyParser(&body); err != nil {
		return c.JSON(400, M{"error": "Invalid JSON"})
	}
	item, err := h.Contents.Update(c.Params("id"), body)
	if err == domain.ErrNotFound {
		return c.JSON(404, M{"error": "Not found"})
	}
	if err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	return c.JSON(200, M{"item": item})
}

func (h *APIHandlers) DeleteContent(c *kilatgo.Ctx) error {
	if err := h.Contents.Delete(c.Params("id")); err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	return c.JSON(200, M{"deleted": true})
}

func (h *APIHandlers) ListMedia(c *kilatgo.Ctx) error {
	items, err := h.Media.List(h.Sites.DefaultSiteID())
	if err != nil {
		return c.JSON(200, M{"items": []any{}})
	}
	return c.JSON(200, M{"items": items})
}

func (h *APIHandlers) UploadMedia(c *kilatgo.Ctx) error {
	fh, err := c.FormFile("file")
	if err != nil {
		return c.JSON(400, M{"error": "file is required"})
	}
	f, err := fh.Open()
	if err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	defer f.Close()
	buf, err := io.ReadAll(f)
	if err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	id := uuid.NewString()
	key := id[len(id)-8:] + "-" + filepath.Base(fh.Filename)
	if err := h.Storage.Save(key, buf); err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	item := domain.MediaItem{
		ID:        id,
		Filename:  fh.Filename,
		MimeType:  fh.Header.Get("Content-Type"),
		SizeBytes: fh.Size,
		Key:       key,
		URL:       "/api/media/file/" + key,
	}
	if err := h.Media.Create(h.Sites.DefaultSiteID(), item, middleware.CurrentUser(c).ID, time.Now().UnixMilli()); err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	return c.JSON(201, M{"item": item})
}

func (h *APIHandlers) ServeMediaFile(c *kilatgo.Ctx) error {
	return c.SendFile(h.Storage.PathFor(c.Params("*")))
}

func (h *APIHandlers) GetMenu(c *kilatgo.Ctx) error {
	items, _ := h.Sites.GetMenu(h.Sites.DefaultSiteID(), c.Params("location"))
	return c.JSON(200, M{"location": c.Params("location"), "items": items})
}

func (h *APIHandlers) PutMenu(c *kilatgo.Ctx) error {
	var body struct {
		Items any `json:"items"`
	}
	_ = c.BodyParser(&body)
	b, _ := json.Marshal(body.Items)
	if err := h.Sites.UpsertMenu(h.Sites.DefaultSiteID(), c.Params("location"), string(b)); err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	return c.JSON(200, M{"ok": true})
}

func (h *APIHandlers) GetOptions(c *kilatgo.Ctx) error {
	opts, _ := h.Sites.GetOptions(h.Sites.DefaultSiteID())
	return c.JSON(200, M{"options": opts})
}

func (h *APIHandlers) PutOptions(c *kilatgo.Ctx) error {
	var body struct {
		Options map[string]any `json:"options"`
	}
	_ = c.BodyParser(&body)
	if err := h.Sites.UpsertOptions(h.Sites.DefaultSiteID(), body.Options); err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	return c.JSON(200, M{"ok": true})
}

func (h *APIHandlers) ListProducts(c *kilatgo.Ctx) error {
	items, _ := h.Commerce.ListProducts(h.Sites.DefaultSiteID())
	return c.JSON(200, M{"items": items})
}

func (h *APIHandlers) CreateProduct(c *kilatgo.Ctx) error {
	var body struct {
		Name       string `json:"name"`
		Slug       string `json:"slug"`
		PriceCents int    `json:"priceCents"`
		StockQty   int    `json:"stockQty"`
	}
	if err := c.BodyParser(&body); err != nil || body.Name == "" {
		return c.JSON(400, M{"error": "name required"})
	}
	id := uuid.NewString()
	slug := crypto.Slugify(body.Slug)
	if slug == "" {
		slug = crypto.Slugify(body.Name)
	}
	p := domain.Product{
		ID:          id,
		Slug:        slug,
		Name:        body.Name,
		ProductType: "simple",
		PriceCents:  body.PriceCents,
		StockQty:    body.StockQty,
	}
	if err := h.Commerce.CreateProduct(h.Sites.DefaultSiteID(), p, time.Now().UnixMilli()); err != nil {
		return c.JSON(500, M{"error": err.Error()})
	}
	return c.JSON(201, M{"item": p})
}
