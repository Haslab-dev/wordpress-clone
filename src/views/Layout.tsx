import { raw } from 'hono/html';
import type { Child } from 'hono/jsx';
import type { SeoMetaOutput } from '../modules/seo';

export interface MenuItem {
  id: string;
  label: string;
  url: string;
}

interface ThemePalette {
  scheme: string;
  bg: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
  headerBg: string;
  headerText: string;
  accent: string;
  font: string;
}

const THEMES: Record<string, ThemePalette> = {
  twentytwentyfive: {
    scheme: 'light',
    bg: '#ffffff',
    surface: '#f8fafc',
    text: '#0f172a',
    muted: '#475569',
    border: '#e2e8f0',
    headerBg: '#ffffff',
    headerText: '#0f172a',
    accent: '#2271b1',
    font: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  midnight: {
    scheme: 'dark',
    bg: '#0b0f17',
    surface: '#0f172a',
    text: '#e2e8f0',
    muted: '#94a3b8',
    border: '#1e293b',
    headerBg: '#0f172a',
    headerText: '#ffffff',
    accent: '#818cf8',
    font: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  'minimal-paper': {
    scheme: 'light',
    bg: '#faf8f5',
    surface: '#f3efe8',
    text: '#1c1917',
    muted: '#57534e',
    border: '#e7e5e4',
    headerBg: '#faf8f5',
    headerText: '#1c1917',
    accent: '#b45309',
    font: 'Georgia, Cambria, "Times New Roman", Times, serif',
  },
  'forest-emerald': {
    scheme: 'light',
    bg: '#f8fafc',
    surface: '#ffffff',
    text: '#0f172a',
    muted: '#475569',
    border: '#d1fae5',
    headerBg: '#064e3b',
    headerText: '#ffffff',
    accent: '#059669',
    font: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
};

export function Layout({
  seo,
  siteName,
  themeId = 'twentytwentyfive',
  menuItems = [],
  jsonLd = [],
  children,
}: {
  seo: SeoMetaOutput;
  siteName: string;
  themeId?: string;
  menuItems?: MenuItem[];
  jsonLd?: unknown[];
  children: Child;
}) {
  const theme = THEMES[themeId] ?? THEMES.twentytwentyfive!;
  const css = `
    :root { color-scheme: ${theme.scheme}; font-family: ${theme.font}; }
    body { margin: 0; background: ${theme.bg}; color: ${theme.text}; line-height: 1.65; }
    a { color: ${theme.accent}; }
    .container { max-width: 960px; margin: 0 auto; padding: 0 1.25rem; }
    header.site-header { border-bottom: 1px solid ${theme.border}; background: ${theme.headerBg}; color: ${theme.headerText}; }
    .header-inner { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1rem 0; flex-wrap: wrap; }
    .brand { font-size: 1.2rem; font-weight: 700; color: ${theme.headerText}; text-decoration: none; }
    nav.primary-nav { display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; }
    nav.primary-nav a { color: ${theme.headerText}; opacity: 0.85; text-decoration: none; font-size: 0.92rem; }
    nav.primary-nav a:hover { opacity: 1; }
    main.site-main { padding: 2.5rem 0; min-height: 70vh; }
    .wpc-card { background: ${theme.surface}; border: 1px solid ${theme.border}; border-radius: 12px; padding: 1.5rem; }
    footer.site-footer { border-top: 1px solid ${theme.border}; padding: 1.5rem 0; color: ${theme.muted}; font-size: 0.85rem; }
  `;

  return (
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>{seo.title}</title>
        {seo.description && <meta name="description" content={seo.description} />}
        {seo.canonicalUrl && <link rel="canonical" href={seo.canonicalUrl} />}
        <meta name="robots" content={seo.robots} />
        <meta property="og:title" content={seo.ogTitle} />
        {seo.ogDescription && <meta property="og:description" content={seo.ogDescription} />}
        {seo.ogImageUrl && <meta property="og:image" content={seo.ogImageUrl} />}
        <meta name="twitter:card" content={seo.twitterCard} />
        {jsonLd.map((schema) => (
          <script type="application/ld+json">{raw(JSON.stringify(schema))}</script>
        ))}
        <style>{raw(css)}</style>
      </head>
      <body>
        <header class="site-header">
          <div class="container header-inner">
            <a href="/" class="brand">
              {siteName}
            </a>
            <nav class="primary-nav">
              {menuItems.map((item) => (
                <a href={item.url}>{item.label}</a>
              ))}
              <a href="/shop">Shop</a>
              <a href="/cart" x-data>
                Cart (<span x-text="$store.cart.count">0</span>)
              </a>
              <a href="/admin/">Admin</a>
              <div x-data="wpcSearch" style="position:relative;display:inline-block;">
                <form action="/" method="get" style="display:flex;gap:0.4rem;">
                  <input
                    type="search"
                    name="q"
                    x-model="query"
                    x-on:input="onInput()"
                    x-on:blur="setTimeout(() => open = false, 180)"
                    placeholder="Search..."
                    style={`background:${theme.surface};border:1px solid ${theme.border};color:${theme.text};padding:0.35rem 0.65rem;border-radius:6px;font-size:0.85rem;`}
                  />
                </form>
                <div
                  x-show="open && results.length > 0"
                  style="display:none;position:absolute;top:110%;right:0;width:260px;background:#ffffff;color:#0f172a;border:1px solid #e2e8f0;border-radius:8px;box-shadow:0 10px 25px rgba(0,0,0,0.12);z-index:50;overflow:hidden;"
                >
                  <template x-for="item in results" x-bind:key="item.id">
                    <a
                      x-bind:href="'/' + item.slug"
                      x-text="item.title"
                      style="display:block;padding:0.55rem 0.8rem;font-size:0.85rem;text-decoration:none;color:#0f172a;border-bottom:1px solid #f1f5f9;"
                    />
                  </template>
                </div>
              </div>
            </nav>
          </div>
        </header>
        <main class="container site-main">{children}</main>
        <footer class="site-footer">
          <div class="container">
            {siteName} · Theme: {themeId} · Full Hono + Alpine.js on Cloudflare Workers
          </div>
        </footer>
        <script src="/web-assets/wpc-alpine.js" defer></script>
        <script src="/web-assets/alpine.min.js" defer></script>
      </body>
    </html>
  );
}
