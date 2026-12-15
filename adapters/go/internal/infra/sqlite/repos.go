package sqlite

import (
	"database/sql"
	"encoding/json"

	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/domain"
	"github.com/google/uuid"
)

type MediaRepo struct{ db *sql.DB }

func NewMediaRepo(db *sql.DB) *MediaRepo { return &MediaRepo{db: db} }

func (r *MediaRepo) List(siteID string) ([]domain.MediaItem, error) {
	rows, err := r.db.Query(`SELECT id, r2_key, filename, mime_type, size_bytes FROM media WHERE site_id = ? ORDER BY created_at DESC LIMIT 100`, siteID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []domain.MediaItem{}
	for rows.Next() {
		var m domain.MediaItem
		if err := rows.Scan(&m.ID, &m.Key, &m.Filename, &m.MimeType, &m.SizeBytes); err == nil {
			m.URL = "/api/media/file/" + m.Key
			items = append(items, m)
		}
	}
	return items, nil
}

func (r *MediaRepo) Create(siteID string, item domain.MediaItem, uploadedBy string, nowMs int64) error {
	_, err := r.db.Exec(
		`INSERT INTO media (id, site_id, r2_key, filename, mime_type, size_bytes, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		item.ID, siteID, item.Key, item.Filename, item.MimeType, item.SizeBytes, uploadedBy, nowMs,
	)
	return err
}

type SiteRepo struct{ db *sql.DB }

func NewSiteRepo(db *sql.DB) *SiteRepo { return &SiteRepo{db: db} }

func (r *SiteRepo) DefaultSiteID() string {
	var id string
	if err := r.db.QueryRow(`SELECT id FROM sites LIMIT 1`).Scan(&id); err == nil {
		return id
	}
	return "default-site"
}

func (r *SiteRepo) GetSite(siteID string) (*domain.Site, error) {
	var s domain.Site
	err := r.db.QueryRow(`SELECT id, domain, name FROM sites WHERE id = ? LIMIT 1`, siteID).Scan(&s.ID, &s.Domain, &s.Name)
	if err == sql.ErrNoRows {
		return &domain.Site{ID: "default", Domain: "localhost", Name: "WordPress Clone"}, nil
	}
	return &s, err
}

func (r *SiteRepo) GetOptions(siteID string) (map[string]interface{}, error) {
	rows, err := r.db.Query(`SELECT key, value_json FROM site_options WHERE site_id = ?`, siteID)
	opts := map[string]interface{}{}
	if err != nil {
		return opts, err
	}
	defer rows.Close()
	for rows.Next() {
		var k, vj string
		if rows.Scan(&k, &vj) == nil {
			var val interface{}
			_ = json.Unmarshal([]byte(vj), &val)
			opts[k] = val
		}
	}
	return opts, nil
}

func (r *SiteRepo) UpsertOptions(siteID string, options map[string]interface{}) error {
	for k, v := range options {
		b, _ := json.Marshal(v)
		if _, err := r.db.Exec(
			`INSERT INTO site_options (site_id, key, value_json, autoload) VALUES (?, ?, ?, 1) ON CONFLICT(site_id, key) DO UPDATE SET value_json = excluded.value_json`,
			siteID, k, string(b),
		); err != nil {
			return err
		}
	}
	return nil
}

func (r *SiteRepo) GetMenu(siteID, location string) ([]domain.MenuItem, error) {
	var raw string
	if err := r.db.QueryRow(`SELECT items_json FROM menus WHERE site_id = ? AND location = ? LIMIT 1`, siteID, location).Scan(&raw); err != nil {
		return []domain.MenuItem{}, nil
	}
	var items []domain.MenuItem
	_ = json.Unmarshal([]byte(raw), &items)
	return items, nil
}

func (r *SiteRepo) UpsertMenu(siteID, location, itemsJSON string) error {
	_, err := r.db.Exec(
		`INSERT INTO menus (id, site_id, name, location, items_json) VALUES (?, ?, 'Primary', ?, ?) ON CONFLICT(site_id, location) DO UPDATE SET items_json = excluded.items_json`,
		uuid.NewString(), siteID, location, itemsJSON,
	)
	return err
}

func (r *SiteRepo) TableCount() (int, error) {
	var tables int
	err := r.db.QueryRow(`SELECT count(*) FROM sqlite_master WHERE type = 'table'`).Scan(&tables)
	return tables, err
}

type CommerceRepo struct{ db *sql.DB }

func NewCommerceRepo(db *sql.DB) *CommerceRepo { return &CommerceRepo{db: db} }

func (r *CommerceRepo) ListProducts(siteID string) ([]domain.Product, error) {
	rows, err := r.db.Query(`SELECT id, slug, name, product_type, price_cents, stock_qty FROM products WHERE site_id = ? ORDER BY created_at DESC`, siteID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []domain.Product{}
	for rows.Next() {
		var p domain.Product
		if rows.Scan(&p.ID, &p.Slug, &p.Name, &p.ProductType, &p.PriceCents, &p.StockQty) == nil {
			items = append(items, p)
		}
	}
	return items, nil
}

func (r *CommerceRepo) FindProductBySlug(siteID, slug string) (*domain.Product, error) {
	var p domain.Product
	err := r.db.QueryRow(`SELECT id, slug, name, product_type, price_cents, stock_qty FROM products WHERE site_id = ? AND slug = ? LIMIT 1`, siteID, slug).
		Scan(&p.ID, &p.Slug, &p.Name, &p.ProductType, &p.PriceCents, &p.StockQty)
	if err == sql.ErrNoRows {
		return nil, domain.ErrNotFound
	}
	return &p, err
}

func (r *CommerceRepo) CreateProduct(siteID string, p domain.Product, nowMs int64) error {
	_, err := r.db.Exec(
		`INSERT INTO products (id, site_id, slug, name, product_type, price_cents, stock_qty, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'published', ?, ?)`,
		p.ID, siteID, p.Slug, p.Name, p.ProductType, p.PriceCents, p.StockQty, nowMs, nowMs,
	)
	return err
}
