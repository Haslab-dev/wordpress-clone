#!/usr/bin/env bash
set -euo pipefail

# Cloudflare Resource Provisioning Script for WordPress Clone
# Requires: wrangler login (authenticated Cloudflare account)

echo "==> Creating D1 database: wpclone-db"
wrangler d1 create wpclone-db || true

echo "==> Creating R2 bucket: wpclone-media"
wrangler r2 bucket create wpclone-media || true

echo "==> Creating KV namespace: wpclone-kv"
wrangler kv namespace create KV || true

echo "==> Creating Queue: wpclone-mail"
wrangler queues create wpclone-mail || true

echo ""
echo "Done! Copy the generated database_id and kv namespace id into apps/api/wrangler.jsonc."
echo "Then apply migrations with:"
echo "  bun --filter @wpclone/api db:migrate:local"
echo "  wrangler d1 migrations apply DB --remote --cwd apps/api"
