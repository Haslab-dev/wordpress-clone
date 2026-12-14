/**
 * Recursively replaces all occurrences of `sourceDomain` with `targetDomain`
 * across strings, arrays, and nested JSON objects (including Puck builderJson).
 */
export function deepReplaceDomain<T>(
  value: T,
  sourceDomain: string,
  targetDomain: string,
): T {
  const src = sourceDomain.trim().replace(/\/$/, '');
  const dst = targetDomain.trim().replace(/\/$/, '');
  if (!src || !dst || src === dst) return value;

  if (typeof value === 'string') {
    return value.split(src).join(dst) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepReplaceDomain(item, src, dst)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = deepReplaceDomain(v, src, dst);
    }
    return out as T;
  }
  return value;
}
