import type { D1Database } from '@cloudflare/workers-types';
import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema';

export * from './schema';
export { sql, eq, and, or, desc, asc, lte, isNull, inArray } from 'drizzle-orm';

export type Database = ReturnType<typeof createDb>;

/**
 * Creates a typed Drizzle ORM client bound to a Cloudflare D1 database.
 */
export function createDb(d1: D1Database) {
  return drizzle(d1, { schema });
}
