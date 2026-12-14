export function buildOrganizationSchema(params: {
  name: string;
  url: string;
  logoUrl?: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: params.name,
    url: params.url,
    ...(params.logoUrl ? { logo: params.logoUrl } : {}),
  };
}

export function buildWebSiteSchema(params: {
  name: string;
  url: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: params.name,
    url: params.url,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${params.url.replace(/\/$/, '')}/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildArticleSchema(params: {
  headline: string;
  description?: string;
  url: string;
  datePublished?: string;
  dateModified?: string;
  authorName?: string;
  imageUrl?: string;
  publisherName: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: params.headline,
    ...(params.description ? { description: params.description } : {}),
    mainEntityOfPage: params.url,
    ...(params.datePublished ? { datePublished: params.datePublished } : {}),
    ...(params.dateModified ? { dateModified: params.dateModified } : {}),
    ...(params.imageUrl ? { image: [params.imageUrl] } : {}),
    author: {
      '@type': 'Person',
      name: params.authorName || 'Admin',
    },
    publisher: {
      '@type': 'Organization',
      name: params.publisherName,
    },
  };
}

export function buildProductSchema(params: {
  name: string;
  description?: string;
  sku?: string;
  priceCents: number;
  currency?: string;
  inStock?: boolean;
  imageUrl?: string;
  url: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: params.name,
    ...(params.description ? { description: params.description } : {}),
    ...(params.sku ? { sku: params.sku } : {}),
    ...(params.imageUrl ? { image: [params.imageUrl] } : {}),
    offers: {
      '@type': 'Offer',
      url: params.url,
      priceCurrency: params.currency ?? 'USD',
      price: (params.priceCents / 100).toFixed(2),
      availability:
        params.inStock !== false
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
    },
  };
}

export function buildBreadcrumbSchema(items: Array<{ name: string; url: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function buildFaqSchema(items: Array<{ question: string; answer: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}
