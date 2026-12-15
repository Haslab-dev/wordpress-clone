use serde_json::Value;

use crate::domain::{Content, MenuItem, Site};

fn esc(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

pub fn render_builder_html(body_json: &str) -> String {
    let parsed: Value = match serde_json::from_str(body_json) {
        Ok(v) => v,
        Err(_) => return String::new(),
    };
    let blocks = match parsed.get("content").and_then(|v| v.as_array()) {
        Some(arr) => arr,
        None => return String::new(),
    };

    let mut out = String::new();
    for block in blocks {
        let block_type = block.get("type").and_then(|v| v.as_str()).unwrap_or("");
        let props = block.get("props").and_then(|v| v.as_object());
        let get_str = |key: &str, default: &str| -> String {
            props
                .and_then(|m| m.get(key))
                .and_then(|v| v.as_str())
                .unwrap_or(default)
                .to_string()
        };

        match block_type {
            "HeroSection" => {
                let title = esc(&get_str("title", "Welcome"));
                let subtitle = esc(&get_str("subtitle", ""));
                let cta_text = esc(&get_str("ctaText", "Learn More"));
                let cta_url = esc(&get_str("ctaUrl", "#"));
                out.push_str(&format!(
                    "<section class=\"py-16 px-6 bg-slate-900 text-white rounded-2xl mb-8\"><div class=\"max-w-3xl mx-auto text-center\"><h1 class=\"text-4xl font-bold mb-4\">{title}</h1><p class=\"text-lg text-slate-300 mb-6\">{subtitle}</p><a href=\"{cta_url}\" class=\"inline-block px-6 py-3 bg-indigo-600 rounded-lg font-medium hover:bg-indigo-500\">{cta_text}</a></div></section>"
                ));
            }
            "HeadingBlock" => {
                let text = esc(&get_str("text", ""));
                let level = get_str("level", "h2");
                let tag = match level.as_str() {
                    "h1" | "h2" | "h3" | "h4" => level.as_str(),
                    _ => "h2",
                };
                out.push_str(&format!(
                    "<{tag} class=\"text-2xl font-bold text-slate-900 my-4\">{text}</{tag}>"
                ));
            }
            "TextBlock" | "ParagraphBlock" => {
                let text = esc(&get_str("text", &get_str("content", "")));
                out.push_str(&format!("<p class=\"text-slate-700 leading-relaxed my-4\">{text}</p>"));
            }
            "ImageBlock" => {
                let url = esc(&get_str("url", &get_str("src", "")));
                let alt = esc(&get_str("alt", ""));
                if !url.is_empty() {
                    out.push_str(&format!(
                        "<figure class=\"my-6\"><img src=\"{url}\" alt=\"{alt}\" class=\"rounded-xl max-w-full h-auto\" /></figure>"
                    ));
                }
            }
            "SpacerBlock" => {
                let h = props
                    .and_then(|m| m.get("height"))
                    .and_then(|v| v.as_i64())
                    .unwrap_or(32);
                out.push_str(&format!("<div style=\"height:{h}px\"></div>"));
            }
            _ => {}
        }
    }
    out
}

pub fn render_page(
    site: &Site,
    title: &str,
    description: &str,
    menus: &[MenuItem],
    main_html: &str,
) -> String {
    let nav_links: String = menus
        .iter()
        .map(|m| {
            format!(
                "<a href=\"{}\" class=\"text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors\">{}</a>",
                esc(&m.url),
                esc(&m.label)
            )
        })
        .collect::<Vec<_>>()
        .join("\n          ");

    format!(
        r#"<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{title} — {site_name}</title>
  <meta name="description" content="{description}" />
  <link rel="stylesheet" href="/web-assets/style.css" />
  <script defer src="/web-assets/alpine.min.js"></script>
</head>
<body class="bg-slate-50 text-slate-900 min-h-screen flex flex-col">
  <header class="border-b border-slate-200 bg-white/90 backdrop-blur sticky top-0 z-30">
    <div class="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
      <a href="/" class="text-lg font-bold tracking-tight text-slate-900">{site_name}</a>
      <nav class="hidden md:flex items-center gap-6">
        {nav_links}
        <a href="/shop" class="text-sm font-medium text-slate-600 hover:text-slate-900">Shop</a>
        <a href="/admin/" class="text-sm font-medium px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800">Admin</a>
      </nav>
    </div>
  </header>
  <main class="flex-1 max-w-5xl w-full mx-auto px-6 py-10">
    {main_html}
  </main>
  <footer class="border-t border-slate-200 bg-white py-8 mt-16">
    <div class="max-w-5xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500">
      <p>&copy; {site_name}. Powered by WordPress Clone (Rust Axum Adapter).</p>
      <a href="/search" class="hover:text-slate-800">Search</a>
    </div>
  </footer>
</body>
</html>"#,
        title = esc(title),
        site_name = esc(&site.name),
        description = esc(description),
        nav_links = nav_links,
        main_html = main_html,
    )
}

pub fn render_post_cards(posts: &[Content]) -> String {
    if posts.is_empty() {
        return "<div class=\"rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-slate-500\">No posts published yet. <a href=\"/admin/\" class=\"text-indigo-600 underline\">Create your first post</a>.</div>".to_string();
    }

    let cards: String = posts
        .iter()
        .map(|p| {
            format!(
                r#"<article class="rounded-2xl border border-slate-200 bg-white p-6 hover:shadow-md transition-shadow">
  <div class="text-xs uppercase tracking-wider text-indigo-600 font-semibold mb-2">{ctype}</div>
  <h2 class="text-xl font-bold text-slate-900 mb-2"><a href="/{slug}" class="hover:text-indigo-600">{title}</a></h2>
  <p class="text-slate-600 text-sm line-clamp-3">{excerpt}</p>
</article>"#,
                ctype = esc(&p.content_type),
                slug = esc(&p.slug),
                title = esc(&p.title),
                excerpt = esc(&p.excerpt),
            )
        })
        .collect::<Vec<_>>()
        .join("\n");

    format!("<div class=\"grid gap-6 md:grid-cols-2\">{cards}</div>")
}
