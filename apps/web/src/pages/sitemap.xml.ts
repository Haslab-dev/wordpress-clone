import type { APIRoute } from 'astro';
import { apiFetch } from '../lib/api';

export const GET: APIRoute = async ({ locals }) => {
  const res = await apiFetch(locals.runtime?.env, '/sitemap.xml');
  if (!res || !res.ok) {
    return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>', {
      headers: { 'content-type': 'application/xml; charset=utf-8' },
    });
  }
  return new Response(await res.text(), {
    headers: { 'content-type': 'application/xml; charset=utf-8' },
  });
};
