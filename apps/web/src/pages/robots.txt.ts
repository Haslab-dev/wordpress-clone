import type { APIRoute } from 'astro';
import { apiFetch } from '../lib/api';

export const GET: APIRoute = async ({ locals }) => {
  const res = await apiFetch(locals.runtime?.env, '/robots.txt');
  if (!res || !res.ok) {
    return new Response('User-agent: *\nAllow: /\n', {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  return new Response(await res.text(), {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
};
