package ssr

import (
	"encoding/json"
	"fmt"
	"html"
	"strings"
)

type MenuItem struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	URL   string `json:"url"`
}

type BuilderBlock struct {
	Type  string                 `json:"type"`
	Props map[string]interface{} `json:"props"`
}

type BuilderData struct {
	Content []BuilderBlock `json:"content"`
}

func RenderBuilderHTML(rawJSON string) string {
	if strings.TrimSpace(rawJSON) == "" {
		return ""
	}
	var data BuilderData
	if err := json.Unmarshal([]byte(rawJSON), &data); err != nil {
		return ""
	}
	var sb strings.Builder
	sb.WriteString(`<div class="wpc-builder-root" style="max-width:1140px;margin:0 auto;">`)
	for _, b := range data.Content {
		switch b.Type {
		case "Heading":
			text := html.EscapeString(fmt.Sprint(b.Props["text"]))
			lvl := fmt.Sprint(b.Props["level"])
			if lvl != "h1" && lvl != "h2" && lvl != "h3" && lvl != "h4" {
				lvl = "h2"
			}
			sb.WriteString(fmt.Sprintf(`<%s style="margin:0 0 0.75rem;">%s</%s>`, lvl, text, lvl))
		case "RichText":
			sb.WriteString(fmt.Sprintf(`<div style="margin:0 0 1rem;">%v</div>`, b.Props["html"]))
		case "Button":
			label := html.EscapeString(fmt.Sprint(b.Props["label"]))
			href := html.EscapeString(fmt.Sprint(b.Props["href"]))
			sb.WriteString(fmt.Sprintf(`<div style="margin:0 0 1rem;"><a href="%s" style="display:inline-block;padding:0.65rem 1.25rem;border-radius:8px;background:#2271b1;color:#fff;text-decoration:none;font-weight:600;">%s</a></div>`, href, label))
		case "Divider":
			sb.WriteString(`<hr style="border:0;border-top:1px solid #cbd5e1;margin:1.5rem 0;" />`)
		case "Spacer":
			sb.WriteString(`<div style="height:32px;"></div>`)
		}
	}
	sb.WriteString(`</div>`)
	return sb.String()
}

func RenderPage(title, siteName, themeID string, menu []MenuItem, bodyHTML string) string {
	bg, surface, text, border, headerBg, headerText, accent := "#ffffff", "#f8fafc", "#0f172a", "#e2e8f0", "#ffffff", "#0f172a", "#2271b1"
	if themeID == "midnight" {
		bg, surface, text, border, headerBg, headerText, accent = "#0b0f17", "#0f172a", "#e2e8f0", "#1e293b", "#0f172a", "#ffffff", "#818cf8"
	} else if themeID == "minimal-paper" {
		bg, surface, text, border, headerBg, headerText, accent = "#faf8f5", "#f3efe8", "#1c1917", "#e7e5e4", "#faf8f5", "#1c1917", "#b45309"
	} else if themeID == "forest-emerald" {
		bg, surface, text, border, headerBg, headerText, accent = "#f8fafc", "#ffffff", "#0f172a", "#d1fae5", "#064e3b", "#ffffff", "#059669"
	}

	var nav strings.Builder
	for _, m := range menu {
		nav.WriteString(fmt.Sprintf(`<a href="%s">%s</a>`, html.EscapeString(m.URL), html.EscapeString(m.Label)))
	}

	return fmt.Sprintf(`<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>%s — %s</title>
  <style>
    body { margin:0; background:%s; color:%s; font-family:system-ui,-apple-system,sans-serif; line-height:1.65; }
    a { color:%s; }
    .container { max-width:960px; margin:0 auto; padding:0 1.25rem; }
    header.site-header { border-bottom:1px solid %s; background:%s; color:%s; }
    .header-inner { display:flex; align-items:center; justify-content:space-between; gap:1rem; padding:1rem 0; flex-wrap:wrap; }
    .brand { font-size:1.2rem; font-weight:700; color:%s; text-decoration:none; }
    nav.primary-nav { display:flex; gap:1rem; align-items:center; flex-wrap:wrap; }
    nav.primary-nav a { color:%s; opacity:0.85; text-decoration:none; font-size:0.92rem; }
    main.site-main { padding:2.5rem 0; min-height:70vh; }
    .wpc-card { background:%s; border:1px solid %s; border-radius:12px; padding:1.5rem; margin-bottom:1rem; }
    footer.site-footer { border-top:1px solid %s; padding:1.5rem 0; opacity:0.7; font-size:0.85rem; }
  </style>
</head>
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a href="/" class="brand">%s</a>
      <nav class="primary-nav">
        %s
        <a href="/shop">Shop</a>
        <a href="/cart" x-data>Cart (<span x-text="$store.cart.count">0</span>)</a>
        <a href="/admin/">Admin</a>
        <div x-data="wpcSearch" style="position:relative;display:inline-block;">
          <form action="/" method="get"><input type="search" name="q" x-model="query" x-on:input="onInput()" placeholder="Search..." style="padding:0.35rem 0.65rem;border-radius:6px;border:1px solid %s;background:%s;color:%s;" /></form>
        </div>
      </nav>
    </div>
  </header>
  <main class="container site-main">%s</main>
  <footer class="site-footer">
    <div class="container">%s · Engine: Go Fiber + SQLite · Alpine.js</div>
  </footer>
  <script src="/web-assets/wpc-alpine.js" defer></script>
  <script src="/web-assets/alpine.min.js" defer></script>
</body>
</html>`,
		html.EscapeString(title), html.EscapeString(siteName),
		bg, text, accent,
		border, headerBg, headerText, headerText, headerText,
		surface, border, border,
		html.EscapeString(siteName), nav.String(),
		border, surface, text,
		bodyHTML,
		html.EscapeString(siteName),
	)
}
