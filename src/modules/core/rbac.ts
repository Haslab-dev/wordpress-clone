export type Role =
  | 'administrator'
  | 'editor'
  | 'author'
  | 'contributor'
  | 'subscriber';

export type Capability =
  | 'manage_options'
  | 'manage_users'
  | 'manage_plugins'
  | 'manage_menus'
  | 'manage_categories'
  | 'manage_seo'
  | 'manage_redirects'
  | 'moderate_comments'
  | 'edit_others_posts'
  | 'delete_others_posts'
  | 'publish_posts'
  | 'edit_posts'
  | 'delete_posts'
  | 'upload_files'
  | 'read';

const ROLE_CAPABILITIES: Record<Role, ReadonlySet<Capability>> = {
  administrator: new Set<Capability>([
    'manage_options',
    'manage_users',
    'manage_plugins',
    'manage_menus',
    'manage_categories',
    'manage_seo',
    'manage_redirects',
    'moderate_comments',
    'edit_others_posts',
    'delete_others_posts',
    'publish_posts',
    'edit_posts',
    'delete_posts',
    'upload_files',
    'read',
  ]),
  editor: new Set<Capability>([
    'manage_menus',
    'manage_categories',
    'manage_seo',
    'manage_redirects',
    'moderate_comments',
    'edit_others_posts',
    'delete_others_posts',
    'publish_posts',
    'edit_posts',
    'delete_posts',
    'upload_files',
    'read',
  ]),
  author: new Set<Capability>([
    'publish_posts',
    'edit_posts',
    'delete_posts',
    'upload_files',
    'read',
  ]),
  contributor: new Set<Capability>(['edit_posts', 'delete_posts', 'read']),
  subscriber: new Set<Capability>(['read']),
};

export function hasCapability(role: Role, capability: Capability): boolean {
  return ROLE_CAPABILITIES[role]?.has(capability) ?? false;
}

export function getCapabilitiesForRole(role: Role): Capability[] {
  return Array.from(ROLE_CAPABILITIES[role] ?? []);
}
