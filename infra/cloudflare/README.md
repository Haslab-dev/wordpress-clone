# Cloudflare Infrastructure Provisioning

1. Authenticate with Cloudflare:
   ```bash
   wrangler login
   ```
2. Provision D1, R2, KV, and Queues:
   ```bash
   chmod +x infra/cloudflare/provision.sh
   ./infra/cloudflare/provision.sh
   ```
3. Update `database_id` and `kv_namespaces[0].id` in `apps/api/wrangler.jsonc` (see `wrangler.api.template.jsonc`).
4. Set secrets for production:
   ```bash
   cd apps/api
   wrangler secret put JWT_SECRET
   wrangler secret put TURNSTILE_SECRET
   ```
5. Apply D1 migrations:
   ```bash
   bun run db:migrate:local
   wrangler d1 migrations apply DB --remote --cwd apps/api
   ```
