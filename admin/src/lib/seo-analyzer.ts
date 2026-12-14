export interface SeoCheck {
  id: string;
  label: string;
  status: 'good' | 'ok' | 'bad';
  detail: string;
}

export interface SeoAnalysisInput {
  title: string;
  metaDescription: string;
  focusKeyword: string;
  slug: string;
  bodyHtml: string;
}

export interface SeoAnalysisResult {
  score: number;
  readabilityScore: number;
  checks: SeoCheck[];
  readabilityChecks: SeoCheck[];
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Real-time Yoast-style SEO & Readability analyzer.
 */
export function analyzeSeo(input: SeoAnalysisInput): SeoAnalysisResult {
  const kw = input.focusKeyword.trim().toLowerCase();
  const plainText = stripHtml(input.bodyHtml);
  const words = plainText ? plainText.split(/\s+/) : [];
  const wordCount = words.length;
  const checks: SeoCheck[] = [];

  if (!kw) {
    checks.push({
      id: 'keyword-set',
      label: 'Focus keyword',
      status: 'bad',
      detail: 'No focus keyword set.',
    });
  } else {
    const inTitle = input.title.toLowerCase().includes(kw);
    checks.push({
      id: 'keyword-title',
      label: 'Keyword in title',
      status: inTitle ? 'good' : 'bad',
      detail: inTitle
        ? 'Focus keyword appears in the SEO title.'
        : 'Add the focus keyword to the title.',
    });

    const inDesc = input.metaDescription.toLowerCase().includes(kw);
    checks.push({
      id: 'keyword-desc',
      label: 'Keyword in meta description',
      status: inDesc ? 'good' : 'ok',
      detail: inDesc
        ? 'Focus keyword appears in the meta description.'
        : 'Include the focus keyword in the meta description.',
    });

    const inSlug = input.slug.toLowerCase().includes(kw.replace(/\s+/g, '-'));
    checks.push({
      id: 'keyword-slug',
      label: 'Keyword in URL slug',
      status: inSlug ? 'good' : 'ok',
      detail: inSlug ? 'Focus keyword appears in the slug.' : 'Consider adding the keyword to the URL slug.',
    });

    const matches = plainText.toLowerCase().split(kw).length - 1;
    const density = wordCount > 0 ? (matches / wordCount) * 100 : 0;
    checks.push({
      id: 'keyword-density',
      label: 'Keyword density',
      status: density >= 0.5 && density <= 2.5 ? 'good' : matches > 0 ? 'ok' : 'bad',
      detail: `Found ${matches} time(s) (${density.toFixed(1)}% density).`,
    });
  }

  const titleLen = input.title.trim().length;
  checks.push({
    id: 'title-length',
    label: 'SEO title length',
    status: titleLen >= 30 && titleLen <= 60 ? 'good' : titleLen > 0 ? 'ok' : 'bad',
    detail: `${titleLen} characters (recommended 30–60).`,
  });

  const descLen = input.metaDescription.trim().length;
  checks.push({
    id: 'desc-length',
    label: 'Meta description length',
    status: descLen >= 120 && descLen <= 160 ? 'good' : descLen > 0 ? 'ok' : 'bad',
    detail: `${descLen} characters (recommended 120–160).`,
  });

  const hasImages = /<img\b/i.test(input.bodyHtml);
  const missingAlt = /<img(?![^>]*\balt=['"][^'"]+['"])[^>]*>/i.test(input.bodyHtml);
  checks.push({
    id: 'image-alt',
    label: 'Image alt attributes',
    status: !hasImages ? 'ok' : missingAlt ? 'bad' : 'good',
    detail: !hasImages
      ? 'No images found in content.'
      : missingAlt
        ? 'Some images are missing alt text.'
        : 'All images have alt attributes.',
  });

  // Readability checks
  const sentences = plainText.split(/[.!?]+/).filter((s) => s.trim().length > 0);
  const avgSentenceLen = sentences.length > 0 ? wordCount / sentences.length : 0;
  const hasSubheadings = /<h[23]\b/i.test(input.bodyHtml);

  const readabilityChecks: SeoCheck[] = [
    {
      id: 'word-count',
      label: 'Content length',
      status: wordCount >= 300 ? 'good' : wordCount >= 100 ? 'ok' : 'bad',
      detail: `${wordCount} words (recommended 300+).`,
    },
    {
      id: 'sentence-length',
      label: 'Sentence length',
      status: avgSentenceLen <= 20 ? 'good' : avgSentenceLen <= 28 ? 'ok' : 'bad',
      detail: `Average ${avgSentenceLen.toFixed(1)} words per sentence.`,
    },
    {
      id: 'subheadings',
      label: 'Subheading distribution',
      status: hasSubheadings ? 'good' : wordCount < 250 ? 'ok' : 'bad',
      detail: hasSubheadings ? 'H2/H3 subheadings present.' : 'Add H2/H3 subheadings to break up text.',
    },
  ];

  const scoreChecks = (items: SeoCheck[]) => {
    if (items.length === 0) return 0;
    const total = items.reduce(
      (acc, c) => acc + (c.status === 'good' ? 100 : c.status === 'ok' ? 60 : 15),
      0,
    );
    return Math.round(total / items.length);
  };

  return {
    score: scoreChecks(checks),
    readabilityScore: scoreChecks(readabilityChecks),
    checks,
    readabilityChecks,
  };
}
