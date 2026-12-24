import type { APIRoute } from "astro";
import { siteUrl } from "../../lib/site";

export const prerender = true;

export const MCP_MANIFEST = {
  name: "fleethud-mcp",
  title: "FleetHUD Telemetry MCP Server",
  version: "1.0.0",
  protocolVersion: "2025-03-26",
  transport: "streamable-http",
  endpoint: siteUrl("/mcp"),
  openapi: siteUrl("/openapi.json"),
  llms: siteUrl("/llms.txt"),
  authentication: {
    publicTools: [
      "inspect_demo_cluster",
      "simulate_host_alert",
      "list_alert_rule_schema",
      "generate_fleet_setup",
    ],
    authenticatedTools: ["get_fleet_snapshot"],
    schemes: ["Bearer fh_live_<token>", "Better Auth session cookie"],
  },
};

export const GET: APIRoute = () =>
  new Response(JSON.stringify(MCP_MANIFEST, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
