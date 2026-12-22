import type { APIRoute } from "astro";
import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../../../db/schema";
import {
  generateFleetToken,
  jsonResponse,
  requireSessionUser,
  sha256Hex,
  unauthorizedResponse,
} from "../../../lib/session";

export const prerender = false;

export const GET: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const user = await requireSessionUser(env, context.request);
  if (!user) return unauthorizedResponse();

  const db = drizzle(env.DB, { schema });
  const tokens = await db
    .select({
      id: schema.apiTokens.id,
      label: schema.apiTokens.label,
      tokenPrefix: schema.apiTokens.tokenPrefix,
      lastUsedAt: schema.apiTokens.lastUsedAt,
      createdAt: schema.apiTokens.createdAt,
    })
    .from(schema.apiTokens)
    .where(eq(schema.apiTokens.userId, user.id))
    .orderBy(desc(schema.apiTokens.createdAt));

  return jsonResponse({ tokens });
};

export const POST: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const user = await requireSessionUser(env, context.request);
  if (!user) return unauthorizedResponse();

  let body: { label?: string } = {};
  try {
    body = (await context.request.json()) as { label?: string };
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, 400);
  }

  const label = (body.label || "MacBook Keychain").trim().slice(0, 64);
  if (label.length < 2) {
    return jsonResponse({ error: "Token label must be at least 2 characters." }, 400);
  }

  const { rawToken, prefix } = generateFleetToken();
  const tokenHash = await sha256Hex(rawToken);
  const id = crypto.randomUUID();
  const createdAt = Date.now();

  const db = drizzle(env.DB, { schema });
  await db.insert(schema.apiTokens).values({
    id,
    userId: user.id,
    label,
    tokenPrefix: prefix,
    tokenHash,
    lastUsedAt: null,
    createdAt,
  });

  // Raw token is returned ONCE on creation and never stored in plaintext
  return jsonResponse(
    {
      token: { id, label, tokenPrefix: prefix, createdAt, lastUsedAt: null },
      rawToken,
    },
    201,
  );
};

export const DELETE: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  const user = await requireSessionUser(env, context.request);
  if (!user) return unauthorizedResponse();

  const url = new URL(context.request.url);
  const id = url.searchParams.get("id")?.trim();
  if (!id) {
    return jsonResponse({ error: "Token id is required." }, 400);
  }

  const db = drizzle(env.DB, { schema });
  const existing = await db
    .select({ id: schema.apiTokens.id })
    .from(schema.apiTokens)
    .where(and(eq(schema.apiTokens.id, id), eq(schema.apiTokens.userId, user.id)))
    .limit(1);

  if (existing.length === 0) {
    return jsonResponse({ error: "Token not found" }, 404);
  }

  await db
    .delete(schema.apiTokens)
    .where(and(eq(schema.apiTokens.id, id), eq(schema.apiTokens.userId, user.id)));

  return jsonResponse({ deleted: true, id });
};
