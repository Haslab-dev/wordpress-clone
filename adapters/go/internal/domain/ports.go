package domain

import "errors"

var (
	ErrNotFound       = errors.New("resource not found")
	ErrUnauthorized   = errors.New("unauthorized")
	ErrConflict       = errors.New("resource already exists")
	ErrInvalidInput   = errors.New("invalid input")
)

type UserRepository interface {
	CountUsers() (int, error)
	FindByIdentifier(identifier string) (*User, error)
	FindBySessionTokenHash(tokenHash string, nowMs int64) (*User, error)
	CreateSiteAndAdmin(site Site, admin User, nowMs int64) error
	CreateSession(id, userID, tokenHash string, expiresAt int64) error
	DeleteSessionByTokenHash(tokenHash string) error
}

type ContentRepository interface {
	List(siteID, contentType, query string, limit int) ([]Content, error)
	FindBySlug(siteID, slug string, publishedOnly bool) (*Content, error)
	FindByID(id string) (*Content, error)
	Create(c Content) error
	Update(id string, c Content) error
	Delete(id string) error
}

type MediaRepository interface {
	List(siteID string) ([]MediaItem, error)
	Create(siteID string, item MediaItem, uploadedBy string, nowMs int64) error
}

type SiteRepository interface {
	DefaultSiteID() string
	GetSite(siteID string) (*Site, error)
	GetOptions(siteID string) (map[string]interface{}, error)
	UpsertOptions(siteID string, options map[string]interface{}) error
	GetMenu(siteID, location string) ([]MenuItem, error)
	UpsertMenu(siteID, location, itemsJSON string) error
	TableCount() (int, error)
}

type CommerceRepository interface {
	ListProducts(siteID string) ([]Product, error)
	FindProductBySlug(siteID, slug string) (*Product, error)
	CreateProduct(siteID string, p Product, nowMs int64) error
}

type StorageProvider interface {
	Save(key string, data []byte) error
	PathFor(key string) string
}
