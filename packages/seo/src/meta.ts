export interface TitleTemplateParams {
  title: string;
  siteName: string;
  sep?: string;
}

export function renderTitleTemplate(
  template: string | undefined,
  params: TitleTemplateParams,
): string {
  const tpl = template?.trim() || '%%title%% %%sep%% %%sitename%%';
  return tpl
    .replace(/%%title%%/g, params.title)
    .replace(/%%sitename%%/g, params.siteName)
    .replace(/%%sep%%/g, params.sep ?? '—')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SeoMetaInput {
  title: string;
  siteName: string;
  titleTemplate?: string;
  description?: string;
  canonicalUrl?: string;
  robots?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImageUrl?: string;
  twitterCard?: string;
}

export interface SeoMetaOutput {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  ogTitle: string;
  ogDescription: string;
  ogImageUrl?: string;
  twitterCard: string;
}

export function buildSeoMeta(input: SeoMetaInput): SeoMetaOutput {
  const title = renderTitleTemplate(input.titleTemplate, {
    title: input.title,
    siteName: input.siteName,
  });
  const description = input.description ?? '';
  return {
    title,
    description,
    canonicalUrl: input.canonicalUrl ?? '',
    robots: input.robots || 'index,follow',
    ogTitle: input.ogTitle || title,
    ogDescription: input.ogDescription || description,
    ogImageUrl: input.ogImageUrl,
    twitterCard: input.twitterCard || 'summary_large_image',
  };
}
