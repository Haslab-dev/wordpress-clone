package sqlite

import (
	"database/sql"
	"strings"

	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/domain"
)

type ContentRepo struct{ db *sql.DB }

func NewContentRepo(db *sql.DB) *ContentRepo { return &ContentRepo{db: db} }

func (r *ContentRepo) List(siteID, contentType, query string, limit int) ([]domain.Content, error) {
	var rows *sql.Rows
	var err error
	q := strings.TrimSpace(query)
	if q != "" {
		rows, err = r.db.Query(
			`SELECT c.id, c.site_id, c.type, c.status, c.slug, c.title, c.excerpt, c.editor_mode, c.body_html, c.builder_json, c.updated_at FROM contents_fts f INNER JOIN contents c ON c.id = f.content_id WHERE f.site_id = ? AND contents_fts MATCH ? LIMIT ?`,
			siteID, q+"*", limit,
		)
	} else {
		rows, err = r.db.Query(
			`SELECT id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, builder_json, updated_at FROM contents WHERE site_id = ? AND type = ? ORDER BY created_at DESC LIMIT ?`,
			siteID, contentType, limit,
		)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := []domain.Content{}
	for rows.Next() {
		var c domain.Content
		var bj sql.NullString
		if err := rows.Scan(&c.ID, &c.SiteID, &c.Type, &c.Status, &c.Slug, &c.Title, &c.Excerpt, &c.EditorMode, &c.BodyHTML, &bj, &c.UpdatedAt); err == nil {
			if bj.Valid {
				c.BuilderJSON = &bj.String
			}
			items = append(items, c)
		}
	}
	return items, nil
}

func (r *ContentRepo) FindBySlug(siteID, slug string, publishedOnly bool) (*domain.Content, error) {
	q := `SELECT id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, builder_json, updated_at FROM contents WHERE site_id = ? AND slug = ?`
	if publishedOnly {
		q += ` AND status = 'published'`
	}
	q += ` LIMIT 1`
	var c domain.Content
	var bj sql.NullString
	err := r.db.QueryRow(q, siteID, slug).Scan(&c.ID, &c.SiteID, &c.Type, &c.Status, &c.Slug, &c.Title, &c.Excerpt, &c.EditorMode, &c.BodyHTML, &bj, &c.UpdatedAt)
	if err == sql.ErrNoRows {
		return nil, domain.ErrNotFound
	}
	if bj.Valid {
		c.BuilderJSON = &bj.String
	}
	return &c, err
}

func (r *ContentRepo) FindByID(id string) (*domain.Content, error) {
	var c domain.Content
	var bj sql.NullString
	err := r.db.QueryRow(
		`SELECT id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, builder_json, updated_at FROM contents WHERE id = ? LIMIT 1`,
		id,
	).Scan(&c.ID, &c.SiteID, &c.Type, &c.Status, &c.Slug, &c.Title, &c.Excerpt, &c.EditorMode, &c.BodyHTML, &bj, &c.UpdatedAt)
	if err == sql.ErrNoRows {
		return nil, domain.ErrNotFound
	}
	if bj.Valid {
		c.BuilderJSON = &bj.String
	}
	return &c, err
}

func (r *ContentRepo) Create(c domain.Content) error {
	_, err := r.db.Exec(
		`INSERT INTO contents (id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, builder_json, author_id, published_at, meta_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, ?)`,
		c.ID, c.SiteID, c.Type, c.Status, c.Slug, c.Title, c.Excerpt, c.EditorMode, c.BodyHTML, c.BuilderJSON, c.AuthorID, c.PublishedAt, c.UpdatedAt, c.UpdatedAt,
	)
	return err
}

func (r *ContentRepo) Update(id string, c domain.Content) error {
	_, err := r.db.Exec(
		`UPDATE contents SET title = ?, slug = ?, status = ?, excerpt = ?, editor_mode = ?, body_html = ?, builder_json = ?, updated_at = ? WHERE id = ?`,
		c.Title, c.Slug, c.Status, c.Excerpt, c.EditorMode, c.BodyHTML, c.BuilderJSON, c.UpdatedAt, id,
	)
	return err
}

func (r *ContentRepo) Delete(id string) error {
	_, err := r.db.Exec(`DELETE FROM contents WHERE id = ?`, id)
	return err
}
