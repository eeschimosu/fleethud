import type { APIRoute } from "astro";
import { and, count, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../../../db/schema";
import {
  jsonResponse,
  readJsonObject,
  requireSessionUser,
  unauthorizedResponse,
} from "../../../lib/session";

export const prerender = false;

const MAX_HOSTS_PER_USER = 50;

function isSafeCollectorUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host) return false;

    // Reject cloud metadata, link-local, unspecified, and IPv4-mapped IPv6 addresses
    if (
      host === "0.0.0.0" ||
      host === "169.254.169.254" ||
      host.startsWith("169.254.") ||
      host === "metadata.google.internal" ||
      host === "metadata" ||
      host.startsWith("fe80:") ||
      host.startsWith("::ffff:")
    ) {
      return false;
    }

    if (parsed.protocol === "https:") return true;
    // Allow plain HTTP strictly for loopback local development collectors
    if (parsed.protocol === "http:") {
      return host === "127.0.0.1" || host === "localhost" || host === "::1";
    }
    return false;
  } catch {
    return false;
  }
}

export const GET: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const user = await requireSessionUser(env, context.request);
  if (!user) return unauthorizedResponse();

  const db = drizzle(env.DB, { schema });
  const hosts = await db
    .select()
    .from(schema.fleetHosts)
    .where(eq(schema.fleetHosts.userId, user.id))
    .orderBy(desc(schema.fleetHosts.createdAt));

  return jsonResponse({ hosts });
};

export const POST: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const user = await requireSessionUser(env, context.request);
  if (!user) return unauthorizedResponse();

  const parsed = await readJsonObject(context.request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const role =
    typeof body.role === "string" && body.role.trim()
      ? body.role.trim().slice(0, 48)
      : "Agent Runner";
  const os =
    typeof body.os === "string" && body.os.trim() ? body.os.trim().slice(0, 48) : "Ubuntu 24.04";
  const arch =
    typeof body.arch === "string" && body.arch.trim() ? body.arch.trim().slice(0, 24) : "arm64";
  const endpointUrl = typeof body.endpointUrl === "string" ? body.endpointUrl.trim() : "";

  if (name.length < 2 || name.length > 64) {
    return jsonResponse({ error: "Host name must be between 2 and 64 characters." }, 400);
  }
  if (!isSafeCollectorUrl(endpointUrl)) {
    return jsonResponse(
      {
        error:
          "Collector URL must use https:// (or http:// on localhost/127.0.0.1 only) without embedded credentials.",
      },
      400,
    );
  }

  const db = drizzle(env.DB, { schema });
  const existingCount = await db
    .select({ total: count() })
    .from(schema.fleetHosts)
    .where(eq(schema.fleetHosts.userId, user.id));
  if ((existingCount[0]?.total ?? 0) >= MAX_HOSTS_PER_USER) {
    return jsonResponse({ error: `Host limit reached (max ${MAX_HOSTS_PER_USER} hosts).` }, 400);
  }

  const now = Date.now();
  const id = crypto.randomUUID();

  // Honest initial state: newly registered hosts await their first telemetry push via /api/fleet/ingest.
  const newHost = {
    id,
    userId: user.id,
    name,
    role,
    os,
    arch,
    endpointUrl,
    reachability: "offline",
    cpuPercent: 0,
    ramPercent: 0,
    diskPercent: 0,
    failedUnitsCount: 0,
    backupState: "unknown",
    lastSeenAt: 0,
    createdAt: now,
  };

  await db.insert(schema.fleetHosts).values(newHost);
  return jsonResponse({ host: newHost }, 201);
};

export const DELETE: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const user = await requireSessionUser(env, context.request);
  if (!user) return unauthorizedResponse();

  const url = new URL(context.request.url);
  const id = url.searchParams.get("id")?.trim();
  if (!id) {
    return jsonResponse({ error: "Host id is required." }, 400);
  }

  const db = drizzle(env.DB, { schema });
  const existing = await db
    .select({ id: schema.fleetHosts.id })
    .from(schema.fleetHosts)
    .where(and(eq(schema.fleetHosts.id, id), eq(schema.fleetHosts.userId, user.id)))
    .limit(1);

  if (existing.length === 0) {
    return jsonResponse({ error: "Host not found" }, 404);
  }

  await db
    .delete(schema.fleetHosts)
    .where(and(eq(schema.fleetHosts.id, id), eq(schema.fleetHosts.userId, user.id)));

  return jsonResponse({ deleted: true, id });
};
