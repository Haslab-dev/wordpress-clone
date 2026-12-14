import type { BuilderBlockItem, BuilderData, BuilderRenderContext } from './schema';

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderZone(
  items: BuilderBlockItem[] | undefined,
  ctx: BuilderRenderContext,
): string {
  if (!items || items.length === 0) return '';
  return items.map((item) => renderBlock(item, ctx)).join('\n');
}

function renderBlock(item: BuilderBlockItem, ctx: BuilderRenderContext): string {
  const p = item.props ?? {};
  switch (item.type) {
    case 'Heading': {
      const level = ['h1', 'h2', 'h3', 'h4'].includes(String(p.level)) ? String(p.level) : 'h2';
      const align = esc(p.align || 'left');
      return `<${level} class="wpc-heading" style="text-align:${align};margin:0 0 0.75rem;">${esc(p.text || 'Heading')}</${level}>`;
    }
    case 'RichText':
      return `<div class="wpc-richtext" style="margin:0 0 1rem;line-height:1.7;">${String(p.html || '<p>Rich text content</p>')}</div>`;
    case 'Image':
      return `<figure class="wpc-image" style="margin:0 0 1rem;"><img src="${esc(p.src || '')}" alt="${esc(p.alt || '')}" loading="lazy" style="max-width:100%;height:auto;border-radius:8px;" />${p.caption ? `<figcaption style="font-size:0.875rem;color:#94a3b8;margin-top:0.4rem;">${esc(p.caption)}</figcaption>` : ''}</figure>`;
    case 'Video':
      return `<div class="wpc-video" style="margin:0 0 1rem;"><iframe src="${esc(p.embedUrl || '')}" title="${esc(p.title || 'Video')}" style="width:100%;aspect-ratio:16/9;border:0;border-radius:8px;" allowfullscreen loading="lazy"></iframe></div>`;
    case 'Button':
      return `<div style="margin:0 0 1rem;text-align:${esc(p.align || 'left')};"><a href="${esc(p.href || '#')}" class="wpc-btn" style="display:inline-block;padding:0.65rem 1.25rem;border-radius:8px;background:${esc(p.bgColor || '#4f46e5')};color:${esc(p.textColor || '#ffffff')};text-decoration:none;font-weight:600;">${esc(p.label || 'Click Here')}</a></div>`;
    case 'Spacer':
      return `<div class="wpc-spacer" style="height:${Number(p.height || 32)}px;" aria-hidden="true"></div>`;
    case 'Divider':
      return `<hr class="wpc-divider" style="border:0;border-top:1px solid #334155;margin:1.5rem 0;" />`;
    case 'Columns': {
      const cols = Math.min(4, Math.max(2, Number(p.columns || 2)));
      const gap = Number(p.gap || 24);
      const id = String(p.id || 'col');
      const cells = Array.from({ length: cols }, (_, idx) => {
        const zoneKey = `${id}:column-${idx}`;
        return `<div class="wpc-col">${renderZone(undefined, ctx) || `<div data-zone="${esc(zoneKey)}"></div>`}</div>`;
      }).join('');
      return `<div class="wpc-columns" style="display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:${gap}px;margin:0 0 1rem;">${cells}</div>`;
    }
    case 'Tabs': {
      const items = Array.isArray(p.items) ? (p.items as Array<{ title?: string; content?: string }>) : [];
      return `<div class="wpc-tabs" style="border:1px solid #334155;border-radius:8px;padding:1rem;margin:0 0 1rem;">${items
        .map(
          (t) =>
            `<details style="margin-bottom:0.5rem;"><summary style="font-weight:600;cursor:pointer;">${esc(t.title || 'Tab')}</summary><p style="margin:0.5rem 0 0;">${esc(t.content || '')}</p></details>`,
        )
        .join('')}</div>`;
    }
    case 'Accordion': {
      const items = Array.isArray(p.items) ? (p.items as Array<{ question?: string; answer?: string }>) : [];
      return `<div class="wpc-accordion" style="margin:0 0 1rem;">${items
        .map(
          (a) =>
            `<details style="border:1px solid #334155;border-radius:8px;padding:0.75rem 1rem;margin-bottom:0.5rem;"><summary style="font-weight:600;cursor:pointer;">${esc(a.question || 'Item')}</summary><div style="margin-top:0.5rem;color:#cbd5e1;">${esc(a.answer || '')}</div></details>`,
        )
        .join('')}</div>`;
    }
    case 'Carousel': {
      const slides = Array.isArray(p.slides) ? (p.slides as Array<{ src?: string; caption?: string }>) : [];
      return `<div class="wpc-carousel" style="display:flex;gap:1rem;overflow-x:auto;scroll-snap-type:x mandatory;margin:0 0 1rem;">${slides
        .map(
          (s) =>
            `<figure style="flex:0 0 80%;scroll-snap-align:start;margin:0;"><img src="${esc(s.src || '')}" alt="${esc(s.caption || '')}" style="width:100%;border-radius:8px;" loading="lazy" /></figure>`,
        )
        .join('')}</div>`;
    }
    case 'PricingTable':
      return `<div class="wpc-pricing" style="border:1px solid #4f46e5;border-radius:12px;padding:1.5rem;margin:0 0 1rem;"><div style="font-size:1.125rem;font-weight:700;">${esc(p.planName || 'Pro Plan')}</div><div style="font-size:2rem;font-weight:800;margin:0.5rem 0;">${esc(p.price || '$29/mo')}</div><p style="color:#94a3b8;">${esc(p.features || '')}</p><a href="${esc(p.ctaHref || '#')}" style="display:inline-block;margin-top:0.75rem;padding:0.6rem 1.2rem;border-radius:8px;background:#4f46e5;color:#fff;text-decoration:none;">${esc(p.ctaLabel || 'Get Started')}</a></div>`;
    case 'Testimonial':
      return `<blockquote class="wpc-testimonial" style="border-left:4px solid #4f46e5;padding:0.75rem 1rem;margin:0 0 1rem;background:#0f172a;border-radius:0 8px 8px 0;"><p style="margin:0 0 0.5rem;font-style:italic;">"${esc(p.quote || 'Great product!')}"</p><footer style="font-size:0.875rem;color:#94a3b8;">— ${esc(p.author || 'Customer')}</footer></blockquote>`;
    case 'EmbedHtml':
      return `<div class="wpc-embed" style="margin:0 0 1rem;">${String(p.html || '')}</div>`;
    case 'PostGrid': {
      const limit = Number(p.limit || 6);
      const posts = (ctx.posts ?? []).slice(0, limit);
      if (posts.length === 0) {
        return `<div class="wpc-post-grid" style="margin:0 0 1rem;color:#94a3b8;">No posts published yet.</div>`;
      }
      return `<div class="wpc-post-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:1rem;margin:0 0 1rem;">${posts
        .map(
          (post) =>
            `<article style="border:1px solid #1e293b;border-radius:10px;padding:1rem;background:#0f172a;"><h3 style="margin:0 0 0.5rem;"><a href="/${esc(post.slug)}" style="color:#e2e8f0;text-decoration:none;">${esc(post.title)}</a></h3>${post.excerpt ? `<p style="margin:0;color:#94a3b8;font-size:0.875rem;">${esc(post.excerpt)}</p>` : ''}</article>`,
        )
        .join('')}</div>`;
    }
    case 'FormEmbed':
      return `<div class="wpc-form-embed" data-form-id="${esc(p.formId || 'contact')}" style="border:1px dashed #334155;border-radius:8px;padding:1rem;margin:0 0 1rem;">Form Embed: <code>${esc(p.formId || 'contact')}</code></div>`;
    case 'ProductGrid':
      return `<div class="wpc-product-grid" data-category="${esc(p.category || 'all')}" style="border:1px dashed #334155;border-radius:8px;padding:1rem;margin:0 0 1rem;">Product Grid (limit: ${Number(p.limit || 4)})</div>`;
    default:
      return '';
  }
}

/**
 * Zero-JS SSR HTML renderer for Puck Page Builder JSON AST.
 */
export function renderBuilderToHtml(
  data: BuilderData | string | null | undefined,
  ctx: BuilderRenderContext = {},
): string {
  if (!data) return '';
  const parsed: BuilderData =
    typeof data === 'string' ? (JSON.parse(data) as BuilderData) : data;
  const maxWidth = parsed.root?.props?.globalStyles?.maxWidth || '1140px';
  const fontFamily =
    parsed.root?.props?.globalStyles?.fontFamily ||
    'system-ui, -apple-system, sans-serif';
  const inner = renderZone(parsed.content, ctx);
  return `<div class="wpc-builder-root" style="max-width:${esc(maxWidth)};margin:0 auto;font-family:${esc(fontFamily)};">${inner}</div>`;
}
