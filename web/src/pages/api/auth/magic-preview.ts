import type { APIRoute } from "astro";
import { eq, lt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../../../db/schema";
import { jsonResponse, readJsonObject } from "../../../lib/session";

export const prerender = false;

/**
 * Local-dev-only magic-link preview endpoint.
 * Strictly gated on explicit server env `ALLOW_MAGIC_PREVIEW=1` (never request headers)
 * so production deployments can never expose magic-link URLs to callers.
 */
export const POST: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  if (env.MAIL_RELAY_SECRET && env.MAIL_RELAY_URL) {
    return jsonResponse({ error: "Preview disabled when mail relay is active." }, 404);
  }
  if (env.ALLOW_MAGIC_PREVIEW !== "1") {
    return jsonResponse({ error: "Magic link preview is restricted to local development." }, 403);
  }

  const parsed = await readJsonObject(context.request);
  if (!parsed.ok) return parsed.response;

  const email = typeof parsed.data.email === "string" ? parsed.data.email.trim().toLowerCase() : "";
  if (!email) {
    return jsonResponse({ error: "Email required" }, 400);
  }

  const db = drizzle(env.DB, { schema });
  const now = Date.now();

  await db.delete(schema.magicLinkPreviews).where(lt(schema.magicLinkPreviews.expiresAt, now));

  const rows = await db
    .select()
    .from(schema.magicLinkPreviews)
    .where(eq(schema.magicLinkPreviews.email, email))
    .limit(1);

  const row = rows[0];
  if (!row || row.expiresAt < now) {
    return jsonResponse({ previewUrl: null }, 200);
  }

  await db.delete(schema.magicLinkPreviews).where(eq(schema.magicLinkPreviews.email, email));
  return jsonResponse({ previewUrl: row.url, expiresAt: row.expiresAt }, 200);
};
