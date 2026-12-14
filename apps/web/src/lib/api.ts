import type { Env } from '@wpclone/cf';

export async function apiFetch(
  env: Env | undefined,
  path: string,
  init?: RequestInit,
): Promise<Response | null> {
  const apiUrl = env?.API_URL ?? 'http://localhost:8787';
  if (env?.API_SERVICE && env.ENVIRONMENT !== 'development') {
    try {
      return await env.API_SERVICE.fetch(`https://api.internal${path}`, init);
    } catch {
      // Fallback to HTTP fetch if service binding is unavailable
    }
  }
  try {
    return await fetch(`${apiUrl}${path}`, init);
  } catch {
    return null;
  }
}

export async function apiJson<T>(env: Env | undefined, path: string): Promise<T | null> {
  const res = await apiFetch(env, path);
  if (!res || !res.ok) return null;
  return (await res.json()) as T;
}
