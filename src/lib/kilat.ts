import KilatJS, { KilatContext, type SetCookieOptions } from 'kilatjs/edge';
import type { Env } from '../env';

export type AppContext = KilatContext<Record<string, string>, any, Env>;
export type NextFn = () => Promise<Response>;

export function createRouter(): KilatJS<Env> {
  return new KilatJS<Env>();
}

export function getCookie(c: AppContext, name: string): string | undefined {
  return c.cookie(name);
}

export function setCookie(
  c: AppContext,
  name: string,
  value: string,
  opts: SetCookieOptions = {},
): void {
  c.setCookie(name, value, opts);
}

export function renderHtml(
  c: AppContext,
  node: string | { toString(): string },
  status = 200,
): Response {
  return c.html(typeof node === 'string' ? node : node.toString(), status);
}
