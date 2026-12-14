export interface CfImageOptions {
  width?: number;
  height?: number;
  quality?: number;
  format?: 'auto' | 'webp' | 'avif';
  fit?: 'scale-down' | 'contain' | 'cover' | 'crop' | 'pad';
}

/**
 * Generates a Cloudflare Images (/cdn-cgi/image) transformation URL.
 */
export function buildCfImageUrl(src: string, opts: CfImageOptions = {}): string {
  const params: string[] = [`format=${opts.format ?? 'auto'}`];
  if (opts.width) params.push(`width=${opts.width}`);
  if (opts.height) params.push(`height=${opts.height}`);
  if (opts.quality) params.push(`quality=${opts.quality}`);
  if (opts.fit) params.push(`fit=${opts.fit}`);
  const cleanSrc = src.startsWith('/') ? src : `/${src}`;
  return `/cdn-cgi/image/${params.join(',')}${cleanSrc}`;
}
