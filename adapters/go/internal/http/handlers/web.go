package handlers

import (
	"fmt"
	"html"
	"strings"

	kilatgo "github.com/Haslab-dev/KilatGo"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/app"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/domain"
	"github.com/Haslab-dev/wordpress-clone/adapters/go/internal/ssr"
)

type WebHandlers struct {
	Contents *app.ContentService
	Sites    domain.SiteRepository
	Commerce domain.CommerceRepository
}

func (h *WebHandlers) loadContext() (string, string, []ssr.MenuItem) {
	siteID := h.Sites.DefaultSiteID()
	site, _ := h.Sites.GetSite(siteID)
	opts, _ := h.Sites.GetOptions(siteID)
	menu, _ := h.Sites.GetMenu(siteID, "primary")

	themeID := "twentytwentyfive"
	if t, ok := opts["active_theme"].(string); ok && t != "" {
		themeID = t
	}
	ssrMenu := make([]ssr.MenuItem, 0, len(menu))
	for _, m := range menu {
		ssrMenu = append(ssrMenu, ssr.MenuItem{ID: m.ID, Label: m.Label, URL: m.URL})
	}
	return site.Name, themeID, ssrMenu
}

func (h *WebHandlers) Home(c *kilatgo.Ctx) error {
	siteName, themeID, menu := h.loadContext()
	posts, _ := h.Contents.List(h.Sites.DefaultSiteID(), "post", c.Query("q"))
	var sb strings.Builder
	sb.WriteString(fmt.Sprintf(`<h1>%s</h1>`, html.EscapeString(siteName)))
	for _, p := range posts {
		sb.WriteString(fmt.Sprintf(
			`<article class="wpc-card"><h2 style="margin:0 0 0.5rem;"><a href="/%s">%s</a></h2><p style="margin:0;">%s</p></article>`,
			html.EscapeString(p.Slug), html.EscapeString(p.Title), html.EscapeString(p.Excerpt),
		))
	}
	c.SetHeader("Content-Type", "text/html; charset=utf-8")
	return c.SendString(ssr.RenderPage("Home", siteName, themeID, menu, sb.String()))
}

func (h *WebHandlers) Shop(c *kilatgo.Ctx) error {
	siteName, themeID, menu := h.loadContext()
	items, _ := h.Commerce.ListProducts(h.Sites.DefaultSiteID())
	var sb strings.Builder
	sb.WriteString(`<h1>Shop</h1>`)
	for _, p := range items {
		sb.WriteString(fmt.Sprintf(
			`<article class="wpc-card"><h2><a href="/product/%s">%s</a></h2><div>$%.2f</div></article>`,
			html.EscapeString(p.Slug), html.EscapeString(p.Name), float64(p.PriceCents)/100,
		))
	}
	c.SetHeader("Content-Type", "text/html; charset=utf-8")
	return c.SendString(ssr.RenderPage("Shop", siteName, themeID, menu, sb.String()))
}

func (h *WebHandlers) Slug(c *kilatgo.Ctx) error {
	siteName, themeID, menu := h.loadContext()
	slug := strings.Trim(c.Params("slug"), "/")
	if slug == "" {
		slug = strings.Trim(c.Params("*"), "/")
	}
	if slug == "" {
		slug = strings.Trim(c.Path(), "/")
	}
	item, err := h.Contents.GetBySlug(h.Sites.DefaultSiteID(), slug, true)
	if err != nil {
		c.Status(404)
		c.SetHeader("Content-Type", "text/html; charset=utf-8")
		return c.SendString(ssr.RenderPage("Not Found", siteName, themeID, menu, `<h1>404 — Not Found</h1>`))
	}
	body := item.BodyHTML
	if item.EditorMode == "builder" && item.BuilderJSON != nil {
		body = ssr.RenderBuilderHTML(*item.BuilderJSON)
	}
	c.SetHeader("Content-Type", "text/html; charset=utf-8")
	return c.SendString(ssr.RenderPage(item.Title, siteName, themeID, menu, fmt.Sprintf(`<article><h1>%s</h1>%s</article>`, html.EscapeString(item.Title), body)))
}

func (h *WebHandlers) SitemapXML(c *kilatgo.Ctx) error {
	c.SetHeader("Content-Type", "application/xml; charset=utf-8")
	return c.SendString(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>/</loc></url></urlset>`)
}

func (h *WebHandlers) RobotsTXT(c *kilatgo.Ctx) error {
	c.SetHeader("Content-Type", "text/plain; charset=utf-8")
	return c.SendString("User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n")
}
