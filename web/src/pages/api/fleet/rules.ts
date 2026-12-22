import type { APIRoute } from "astro";
import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../../../db/schema";
import { jsonResponse, requireSessionUser, unauthorizedResponse } from "../../../lib/session";

export const prerender = false;

const ALLOWED_METRICS = new Set(["cpu", "ram", "disk", "swap", "quota"]);
const ALLOWED_SEVERITIES = new Set(["warning", "critical"]);

export const GET: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const user = await requireSessionUser(env, context.request);
  if (!user) return unauthorizedResponse();

  const db = drizzle(env.DB, { schema });
  const rules = await db
    .select()
    .from(schema.alertRules)
    .where(eq(schema.alertRules.userId, user.id))
    .orderBy(desc(schema.alertRules.createdAt));

  return jsonResponse({ rules });
};

export const POST: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const user = await requireSessionUser(env, context.request);
  if (!user) return unauthorizedResponse();

  let body: {
    name?: string;
    metric?: string;
    thresholdPercent?: number;
    severity?: string;
  };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, 400);
  }

  const name = (body.name || "").trim();
  const metric = (body.metric || "").trim().toLowerCase();
  const severity = (body.severity || "warning").trim().toLowerCase();
  const threshold = Number(body.thresholdPercent);

  if (name.length < 2 || name.length > 80) {
    return jsonResponse({ error: "Rule name must be between 2 and 80 characters." }, 400);
  }
  if (!ALLOWED_METRICS.has(metric)) {
    return jsonResponse({ error: "Metric must be one of cpu, ram, disk, swap, quota." }, 400);
  }
  if (!ALLOWED_SEVERITIES.has(severity)) {
    return jsonResponse({ error: "Severity must be warning or critical." }, 400);
  }
  if (!Number.isInteger(threshold) || threshold < 10 || threshold > 100) {
    return jsonResponse({ error: "Threshold must be an integer between 10 and 100." }, 400);
  }

  const newRule = {
    id: crypto.randomUUID(),
    userId: user.id,
    name,
    metric,
    thresholdPercent: threshold,
    severity,
    enabled: true,
    createdAt: Date.now(),
  };

  const db = drizzle(env.DB, { schema });
  await db.insert(schema.alertRules).values(newRule);
  return jsonResponse({ rule: newRule }, 201);
};

export const PATCH: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const user = await requireSessionUser(env, context.request);
  if (!user) return unauthorizedResponse();

  let body: { id?: string; enabled?: boolean };
  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, 400);
  }

  const id = (body.id || "").trim();
  if (!id || typeof body.enabled !== "boolean") {
    return jsonResponse({ error: "id and boolean enabled are required." }, 400);
  }

  const db = drizzle(env.DB, { schema });
  const existing = await db
    .select({ id: schema.alertRules.id })
    .from(schema.alertRules)
    .where(and(eq(schema.alertRules.id, id), eq(schema.alertRules.userId, user.id)))
    .limit(1);

  if (existing.length === 0) {
    return jsonResponse({ error: "Rule not found" }, 404);
  }

  await db
    .update(schema.alertRules)
    .set({ enabled: body.enabled })
    .where(and(eq(schema.alertRules.id, id), eq(schema.alertRules.userId, user.id)));

  return jsonResponse({ updated: true, id, enabled: body.enabled });
};

export const DELETE: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const user = await requireSessionUser(env, context.request);
  if (!user) return unauthorizedResponse();

  const url = new URL(context.request.url);
  const id = url.searchParams.get("id")?.trim();
  if (!id) {
    return jsonResponse({ error: "Rule id is required." }, 400);
  }

  const db = drizzle(env.DB, { schema });
  const existing = await db
    .select({ id: schema.alertRules.id })
    .from(schema.alertRules)
    .where(and(eq(schema.alertRules.id, id), eq(schema.alertRules.userId, user.id)))
    .limit(1);

  if (existing.length === 0) {
    return jsonResponse({ error: "Rule not found" }, 404);
  }

  await db
    .delete(schema.alertRules)
    .where(and(eq(schema.alertRules.id, id), eq(schema.alertRules.userId, user.id)));

  return jsonResponse({ deleted: true, id });
};
