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

const ALLOWED_METRICS = new Set(["cpu", "ram", "disk", "swap", "quota"]);
const ALLOWED_SEVERITIES = new Set(["warning", "critical"]);
const MAX_RULES_PER_USER = 50;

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

  const parsed = await readJsonObject(context.request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const metric = typeof body.metric === "string" ? body.metric.trim().toLowerCase() : "";
  const severity =
    typeof body.severity === "string" ? body.severity.trim().toLowerCase() : "warning";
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

  const db = drizzle(env.DB, { schema });
  const existingCount = await db
    .select({ total: count() })
    .from(schema.alertRules)
    .where(eq(schema.alertRules.userId, user.id));
  if ((existingCount[0]?.total ?? 0) >= MAX_RULES_PER_USER) {
    return jsonResponse({ error: `Rule limit reached (max ${MAX_RULES_PER_USER} rules).` }, 400);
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

  await db.insert(schema.alertRules).values(newRule);
  return jsonResponse({ rule: newRule }, 201);
};

export const PATCH: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const user = await requireSessionUser(env, context.request);
  if (!user) return unauthorizedResponse();

  const parsed = await readJsonObject(context.request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const id = typeof body.id === "string" ? body.id.trim() : "";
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
