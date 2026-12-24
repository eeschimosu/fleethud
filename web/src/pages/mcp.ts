import type { APIRoute } from "astro";
import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { FLEET_SCENARIOS, type ScenarioKey } from "../data/fleetFixtures";
import * as schema from "../db/schema";
import {
  buildSetup,
  type ConnectMethod,
  type InstallMethod,
  setupAsText,
} from "../lib/fleet-setup";
import {
  clampAccounts,
  type FleetSpec,
  MACHINE_KINDS,
  MAX_ACCOUNTS,
  MAX_MACHINES,
  parseMachines,
} from "../lib/fleet-spec";
import {
  jsonResponse,
  readJsonObject,
  requireSessionOrBearerUser,
  wholeSecondISO,
} from "../lib/session";
import { siteUrl } from "../lib/site";

export const prerender = false;

const PROTOCOL_VERSION = "2025-03-26";

const MCP_TOOLS = [
  {
    name: "inspect_demo_cluster",
    description:
      "Inspect a FleetHUD demo cluster telemetry snapshot (CPU, RAM, swap, disk, failed units, backups, AI quotas, and active agent lanes).",
    inputSchema: {
      type: "object",
      properties: {
        scenario: {
          type: "string",
          enum: ["healthy", "quota", "offline"],
          description: "Cluster condition preset. Defaults to healthy.",
        },
        hostId: {
          type: "string",
          description: "Optional host id filter (e.g. macbook-m4, worker-01, ci-node, linux-desk).",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "simulate_host_alert",
    description:
      "Evaluate host metrics against FleetHUD alert thresholds to preview triggered warnings and critical alerts.",
    inputSchema: {
      type: "object",
      required: ["hostName"],
      properties: {
        hostName: { type: "string", minLength: 1, maxLength: 64 },
        reachability: { type: "string", enum: ["online", "degraded", "offline"] },
        cpuPercent: { type: "number", minimum: 0, maximum: 100 },
        ramPercent: { type: "number", minimum: 0, maximum: 100 },
        diskPercent: { type: "number", minimum: 0, maximum: 100 },
        swapPercent: { type: "number", minimum: 0, maximum: 100 },
        failedUnits: { type: "array", items: { type: "string" } },
        ramCriticalPercent: { type: "number", minimum: 50, maximum: 100 },
        diskCriticalPercent: { type: "number", minimum: 50, maximum: 100 },
        cpuWarningPercent: { type: "number", minimum: 50, maximum: 100 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "list_alert_rule_schema",
    description:
      "Return the canonical FleetHUD alert rule JSON schema, valid metrics, threshold bounds, and Swift AlertRuleSet defaults.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "generate_fleet_setup",
    description:
      "Turn a list of machines into the exact commands and fleet.json that connect them to FleetHUD through Homebrew, Nix or SSH. Returns text only and runs nothing.",
    inputSchema: {
      type: "object",
      required: ["machines"],
      properties: {
        machines: {
          type: "array",
          minItems: 1,
          maxItems: MAX_MACHINES,
          description: "The first Mac becomes the hub that the app connects to.",
          items: {
            type: "object",
            required: ["kind"],
            properties: {
              kind: { type: "string", enum: MACHINE_KINDS },
              name: { type: "string", maxLength: 32, description: "Its SSH host name." },
            },
            additionalProperties: false,
          },
        },
        method: { type: "string", enum: ["brew", "nix", "ssh"], description: "Defaults to brew." },
        connect: {
          type: "string",
          enum: ["tunnel", "tailscale"],
          description: "How the hub reaches the others. Defaults to an SSH tunnel.",
        },
        tailnet: { type: "string", description: "For Tailscale, e.g. tail1a2b.ts.net." },
        claudeAccounts: { type: "integer", minimum: 0, maximum: MAX_ACCOUNTS },
        codexAccounts: { type: "integer", minimum: 0, maximum: MAX_ACCOUNTS },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_fleet_snapshot",
    description:
      "Fetch the authenticated caller's live tenant-isolated FleetSnapshot v1 JSON from Cloudflare D1. Strictly requires a Better Auth session cookie or Authorization: Bearer fh_live_... token.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
] as const;

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function rpcOk(id: string | number | null | undefined, result: unknown): Response {
  return jsonResponse({ jsonrpc: "2.0", id: id ?? null, result }, 200);
}

function rpcError(
  id: string | number | null | undefined,
  code: number,
  message: string,
  status = 200,
): Response {
  return jsonResponse({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, status);
}

function evaluateSimulatedAlert(args: Record<string, unknown>) {
  const hostName = String(args.hostName || "worker-01").slice(0, 64);
  const reachability = String(args.reachability || "online");
  const cpu = Number(args.cpuPercent ?? 45);
  const ram = Number(args.ramPercent ?? 62);
  const disk = Number(args.diskPercent ?? 51);
  const swap = Number(args.swapPercent ?? 8);
  const failedUnits = Array.isArray(args.failedUnits)
    ? args.failedUnits.map((u) => String(u)).slice(0, 20)
    : [];

  const ramCrit = Number(args.ramCriticalPercent ?? 92);
  const diskCrit = Number(args.diskCriticalPercent ?? 92);
  const cpuWarn = Number(args.cpuWarningPercent ?? 85);

  const alerts: Array<{ severity: "warning" | "critical"; code: string; message: string }> = [];
  if (reachability === "offline") {
    alerts.push({
      severity: "critical",
      code: "host_offline",
      message: `${hostName} is unreachable; unit status is unverified.`,
    });
  } else {
    if (ram >= ramCrit) {
      alerts.push({
        severity: "critical",
        code: "ram_critical",
        message: `${hostName} RAM at ${ram}% (>= ${ramCrit}% critical threshold).`,
      });
    } else if (ram >= 80) {
      alerts.push({
        severity: "warning",
        code: "ram_warning",
        message: `${hostName} RAM pressure at ${ram}%.`,
      });
    }
    if (disk >= diskCrit) {
      alerts.push({
        severity: "critical",
        code: "disk_critical",
        message: `${hostName} disk at ${disk}% (>= ${diskCrit}% critical threshold).`,
      });
    }
    if (cpu >= cpuWarn) {
      alerts.push({
        severity: "warning",
        code: "cpu_warning",
        message: `${hostName} CPU saturation at ${cpu}% (>= ${cpuWarn}% warning threshold).`,
      });
    }
    if (swap >= 65) {
      alerts.push({
        severity: "warning",
        code: "swap_warning",
        message: `${hostName} swap usage elevated at ${swap}%.`,
      });
    }
    for (const unit of failedUnits) {
      alerts.push({
        severity: "critical",
        code: "failed_unit",
        message: `${hostName} unit ${unit} is failed.`,
      });
    }
  }

  const overallSeverity = alerts.some((a) => a.severity === "critical")
    ? "critical"
    : alerts.some((a) => a.severity === "warning")
      ? "warning"
      : "healthy";

  return {
    hostName,
    reachability,
    overallSeverity,
    alertCount: alerts.length,
    alerts,
  };
}

export const GET: APIRoute = () =>
  jsonResponse({
    name: "fleethud-mcp",
    protocolVersion: PROTOCOL_VERSION,
    transport: "streamable-http",
    hint: "Send JSON-RPC 2.0 POST requests (initialize, ping, tools/list, tools/call).",
    manifest: siteUrl("/.well-known/mcp.json"),
  });

export const POST: APIRoute = async (context) => {
  const parsed = await readJsonObject(context.request, 65_536);
  if (!parsed.ok) {
    if (parsed.response.status === 413) {
      return rpcError(null, -32600, "Request body exceeds 64 KiB limit.", 413);
    }
    return rpcError(null, -32700, "Invalid JSON payload.", 400);
  }
  const body = parsed.data as JsonRpcRequest;

  if (body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return rpcError(body.id, -32600, "Invalid JSON-RPC 2.0 request.", 400);
  }

  switch (body.method) {
    case "initialize":
      return rpcOk(body.id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: "fleethud-mcp",
          version: "1.0.0",
        },
      });

    case "notifications/initialized":
      return new Response(null, { status: 202 });

    case "ping":
      return rpcOk(body.id, {});

    case "tools/list":
      return rpcOk(body.id, { tools: MCP_TOOLS });

    case "tools/call": {
      const params = body.params ?? {};
      const toolName = typeof params.name === "string" ? params.name : "";
      const args =
        params.arguments && typeof params.arguments === "object"
          ? (params.arguments as Record<string, unknown>)
          : {};

      if (toolName === "inspect_demo_cluster") {
        const rawScenario = String(args.scenario || "healthy");
        const scenarioKey: ScenarioKey =
          rawScenario === "quota" || rawScenario === "offline" ? rawScenario : "healthy";
        const data = FLEET_SCENARIOS[scenarioKey];
        const hostId = typeof args.hostId === "string" ? args.hostId.trim() : "";
        const hosts = hostId ? data.hosts.filter((h) => h.id === hostId) : data.hosts;
        const payload = {
          scenario: scenarioKey,
          headlineStatus: data.headlineStatus,
          alertBanner: data.alertBanner ?? null,
          hosts,
          quotas: data.quotas,
          lanes: data.lanes,
        };
        return rpcOk(body.id, {
          content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
          structuredContent: payload,
        });
      }

      if (toolName === "simulate_host_alert") {
        const evaluation = evaluateSimulatedAlert(args);
        return rpcOk(body.id, {
          content: [{ type: "text", text: JSON.stringify(evaluation, null, 2) }],
          structuredContent: evaluation,
        });
      }

      if (toolName === "list_alert_rule_schema") {
        const schemaDoc = {
          allowedMetrics: ["cpu", "ram", "disk", "swap", "quota"],
          allowedSeverities: ["warning", "critical"],
          thresholdBounds: { min: 10, max: 100 },
          swiftDefaults: {
            cpuWarningPercent: 85,
            ramWarningPercent: 80,
            ramCriticalPercent: 92,
            diskWarningPercent: 82,
            diskCriticalPercent: 92,
            swapWarningPercent: 65,
            quotaWarningPercent: 75,
            quotaCriticalPercent: 90,
            staleHeartbeatSeconds: 120,
          },
        };
        return rpcOk(body.id, {
          content: [{ type: "text", text: JSON.stringify(schemaDoc, null, 2) }],
          structuredContent: schemaDoc,
        });
      }

      if (toolName === "generate_fleet_setup") {
        const spec: FleetSpec = {
          machines: parseMachines(args.machines),
          claude: clampAccounts(args.claudeAccounts ?? 1),
          codex: clampAccounts(args.codexAccounts),
        };
        if (spec.machines.length === 0) {
          return rpcError(
            body.id,
            -32602,
            `machines needs at least one entry with a kind of: ${MACHINE_KINDS.join(", ")}.`,
          );
        }
        const method: InstallMethod =
          args.method === "nix" || args.method === "ssh" ? args.method : "brew";
        const connect: ConnectMethod = args.connect === "tailscale" ? "tailscale" : "tunnel";
        const tailnet = typeof args.tailnet === "string" ? args.tailnet : undefined;
        const steps = buildSetup(spec, { method, connect, tailnet });
        return rpcOk(body.id, {
          content: [{ type: "text", text: setupAsText(steps) }],
          structuredContent: { steps },
        });
      }

      if (toolName === "get_fleet_snapshot") {
        const env = context.locals.runtime.env;
        const user = await requireSessionOrBearerUser(env, context.request);
        if (!user) {
          return rpcError(
            body.id,
            -32001,
            "Unauthorized: valid session cookie or Authorization: Bearer fh_live_... token required.",
            401,
          );
        }

        const db = drizzle(env.DB, { schema });
        const hosts = await db
          .select()
          .from(schema.fleetHosts)
          .where(eq(schema.fleetHosts.userId, user.id))
          .orderBy(desc(schema.fleetHosts.createdAt));

        const payload = {
          schemaVersion: 1,
          generatedAt: wholeSecondISO(Date.now()),
          sourceName: `FleetHUD Cloud (${user.email})`,
          hostCount: hosts.length,
          hosts: hosts.map((h) => ({
            id: h.id,
            name: h.name,
            role: h.role,
            os: h.os,
            arch: h.arch,
            reachability: h.lastSeenAt > 0 ? h.reachability : "offline",
            awaitingFirstReading: h.lastSeenAt === 0,
            lastSeenAt: h.lastSeenAt > 0 ? wholeSecondISO(h.lastSeenAt) : null,
            cpuPercent: h.lastSeenAt > 0 ? h.cpuPercent : null,
            ramPercent: h.lastSeenAt > 0 ? h.ramPercent : null,
            diskPercent: h.lastSeenAt > 0 ? h.diskPercent : null,
            backupState: h.lastSeenAt > 0 ? h.backupState : "unknown",
          })),
        };
        return rpcOk(body.id, {
          content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
          structuredContent: payload,
        });
      }

      return rpcError(body.id, -32602, `Unknown tool: ${toolName}`, 400);
    }

    default:
      return rpcError(body.id, -32601, `Method not found: ${body.method}`, 400);
  }
};
