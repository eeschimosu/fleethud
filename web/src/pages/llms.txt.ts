import type { APIRoute } from "astro";
import { siteUrl } from "../lib/site";

export const prerender = true;

export const GET: APIRoute = () =>
  new Response(
    `# FleetHUD

> Native Swift 6 / SwiftUI macOS menu bar monitor, iOS app (in TestFlight, public link not open yet), WidgetKit companion, and read-only Go host telemetry collector for multi-machine AI coding fleets.

FleetHUD monitors Mac, Linux, and CI nodes in one glanceable instrument: CPU, RAM, swap, disk, failed systemd daemons on Linux, backup freshness, AI quota windows (Claude from Claude Code's status line, Codex from its session files, any other provider from a JSON file you write), and active agent lanes with PR check state and one-tap T3 Code deep links (\`t3code://thread/<id>\`).

## Key Resources
- [FleetHUD Overview & Interactive Cockpit](${siteUrl("/")}): Public page with an interactive demo fleet and WebMCP tools, light by default with a dark theme.
- [Fleet Playground and Setup Generator](${siteUrl("/#playground")}): Build a simulated fleet, break it, then copy the Homebrew, Nix or SSH commands for the same machines. Agents get the same output from the MCP tool \`generate_fleet_setup\`.
- [Source Code (MIT)](https://github.com/eeschimosu/fleethud): Apps, collector, site, Homebrew formula, Nix flake and SSH installer.
- [FleetHUD Cloud Sync Console](${siteUrl("/console")}): Better Auth + Passkey + Magic Link workspace backed by Cloudflare D1 for syncing hosts, alert rules, and SHA-256 Apple Keychain Bearer tokens.
- [Privacy Policy](${siteUrl("/privacy")}): Zero third-party tracking, local-first Darwin and Go telemetry, and minimal opt-in Cloud Console retention.
- [Terms of Use](${siteUrl("/terms")}): MIT License for the software, plus the rules for the optional hosted Cloud Console.
- [OpenAPI 3.1 Specification](${siteUrl("/openapi.json")}): Machine-readable API contract (also mirrored at \`${siteUrl("/api/openapi.json")}\`).
- [MCP Discovery Manifest](${siteUrl("/.well-known/mcp.json")}): Streamable HTTP MCP server capabilities and tool registry.
- [Streamable HTTP MCP Endpoint](${siteUrl("/mcp")}): JSON-RPC 2.0 endpoint (\`initialize\`, \`ping\`, \`tools/list\`, \`tools/call\`).
- [Read-Only Go Collector Install Script](${siteUrl("/install.sh")}): Builds the zero-dependency \`fleethud-agent\`, which answers only \`GET /v1/health\`, \`/v1/host\`, \`/v1/activity\` (quotas and lanes) and \`/v1/fleet\` (this machine plus the peers in its fleet file).

## Public vs Authenticated Endpoints
- Public (rate-limited): \`/\`, \`/api/health\`, \`/openapi.json\`, \`/api/openapi.json\`, \`/llms.txt\`, \`/.well-known/mcp.json\`, and \`POST /mcp\` demo/schema tools (\`inspect_demo_cluster\`, \`simulate_host_alert\`, \`list_alert_rule_schema\`, \`generate_fleet_setup\`).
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
