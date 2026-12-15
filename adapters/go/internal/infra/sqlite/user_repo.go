package sqlite

import (
	"database/sql"
	"strings"

	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/domain"
	"github.com/google/uuid"
)

type UserRepo struct{ db *sql.DB }

func NewUserRepo(db *sql.DB) *UserRepo { return &UserRepo{db: db} }

func (r *UserRepo) CountUsers() (int, error) {
	var count int
	err := r.db.QueryRow(`SELECT count(*) FROM users`).Scan(&count)
	return count, err
}

func (r *UserRepo) FindByIdentifier(identifier string) (*domain.User, error) {
	var u domain.User
	err := r.db.QueryRow(
		`SELECT id, email, username, password_hash, display_name, role, status FROM users WHERE email = ? OR username = ? LIMIT 1`,
		strings.ToLower(strings.TrimSpace(identifier)), strings.TrimSpace(identifier),
	).Scan(&u.ID, &u.Email, &u.Username, &u.PasswordHash, &u.DisplayName, &u.Role, &u.Status)
	if err == sql.ErrNoRows {
		return nil, domain.ErrNotFound
	}
	return &u, err
}

func (r *UserRepo) FindBySessionTokenHash(tokenHash string, nowMs int64) (*domain.User, error) {
	var u domain.User
	var expiresAt int64
	err := r.db.QueryRow(`
		SELECT u.id, u.email, u.username, u.display_name, u.role, u.status, s.expires_at
		FROM sessions s INNER JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = ? AND u.status = 'active' LIMIT 1`, tokenHash,
	).Scan(&u.ID, &u.Email, &u.Username, &u.DisplayName, &u.Role, &u.Status, &expiresAt)
	if err != nil || expiresAt <= nowMs {
		return nil, domain.ErrUnauthorized
	}
	return &u, nil
}

func (r *UserRepo) CreateSiteAndAdmin(site domain.Site, admin domain.User, nowMs int64) error {
	tx, err := r.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.Exec(
		`INSERT INTO sites (id, domain, name, settings_json, created_at) VALUES (?, ?, ?, '{}', ?)`,
		site.ID, site.Domain, site.Name, nowMs,
	); err != nil {
		return err
	}
	if _, err := tx.Exec(
		`INSERT INTO users (id, email, username, password_hash, display_name, role, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`,
		admin.ID, strings.ToLower(admin.Email), admin.Username, admin.PasswordHash, admin.DisplayName, admin.Role, nowMs,
	); err != nil {
		return err
	}
	if _, err := tx.Exec(
		`INSERT INTO contents (id, site_id, type, status, slug, title, excerpt, editor_mode, body_html, author_id, published_at, meta_json, created_at, updated_at) VALUES (?, ?, 'post', 'published', 'hello-world', 'Hello World!', 'Welcome to WPClone Go Fiber adapter.', 'block', '<p>Running on Go Fiber + Clean Architecture + SQLite!</p>', ?, ?, '{}', ?, ?)`,
		uuid.NewString(), site.ID, admin.ID, nowMs, nowMs, nowMs,
	); err != nil {
		return err
	}
	return tx.Commit()
}

func (r *UserRepo) CreateSession(id, userID, tokenHash string, expiresAt int64) error {
	_, err := r.db.Exec(
		`INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
		id, userID, tokenHash, expiresAt,
	)
	return err
}

func (r *UserRepo) DeleteSessionByTokenHash(tokenHash string) error {
	_, err := r.db.Exec(`DELETE FROM sessions WHERE token_hash = ?`, tokenHash)
	return err
}
