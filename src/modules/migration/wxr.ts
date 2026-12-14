export interface WxrItem {
  title: string;
  slug: string;
  type: 'post' | 'page';
  status: 'published' | 'draft';
  bodyHtml: string;
  excerpt: string;
}

function unwrapCdata(val: string): string {
  const trimmed = val.trim();
  if (trimmed.startsWith('<![CDATA[') && trimmed.endsWith(']]>')) {
    return trimmed.slice(9, -3);
  }
  return trimmed;
}

function extractTag(block: string, tag: string): string {
  const escaped = tag.replace(':', '\\:');
  const re = new RegExp(`<${escaped}[^>]*>([\\s\\S]*?)<\\/${escaped}>`, 'i');
  const match = block.match(re);
  return match?.[1] ? unwrapCdata(match[1]) : '';
}

/**
 * Lightweight WordPress WXR XML parser (Workers-native, zero Node dependencies).
 */
export function parseWxrXml(xml: string): WxrItem[] {
  const items: WxrItem[] = [];
  const itemMatches = xml.matchAll(/<item>([\s\S]*?)<\/item>/gi);

  for (const match of itemMatches) {
    const block = match[1] ?? '';
    const postType = extractTag(block, 'wp:post_type') || 'post';
    if (postType !== 'post' && postType !== 'page') continue;

    const wpStatus = extractTag(block, 'wp:status');
    const title = extractTag(block, 'title') || 'Imported Item';
    const slug = extractTag(block, 'wp:post_name');
    const bodyHtml = extractTag(block, 'content:encoded');
    const excerpt = extractTag(block, 'excerpt:encoded');

    items.push({
      title,
      slug,
      type: postType,
      status: wpStatus === 'publish' ? 'published' : 'draft',
      bodyHtml,
      excerpt,
    });
  }

  return items;
}
