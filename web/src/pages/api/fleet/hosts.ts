import type { APIRoute } from "astro";
import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../../../db/schema";
import { jsonResponse, requireSessionUser, unauthorizedResponse } from "../../../lib/session";

export const prerender = false;

function isSafeCollectorUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    // Reject cloud metadata link-local IP
    if (host === "169.254.169.254" || host.startsWith("169.254.")) return false;
    if (parsed.protocol === "https:") return true;
    // Allow plain HTTP strictly for loopback local development collectors
    if (parsed.protocol === "http:") {
      return host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1";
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

  let body: {
    name?: string;
    role?: string;
    os?: string;
    arch?: string;
    endpointUrl?: string;
  };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, 400);
  }

  const name = (body.name || "").trim();
  const role = (body.role || "Agent Runner").trim().slice(0, 48);
  const os = (body.os || "Ubuntu 24.04").trim().slice(0, 48);
  const arch = (body.arch || "arm64").trim().slice(0, 24);
  const endpointUrl = (body.endpointUrl || "").trim();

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

  const now = Date.now();
  const id = crypto.randomUUID();
  const db = drizzle(env.DB, { schema });

  const newHost = {
    id,
    userId: user.id,
    name,
    role,
    os,
    arch,
    endpointUrl,
    reachability: "online",
    cpuPercent: 28,
    ramPercent: 54,
    diskPercent: 41,
    failedUnitsCount: 0,
    backupState: "fresh",
    lastSeenAt: now,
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
