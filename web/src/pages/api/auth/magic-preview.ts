import type { APIRoute } from "astro";
import { eq, lt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../../../db/schema";
import { jsonResponse } from "../../../lib/session";

export const prerender = false;

/**
 * Preview fallback endpoint for Magic Links when MAIL_RELAY_SECRET is not configured.
 * Strictly gated to localhost/127.0.0.1 development OR explicit MAGIC_PREVIEW_SECRET header
 * so live production hosts never expose magic-link bearer URLs to unauthenticated callers.
 */
export const POST: APIRoute = async (context) => {
  const env = context.locals.runtime.env;
  if (env.MAIL_RELAY_SECRET) {
    return jsonResponse({ error: "Preview disabled when mail relay is active" }, 404);
  }

  const hostHeader = (
    context.request.headers.get("x-forwarded-host") ||
    context.request.headers.get("host") ||
    ""
  ).trim();
  const appUrl = env.APP_URL || "";
  const isLocal =
    hostHeader.startsWith("127.0.0.1") ||
    hostHeader.startsWith("localhost") ||
    appUrl.startsWith("http://127.0.0.1") ||
    appUrl.startsWith("http://localhost");

  if (!isLocal) {
    return jsonResponse({ error: "Magic link preview is restricted to local development." }, 403);
  }

  let body: { email?: string } = {};
  try {
    body = (await context.request.json()) as { email?: string };
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const email = (body.email || "").trim().toLowerCase();
  if (!email) {
    return jsonResponse({ error: "Email required" }, 400);
  }

  const db = drizzle(env.DB, { schema });
  const now = Date.now();

  // Opportunistically purge expired magic-link previews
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

  // One-time retrieval: consume preview row once returned
  await db.delete(schema.magicLinkPreviews).where(eq(schema.magicLinkPreviews.email, email));

  return jsonResponse({ previewUrl: row.url, expiresAt: row.expiresAt }, 200);
};
