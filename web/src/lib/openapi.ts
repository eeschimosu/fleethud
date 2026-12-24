import { SITE_URL } from "./site";

export const OPENAPI_SPEC = {
  openapi: "3.1.0",
  info: {
    title: "FleetHUD Cloud Sync & Telemetry API",
    version: "1.0.0",
    summary:
      "Read-only fleet telemetry snapshots, host registry, alert rules, Keychain Bearer tokens, and Streamable HTTP MCP.",
    description:
      "API for FleetHUD — native Swift 6 macOS menu bar & iOS monitor for multi-machine AI coding fleets. Public discovery, health, and demo MCP tools are open; all tenant fleet endpoints strictly require Better Auth session cookies or SHA-256 Bearer tokens.",
    contact: {
      name: "FleetHUD",
      url: "https://github.com/eeschimosu/fleethud",
    },
  },
  servers: [
    {
      url: SITE_URL,
      description: "Production Cloudflare Workers edge",
    },
  ],
  components: {
    securitySchemes: {
      sessionCookie: {
        type: "apiKey",
        in: "cookie",
        name: "better-auth.session_token",
        description: "Better Auth HTTP-only session cookie issued by /api/auth/*",
      },
      bearerToken: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "fh_live_<48-hex>",
        description:
          "Personal Keychain Bearer token minted in /console and hashed with SHA-256 in D1.",
      },
    },
    schemas: {
      HealthResponse: {
        type: "object",
        required: ["ok", "service", "d1", "timestamp"],
        properties: {
          ok: { type: "boolean" },
          service: { type: "string", const: "fleethud" },
          d1: { type: "boolean" },
          timestamp: { type: "string", format: "date-time" },
        },
      },
      ErrorResponse: {
        type: "object",
        required: ["error"],
        properties: {
          error: { type: "string" },
        },
      },
      FleetHost: {
        type: "object",
        required: ["id", "name", "role", "os", "arch", "endpointUrl", "reachability"],
        properties: {
          id: { type: "string" },
          name: { type: "string", minLength: 2, maxLength: 64 },
          role: { type: "string", maxLength: 48 },
          os: { type: "string", maxLength: 48 },
          arch: { type: "string", maxLength: 24 },
          endpointUrl: { type: "string", format: "uri" },
          reachability: { type: "string", enum: ["online", "degraded", "offline"] },
          cpuPercent: { type: "number" },
          ramPercent: { type: "number" },
          diskPercent: { type: "number" },
          backupState: { type: "string", enum: ["fresh", "stale", "failed", "unknown"] },
        },
      },
      AlertRule: {
        type: "object",
        required: ["id", "name", "metric", "thresholdPercent", "severity", "enabled"],
        properties: {
          id: { type: "string" },
          name: { type: "string", minLength: 2, maxLength: 80 },
          metric: { type: "string", enum: ["cpu", "ram", "disk", "swap", "quota"] },
          thresholdPercent: { type: "integer", minimum: 10, maximum: 100 },
          severity: { type: "string", enum: ["warning", "critical"] },
          enabled: { type: "boolean" },
        },
      },
      FleetSnapshot: {
        type: "object",
        required: ["schemaVersion", "generatedAt", "sourceName", "hosts", "quotas", "lanes"],
        properties: {
          schemaVersion: { type: "integer", const: 1 },
          generatedAt: { type: "string", format: "date-time" },
          sourceName: { type: "string" },
          hosts: { type: "array", items: { type: "object" } },
          quotas: { type: "array", items: { type: "object" } },
          lanes: { type: "array", items: { type: "object" } },
        },
      },
    },
  },
  paths: {
    "/api/health": {
      get: {
        operationId: "getHealth",
        summary: "Public liveness & D1 readiness check",
        responses: {
          "200": {
            description: "Service and D1 database healthy",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/HealthResponse" } },
            },
          },
          "503": {
            description: "D1 probe failed",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/HealthResponse" } },
            },
          },
        },
      },
    },
    "/api/fleet/hosts": {
      get: {
        operationId: "listHosts",
        summary: "List tenant-registered hosts",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": { description: "Tenant hosts" },
          "401": {
            description: "Authentication required",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
            },
          },
        },
      },
      post: {
        operationId: "createHost",
        summary: "Register a read-only host collector endpoint",
        security: [{ sessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "endpointUrl"],
                properties: {
                  name: { type: "string", minLength: 2, maxLength: 64 },
                  role: { type: "string" },
                  os: { type: "string" },
                  arch: { type: "string" },
                  endpointUrl: { type: "string", format: "uri" },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Host registered" },
          "400": { description: "Validation error" },
          "401": { description: "Authentication required" },
        },
      },
      delete: {
        operationId: "deleteHost",
        summary: "Remove a tenant-owned host by id",
        security: [{ sessionCookie: [] }],
        parameters: [{ name: "id", in: "query", required: true, schema: { type: "string" } }],
        responses: {
          "200": { description: "Host deleted" },
          "401": { description: "Authentication required" },
          "404": { description: "Host not found in caller workspace" },
        },
      },
    },
    "/api/fleet/rules": {
      get: {
        operationId: "listAlertRules",
        summary: "List tenant alert threshold rules",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": { description: "Tenant alert rules" },
          "401": { description: "Authentication required" },
        },
      },
      post: {
        operationId: "createAlertRule",
        summary: "Create a tenant alert rule",
        security: [{ sessionCookie: [] }],
        responses: {
          "201": { description: "Rule created" },
          "400": { description: "Validation error" },
          "401": { description: "Authentication required" },
        },
      },
      patch: {
        operationId: "toggleAlertRule",
        summary: "Enable or pause a tenant alert rule",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": { description: "Rule updated" },
          "401": { description: "Authentication required" },
          "404": { description: "Rule not found" },
        },
      },
      delete: {
        operationId: "deleteAlertRule",
        summary: "Delete a tenant alert rule",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": { description: "Rule deleted" },
          "401": { description: "Authentication required" },
          "404": { description: "Rule not found" },
        },
      },
    },
    "/api/fleet/tokens": {
      get: {
        operationId: "listTokens",
        summary: "List SHA-256 hashed Keychain Bearer tokens (prefixes only)",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": { description: "Token metadata list" },
          "401": { description: "Authentication required" },
        },
      },
      post: {
        operationId: "mintToken",
        summary: "Mint a new Keychain Bearer token (raw secret returned once)",
        security: [{ sessionCookie: [] }],
        responses: {
          "201": { description: "Token minted" },
          "401": { description: "Authentication required" },
        },
      },
      delete: {
        operationId: "revokeToken",
        summary: "Revoke a tenant Bearer token",
        security: [{ sessionCookie: [] }],
        responses: {
          "200": { description: "Token revoked" },
          "401": { description: "Authentication required" },
          "404": { description: "Token not found" },
        },
      },
    },
    "/api/fleet/snapshot": {
      get: {
        operationId: "getFleetSnapshot",
        summary: "Fetch FleetSnapshot v1 JSON for native Swift macOS/iOS Keychain clients",
        security: [{ bearerToken: [] }, { sessionCookie: [] }],
        responses: {
          "200": {
            description: "FleetSnapshot v1 JSON",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/FleetSnapshot" } },
            },
          },
          "401": { description: "Authentication required" },
        },
      },
    },
    "/mcp": {
      post: {
        operationId: "mcpJsonRpc",
        summary: "Streamable HTTP MCP JSON-RPC 2.0 endpoint",
        description:
          "Supports initialize, ping, tools/list, and tools/call. The demo cluster, alert-rule schema and generate_fleet_setup tools work openly; get_fleet_snapshot strictly requires Bearer or session auth (401).",
        responses: {
          "200": { description: "JSON-RPC 2.0 response" },
          "401": { description: "Authentication required for real fleet queries" },
          "429": { description: "Rate limit exceeded" },
        },
      },
    },
    "/.well-known/mcp.json": {
      get: {
        operationId: "getMcpManifest",
        summary: "MCP discovery manifest",
        responses: {
          "200": { description: "MCP server metadata and tool list" },
        },
      },
    },
  },
} as const;
