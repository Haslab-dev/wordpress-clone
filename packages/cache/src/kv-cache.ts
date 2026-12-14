/// <reference types="@cloudflare/workers-types" />

export async function kvGetJson<T>(kv: KVNamespace, key: string): Promise<T | null> {
  const raw = await kv.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function kvSetJson<T>(
  kv: KVNamespace,
  key: string,
  value: T,
  ttlSeconds = 3600,
): Promise<void> {
  await kv.put(key, JSON.stringify(value), { expirationTtl: ttlSeconds });
}

export async function getCacheEpoch(kv: KVNamespace, siteId: string): Promise<number> {
  const raw = await kv.get(`cache:epoch:${siteId}`);
  const parsed = raw ? Number.parseInt(raw, 10) : 1;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export async function bumpCacheEpoch(kv: KVNamespace, siteId: string): Promise<number> {
  const next = Date.now();
  await kv.put(`cache:epoch:${siteId}`, String(next));
  return next;
}
