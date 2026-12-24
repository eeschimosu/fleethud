import type { APIRoute } from "astro";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../../../db/schema";
import {
  jsonResponse,
  readJsonObject,
  requireSessionOrBearerUser,
  unauthorizedResponse,
} from "../../../lib/session";

export const prerender = false;

const ALLOWED_REACHABILITY = new Set(["online", "degraded", "offline"]);
const ALLOWED_BACKUP = new Set(["fresh", "stale", "failed", "unknown"]);

function clampPercent(value: unknown, fallback = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(100, Math.max(0, n)));
}

/**
 * Authenticated telemetry ingest endpoint so self-hosted agents or the native app can
 * push real host readings into a registered tenant host row.
 */
export const POST: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const user = await requireSessionOrBearerUser(env, context.request);
  if (!user) return unauthorizedResponse();

  const parsed = await readJsonObject(context.request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const hostId = typeof body.hostId === "string" ? body.hostId.trim() : "";
  if (!hostId) {
    return jsonResponse({ error: "hostId is required." }, 400);
  }

  const db = drizzle(env.DB, { schema });
  const existing = await db
    .select()
    .from(schema.fleetHosts)
    .where(and(eq(schema.fleetHosts.id, hostId), eq(schema.fleetHosts.userId, user.id)))
    .limit(1);

  if (existing.length === 0) {
    return jsonResponse({ error: "Host not found" }, 404);
  }

  const reachabilityRaw =
    typeof body.reachability === "string" ? body.reachability.trim().toLowerCase() : "online";
  const backupRaw =
    typeof body.backupState === "string" ? body.backupState.trim().toLowerCase() : "unknown";
  if (!ALLOWED_REACHABILITY.has(reachabilityRaw)) {
    return jsonResponse({ error: "reachability must be online, degraded, or offline." }, 400);
  }
  if (!ALLOWED_BACKUP.has(backupRaw)) {
    return jsonResponse({ error: "backupState must be fresh, stale, failed, or unknown." }, 400);
  }

  const failedUnitsCount = Math.max(
    0,
    Math.min(200, Math.floor(Number(body.failedUnitsCount ?? 0) || 0)),
  );
  const now = Date.now();
  const updated = {
    reachability: reachabilityRaw,
    cpuPercent: clampPercent(body.cpuPercent, existing[0].cpuPercent),
    ramPercent: clampPercent(body.ramPercent, existing[0].ramPercent),
    diskPercent: clampPercent(body.diskPercent, existing[0].diskPercent),
    failedUnitsCount,
    backupState: backupRaw,
    lastSeenAt: now,
  };

  await db
    .update(schema.fleetHosts)
    .set(updated)
    .where(and(eq(schema.fleetHosts.id, hostId), eq(schema.fleetHosts.userId, user.id)));

  return jsonResponse({ ingested: true, hostId, ...updated }, 200);
};
