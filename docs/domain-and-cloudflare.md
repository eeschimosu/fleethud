# Domain & Cloudflare Workers Deployment

## 1. Architecture
The marketing site, interactive HUD workbench, Cloud Sync Console, OpenAPI 3.1 contract, and Streamable HTTP MCP server (`web/`) are built with **Astro 5 + React 19 + Tailwind v4** and run on **Cloudflare Workers Static Assets** backed by **Cloudflare D1** (`web/wrangler.jsonc`).

- **Live Preview:** [`https://fleethud.iglustar.io`](https://fleethud.iglustar.io) (legacy alias `fleethud.ichim.me` also routed)
- **Env-Driven Origin:** Set `SITE_URL` at build time and `APP_URL` in Worker vars to target any custom domain (for example `https://fleethud.app` or your own self-hosted domain).

| Route | Runtime | Purpose |
|---|---|---|
| `/` | Static CDN asset | Landing page + interactive FleetHUD workbench |
| `/install.sh` | Static CDN asset (`web/public/install.sh`) | Read-only `fleethud-agent` quick installer |
| `/console` | Cloudflare Worker + D1 | Better Auth + Passkey + Magic Link Cloud Sync Console |
| `/api/health` | Cloudflare Worker + D1 | Public liveness + D1 probe (`200 OK`) |
| `/api/fleet/*` | Cloudflare Worker + D1 | Authenticated tenant-isolated hosts, alert rules, Keychain tokens, and snapshots |
| `/openapi.json`, `/api/openapi.json` | Static CDN asset | OpenAPI 3.1 contract |
| `/mcp`, `/.well-known/mcp.json` | Cloudflare Worker | Streamable HTTP MCP JSON-RPC 2.0 server |

## 2. Caching & Security Headers
Configured via `web/public/_headers` and `web/src/middleware.ts`:
- Immutable hashed assets (`/_astro/*`): `Cache-Control: public, max-age=31536000, immutable`
- Public HTML & discovery files: `Cache-Control: public, max-age=300, s-maxage=3600, stale-while-revalidate=86400`
- Auth, fleet APIs, `/console`, and `/mcp`: `Cache-Control: no-store, private`
- Security headers: `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`.

## 3. Self-Hosting on Cloudflare Workers + D1
Start from `web/wrangler.example.jsonc`:

```bash
cd web
cp wrangler.example.jsonc wrangler.jsonc
pnpm install

# Create your D1 database and paste the database_id into wrangler.jsonc
pnpm wrangler d1 create fleethud-db

# Apply schema migrations
pnpm wrangler d1 execute fleethud-db --remote --file=./drizzle/0001_init.sql
pnpm wrangler d1 execute fleethud-db --remote --file=./drizzle/0002_phase4_hardening.sql

# Set required Better Auth secret (>= 32 chars)
pnpm wrangler secret put BETTER_AUTH_SECRET

# Optional: configure transactional magic-link email delivery
# pnpm wrangler secret put MAIL_RELAY_URL
# pnpm wrangler secret put MAIL_RELAY_SECRET

# Build & deploy
SITE_URL=https://fleethud.example.com pnpm build
pnpm wrangler deploy
```
