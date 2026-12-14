export const API_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL ?? '';

export function getToken(): string | null {
  return localStorage.getItem('wpclone_token');
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem('wpclone_token', token);
  else localStorage.removeItem('wpclone_token');
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}
