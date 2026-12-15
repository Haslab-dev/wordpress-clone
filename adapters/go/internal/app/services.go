package app

import (
	"time"

	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/domain"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/infra/crypto"
	"github.com/google/uuid"
)

type AuthService struct {
	users domain.UserRepository
}

func NewAuthService(users domain.UserRepository) *AuthService {
	return &AuthService{users: users}
}

func (s *AuthService) IsInitialized() (bool, error) {
	c, err := s.users.CountUsers()
	return c > 0, err
}

func (s *AuthService) Setup(siteName, email, username, password string) (string, *domain.User, error) {
	if email == "" || username == "" || password == "" {
		return "", nil, domain.ErrInvalidInput
	}
	count, err := s.users.CountUsers()
	if err != nil {
		return "", nil, err
	}
	if count > 0 {
		return "", nil, domain.ErrConflict
	}
	hash, err := crypto.HashPassword(password)
	if err != nil {
		return "", nil, err
	}
	if siteName == "" {
		siteName = "WordPress Clone"
	}
	now := time.Now().UnixMilli()
	site := domain.Site{ID: uuid.NewString(), Domain: "localhost", Name: siteName}
	admin := domain.User{
		ID:           uuid.NewString(),
		Email:        email,
		Username:     username,
		PasswordHash: hash,
		DisplayName:  username,
		Role:         "administrator",
		Status:       "active",
	}
	if err := s.users.CreateSiteAndAdmin(site, admin, now); err != nil {
		return "", nil, err
	}
	token := crypto.GenerateToken(32)
	if err := s.users.CreateSession(uuid.NewString(), admin.ID, crypto.Sha256Hex(token), now+7*24*3600*1000); err != nil {
		return "", nil, err
	}
	return token, &admin, nil
}

func (s *AuthService) Login(identifier, password string) (string, *domain.User, error) {
	user, err := s.users.FindByIdentifier(identifier)
	if err != nil || !crypto.VerifyPassword(password, user.PasswordHash) {
		return "", nil, domain.ErrUnauthorized
	}
	token := crypto.GenerateToken(32)
	now := time.Now().UnixMilli()
	if err := s.users.CreateSession(uuid.NewString(), user.ID, crypto.Sha256Hex(token), now+7*24*3600*1000); err != nil {
		return "", nil, err
	}
	return token, user, nil
}

func (s *AuthService) AuthenticateToken(token string) (*domain.User, error) {
	if token == "" {
		return nil, domain.ErrUnauthorized
	}
	return s.users.FindBySessionTokenHash(crypto.Sha256Hex(token), time.Now().UnixMilli())
}

func (s *AuthService) Logout(token string) error {
	if token == "" {
		return nil
	}
	return s.users.DeleteSessionByTokenHash(crypto.Sha256Hex(token))
}

type ContentService struct {
	repo domain.ContentRepository
}

func NewContentService(repo domain.ContentRepository) *ContentService {
	return &ContentService{repo: repo}
}

func (s *ContentService) List(siteID, contentType, query string) ([]domain.Content, error) {
	if contentType == "" {
		contentType = "post"
	}
	return s.repo.List(siteID, contentType, query, 50)
}

func (s *ContentService) GetBySlug(siteID, slug string, publishedOnly bool) (*domain.Content, error) {
	return s.repo.FindBySlug(siteID, slug, publishedOnly)
}

func (s *ContentService) GetByID(id string) (*domain.Content, error) {
	return s.repo.FindByID(id)
}

func (s *ContentService) Create(siteID, authorID string, input domain.Content) (*domain.Content, error) {
	if input.Title == "" {
		return nil, domain.ErrInvalidInput
	}
	id := uuid.NewString()
	now := time.Now().UnixMilli()
	if input.Type == "" {
		input.Type = "post"
	}
	if input.Status == "" {
		input.Status = "draft"
	}
	if input.EditorMode == "" {
		input.EditorMode = "block"
	}
	slug := crypto.Slugify(input.Slug)
	if slug == "" {
		slug = crypto.Slugify(input.Title) + "-" + id[len(id)-6:]
	}
	input.ID = id
	input.SiteID = siteID
	input.Slug = slug
	input.AuthorID = authorID
	input.PublishedAt = now
	input.UpdatedAt = now
	if err := s.repo.Create(input); err != nil {
		return nil, err
	}
	return &input, nil
}

func (s *ContentService) Update(id string, input domain.Content) (*domain.Content, error) {
	existing, err := s.repo.FindByID(id)
	if err != nil {
		return nil, err
	}
	if input.Title != "" {
		existing.Title = input.Title
	}
	if input.Slug != "" {
		existing.Slug = crypto.Slugify(input.Slug)
	}
	if input.Status != "" {
		existing.Status = input.Status
	}
	if input.EditorMode != "" {
		existing.EditorMode = input.EditorMode
	}
	existing.Excerpt = input.Excerpt
	existing.BodyHTML = input.BodyHTML
	existing.BuilderJSON = input.BuilderJSON
	existing.UpdatedAt = time.Now().UnixMilli()
	if err := s.repo.Update(id, *existing); err != nil {
		return nil, err
	}
	return existing, nil
}

func (s *ContentService) Delete(id string) error {
	return s.repo.Delete(id)
}
