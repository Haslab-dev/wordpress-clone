/// <reference types="@cloudflare/workers-types" />

const BYPASS_PREFIXES = ['/admin', '/api', '/cart', '/checkout', '/my-account'];

/**
 * Determines whether an incoming request should bypass Edge full-page caching.
 */
export function shouldBypassCache(request: Request, url: URL): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return true;
  if (request.headers.has('authorization')) return true;
  if (url.searchParams.has('preview') || url.searchParams.has('nocache')) return true;
  return BYPASS_PREFIXES.some(
    (prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`),
  );
}

function getDefaultCache(): Cache | null {
  try {
    const cacheStorage = (
      globalThis as unknown as { caches?: { default?: Cache } }
    ).caches;
    return cacheStorage?.default ?? null;
  } catch {
    return null;
  }
}

export async function matchEdgeCache(cacheKeyUrl: string): Promise<Response | null> {
  const cache = getDefaultCache();
  if (!cache) return null;
  const matched = await cache.match(new Request(cacheKeyUrl, { method: 'GET' }));
  if (!matched) return null;
  const headers = new Headers(matched.headers);
  headers.set('X-WPClone-Cache', 'HIT');
  return new Response(matched.body, {
    status: matched.status,
    statusText: matched.statusText,
    headers,
  });
}

export async function putEdgeCache(
  cacheKeyUrl: string,
  response: Response,
  ttlSeconds = 300,
): Promise<Response> {
  const headers = new Headers(response.headers);
  headers.set(
    'Cache-Control',
    `public, max-age=${ttlSeconds}, stale-while-revalidate=60`,
  );
  headers.set('X-WPClone-Cache', 'MISS');

  const cacheable = new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });

  const cache = getDefaultCache();
  if (cache && response.status === 200) {
    await cache.put(new Request(cacheKeyUrl, { method: 'GET' }), cacheable.clone());
  }
  return cacheable;
}

export async function purgeEdgeUrls(urls: string[]): Promise<string[]> {
  const cache = getDefaultCache();
  if (!cache) return [];
  const purged: string[] = [];
  for (const url of urls) {
    const deleted = await cache.delete(new Request(url, { method: 'GET' }));
    if (deleted) purged.push(url);
  }
  return purged;
}
