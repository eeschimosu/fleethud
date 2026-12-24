import type { APIRoute } from "astro";
import { and, count, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../../../db/schema";
import {
  generateFleetToken,
  jsonResponse,
  readJsonObject,
  requireSessionUser,
  sha256Hex,
  unauthorizedResponse,
} from "../../../lib/session";

export const prerender = false;

const MAX_TOKENS_PER_USER = 25;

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

  const parsed = await readJsonObject(context.request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const label =
    typeof body.label === "string" && body.label.trim()
      ? body.label.trim().slice(0, 64)
      : "MacBook Keychain";
  if (label.length < 2) {
    return jsonResponse({ error: "Token label must be at least 2 characters." }, 400);
  }

  const db = drizzle(env.DB, { schema });
  const existingCount = await db
    .select({ total: count() })
    .from(schema.apiTokens)
    .where(eq(schema.apiTokens.userId, user.id));
  if ((existingCount[0]?.total ?? 0) >= MAX_TOKENS_PER_USER) {
    return jsonResponse({ error: `Token limit reached (max ${MAX_TOKENS_PER_USER} tokens).` }, 400);
  }

  const { rawToken, prefix } = generateFleetToken();
  const tokenHash = await sha256Hex(rawToken);
  const id = crypto.randomUUID();
  const createdAt = Date.now();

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
