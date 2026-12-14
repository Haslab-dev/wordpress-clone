import { defineMiddleware } from 'astro:middleware';
import { matchEdgeCache, putEdgeCache, shouldBypassCache } from '@wpclone/cache';
import { apiJson } from './lib/api';

async function proxyResponse(res: Response): Promise<Response> {
  const headers = new Headers(res.headers);
  headers.delete('content-encoding');
  headers.delete('content-length');
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname, search } = context.url;
  const env = context.locals.runtime?.env;

  const isApi =
    pathname.startsWith('/api/') ||
    pathname === '/sitemap.xml' ||
    pathname === '/robots.txt';

  const getForwardInit = async (): Promise<RequestInit> => {
    const method = context.request.method;
    const headers = new Headers(context.request.headers);
    headers.delete('host');
    headers.delete('accept-encoding');
    const body =
      method === 'GET' || method === 'HEAD'
        ? undefined
        : await context.request.arrayBuffer();
    return {
      method,
      headers,
      body,
    };
  };

  if (isApi) {
    const apiUrl = env?.API_URL ?? 'http://localhost:8787';
    const targetUrl = `${apiUrl}${pathname}${search}`;
    const reqInit = await getForwardInit();

    if (env?.API_SERVICE && env.ENVIRONMENT !== 'development') {
      try {
        return proxyResponse(
          await env.API_SERVICE.fetch(`https://api.internal${pathname}${search}`, reqInit),
        );
      } catch {
        // Fallback to HTTP fetch when service binding is not running in the same miniflare
      }
    }
    return proxyResponse(await fetch(targetUrl, reqInit));
  }

  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    if (pathname === '/admin') {
      return context.redirect('/admin/', 302);
    }

    const adminUrl = env?.ADMIN_URL ?? 'http://localhost:5173';
    const targetUrl = `${adminUrl}${pathname}${search}`;
    const reqInit = await getForwardInit();

    if (env?.ADMIN_SERVICE && env.ENVIRONMENT !== 'development') {
      try {
        return proxyResponse(
          await env.ADMIN_SERVICE.fetch(`https://admin.internal${pathname}${search}`, reqInit),
        );
      } catch {
        // Fallback to HTTP fetch in local dev
      }
    }
    return proxyResponse(await fetch(targetUrl, reqInit));
  }

  // LiteSpeed-style Edge Full-Page Caching for public SSR routes
  if (shouldBypassCache(context.request, context.url)) {
    const res = await next();
    const headers = new Headers(res.headers);
    headers.set('X-WPClone-Cache', 'BYPASS');
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  }

  const cacheStatus = await apiJson<{ epoch: number }>(env, '/api/cache/status');
  const epoch = cacheStatus?.epoch ?? 1;
  const cacheKeyUrl = `${context.url.origin}${pathname}${search}${search ? '&' : '?'}_wpc_v=${epoch}`;

  const cached = await matchEdgeCache(cacheKeyUrl);
  if (cached) {
    return cached;
  }

  const response = await next();
  return putEdgeCache(cacheKeyUrl, response, 300);
});
