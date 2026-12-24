import type { APIRoute } from "astro";
import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../../../db/schema";
import {
  jsonResponse,
  requireSessionOrBearerUser,
  unauthorizedResponse,
  wholeSecondISO,
} from "../../../lib/session";

export const prerender = false;

/**
 * Tenant-isolated FleetSnapshot v1 endpoint consumed directly by the native Swift 6 app
 * (authenticated via Keychain Bearer token `fh_live_...` or Better Auth session cookie).
 * Never fabricates metrics for hosts that have not pushed a real reading via POST /api/fleet/ingest.
 */
export const GET: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const user = await requireSessionOrBearerUser(env, context.request);
  if (!user) return unauthorizedResponse();

  const db = drizzle(env.DB, { schema });
  const [rows, ruleRows] = await Promise.all([
    db
      .select()
      .from(schema.fleetHosts)
      .where(eq(schema.fleetHosts.userId, user.id))
      .orderBy(desc(schema.fleetHosts.createdAt)),
    db
      .select()
      .from(schema.alertRules)
      .where(eq(schema.alertRules.userId, user.id))
      .orderBy(desc(schema.alertRules.createdAt)),
  ]);

  const nowMs = Date.now();
  const nowIso = wholeSecondISO(nowMs);

  const hosts = rows.map((h) => {
    const hasReading = h.lastSeenAt > 0;
    if (!hasReading) {
      return {
        id: h.id,
        name: h.name,
        role: h.role,
        os: h.os,
        arch: h.arch,
        reachability: "offline",
        lastSeenAt: wholeSecondISO(h.createdAt),
        uptimeSeconds: 0,
        cpuPercent: 0,
        loadAverage1m: 0,
        memoryUsedGB: 0,
        memoryTotalGB: 0,
        swapUsedGB: 0,
        swapTotalGB: 0,
        diskUsedGB: 0,
        diskTotalGB: 0,
        unitsState: "unavailable",
        failedUnits: [],
        backup: {
          state: "unknown",
          lastSuccessAt: null,
          target: "Not reported yet",
        },
        activeLaneCount: 0,
        cpuHistory: [],
        errorMessage: "Awaiting first telemetry reading via POST /api/fleet/ingest.",
      };
    }

    return {
      id: h.id,
      name: h.name,
      role: h.role,
      os: h.os,
      arch: h.arch,
      reachability: h.reachability,
      lastSeenAt: wholeSecondISO(h.lastSeenAt),
      uptimeSeconds: 0,
      cpuPercent: h.cpuPercent,
      loadAverage1m: 0,
      memoryUsedGB: h.ramPercent,
      memoryTotalGB: 100,
      swapUsedGB: 0,
      swapTotalGB: 0,
      diskUsedGB: h.diskPercent,
      diskTotalGB: 100,
      unitsState: h.reachability === "offline" ? "unavailable" : "verified",
      failedUnits:
        h.failedUnitsCount > 0
          ? Array.from({ length: Math.min(h.failedUnitsCount, 20) }, (_, idx) => ({
              id: `unit-${idx + 1}`,
              name: `failed-unit-${idx + 1}`,
              manager: "systemd",
              state: "failed",
              detail: "Reported via cloud ingest",
            }))
          : [],
      backup: {
        state: h.backupState,
        lastSuccessAt: h.backupState === "fresh" ? wholeSecondISO(h.lastSeenAt) : null,
        target: "reported",
      },
      activeLaneCount: 0,
      cpuHistory: [h.cpuPercent, h.cpuPercent],
    };
  });

  const alertRules = ruleRows
    .filter((r) => r.enabled)
    .map((r) => ({
      id: r.id,
      name: r.name,
      metric: r.metric,
      thresholdPercent: r.thresholdPercent,
      severity: r.severity,
    }));

  return jsonResponse({
    schemaVersion: 1,
    generatedAt: nowIso,
    sourceName: `FleetHUD Cloud (${user.email})`,
    hosts,
    quotas: [],
    lanes: [],
    alertRules,
  });
};
