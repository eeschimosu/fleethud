import type { APIRoute } from "astro";
import { siteUrl, UPCOMING_DOMAIN } from "../lib/site";

export const prerender = true;

export const GET: APIRoute = () =>
  new Response(
    `# FleetHUD

> Native Swift 6 / SwiftUI macOS menu bar monitor, iOS app (in TestFlight, public link not open yet), WidgetKit companion, and read-only Go host telemetry collector for multi-machine AI coding fleets.

FleetHUD monitors Mac, Linux, and CI nodes in one glanceable instrument: CPU, RAM, swap, disk, failed systemd/launchd daemons, backup freshness, rolling AI subscription quota burn (Claude, Codex, Gemini), and active agent lanes with PR check state and one-tap T3 Code deep links (\`t3code://thread/<id>\`).

## Key Resources
- [FleetHUD Overview & Interactive Cockpit](${siteUrl("/")}): Public marketing page with an interactive demo fleet and WebMCP tools, light by default with a dark theme. (Upcoming canonical domain: \`${UPCOMING_DOMAIN}\`.)
- [FleetHUD Cloud Sync Console](${siteUrl("/console")}): Better Auth + Passkey + Magic Link workspace backed by Cloudflare D1 for syncing hosts, alert rules, and SHA-256 Apple Keychain Bearer tokens.
- [Privacy Policy](${siteUrl("/privacy")}): Zero third-party tracking, local-first Darwin and Go telemetry, and minimal opt-in Cloud Console retention.
- [OpenAPI 3.1 Specification](${siteUrl("/openapi.json")}): Machine-readable API contract (also mirrored at \`${siteUrl("/api/openapi.json")}\`).
- [MCP Discovery Manifest](${siteUrl("/.well-known/mcp.json")}): Streamable HTTP MCP server capabilities and tool registry.
- [Streamable HTTP MCP Endpoint](${siteUrl("/mcp")}): JSON-RPC 2.0 endpoint (\`initialize\`, \`ping\`, \`tools/list\`, \`tools/call\`).
- [Read-Only Go Collector Install Script](${siteUrl("/install.sh")}): Zero-dependency \`fleethud-agent\` binary exposing GET-only telemetry endpoints (\`GET /v1/health\`, \`GET /v1/host\`).

## Public vs Authenticated Endpoints
- Public (rate-limited): \`/\`, \`/api/health\`, \`/openapi.json\`, \`/api/openapi.json\`, \`/llms.txt\`, \`/.well-known/mcp.json\`, and \`POST /mcp\` demo/schema tools (\`inspect_demo_cluster\`, \`simulate_host_alert\`, \`list_alert_rule_schema\`).
- Strictly Authenticated (\`HTTP 401\` without valid session cookie or \`Authorization: Bearer fh_live_...\`): \`/api/fleet/hosts\`, \`/api/fleet/rules\`, \`/api/fleet/tokens\`, \`/api/fleet/snapshot\`, and MCP tool \`get_fleet_snapshot\`.

## Security & Architecture
- Read-only telemetry by construction: no remote shell execution, no root privileges required, no hardcoded secrets.
- Apple Keychain token storage (\`Security.framework\`) on macOS & iOS; SHA-256 hashed Bearer tokens in Cloudflare D1.
- Strict tenant isolation on every cloud query (\`WHERE user_id = ?\`).
`,
    {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      },
    },
  );
