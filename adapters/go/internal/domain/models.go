package domain

type Site struct {
	ID     string `json:"id"`
	Domain string `json:"domain"`
	Name   string `json:"name"`
}

type User struct {
	ID           string `json:"id"`
	Email        string `json:"email"`
	Username     string `json:"username"`
	PasswordHash string `json:"-"`
	DisplayName  string `json:"displayName"`
	Role         string `json:"role"`
	Status       string `json:"status"`
}

type Content struct {
	ID          string  `json:"id"`
	SiteID      string  `json:"siteId"`
	Type        string  `json:"type"`
	Status      string  `json:"status"`
	Slug        string  `json:"slug"`
	Title       string  `json:"title"`
	Excerpt     string  `json:"excerpt"`
	EditorMode  string  `json:"editorMode"`
	BodyHTML    string  `json:"bodyHtml"`
	BuilderJSON *string `json:"builderJson,omitempty"`
	AuthorID    string  `json:"authorId"`
	PublishedAt int64   `json:"publishedAt"`
	UpdatedAt   int64   `json:"updatedAt"`
}

type MediaItem struct {
	ID        string `json:"id"`
	Filename  string `json:"filename"`
	MimeType  string `json:"mimeType"`
	SizeBytes int64  `json:"sizeBytes"`
	Key       string `json:"r2Key"`
	URL       string `json:"url"`
}

type Product struct {
	ID          string `json:"id"`
	Slug        string `json:"slug"`
	Name        string `json:"name"`
	ProductType string `json:"productType"`
	PriceCents  int    `json:"priceCents"`
	StockQty    int    `json:"stockQty"`
}

type MenuItem struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	URL   string `json:"url"`
}
