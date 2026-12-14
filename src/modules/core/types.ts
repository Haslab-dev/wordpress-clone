export type ContentStatus = 'draft' | 'pending' | 'published' | 'scheduled' | 'trash';
export type EditorMode = 'classic' | 'block' | 'builder';
export type PermalinkStructure =
  | '/%postname%/'
  | '/%year%/%month%/%postname%/'
  | '/blog/%postname%/';

export interface MenuItemNode {
  id: string;
  label: string;
  url: string;
  target?: '_self' | '_blank';
  children?: MenuItemNode[];
}

export interface CustomFieldDef {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'boolean' | 'url' | 'image';
  required?: boolean;
}

export interface PluginManifest {
  id: string;
  name: string;
  description: string;
  version: string;
  enabled: boolean;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function formatPermalink(
  slug: string,
  publishedAt?: number | null,
  structure: PermalinkStructure = '/%postname%/',
  type = 'post',
): string {
  if (type === 'page') {
    return `/${slug}`;
  }
  const date = publishedAt ? new Date(publishedAt) : new Date();
  const year = String(date.getUTCFullYear());
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const path = structure
    .replace('%postname%', slug)
    .replace('%year%', year)
    .replace('%month%', month)
    .replace(/\/+$/, '');
  return path.startsWith('/') ? path : `/${path}`;
}
