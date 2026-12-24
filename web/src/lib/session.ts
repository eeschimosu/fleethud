import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import { type AuthRuntimeEnv, createAuth } from "./auth";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  authMethod: "session" | "bearer";
}

const MAX_JSON_BODY_BYTES = 32_768;
const TOKEN_LAST_USED_THROTTLE_MS = 5 * 60 * 1000;

export function wholeSecondISO(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}

/**
 * Safely reads a bounded JSON object body (works even for chunked requests without Content-Length).
 * Rejects oversized bodies (413) and null/array/primitive JSON payloads (400).
 */
export async function readJsonObject(
  request: Request,
  maxBytes = MAX_JSON_BODY_BYTES,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; response: Response }> {
  const reader = request.body?.getReader();
  let text = "";
  if (reader) {
    const decoder = new TextDecoder();
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return {
          ok: false,
          response: jsonResponse(
            { error: `Request body exceeds ${Math.floor(maxBytes / 1024)} KiB limit.` },
            413,
          ),
        };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } else {
    text = await request.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) {
      return {
        ok: false,
        response: jsonResponse(
          { error: `Request body exceeds ${Math.floor(maxBytes / 1024)} KiB limit.` },
          413,
        ),
      };
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, response: jsonResponse({ error: "Invalid JSON payload" }, 400) };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, response: jsonResponse({ error: "JSON body must be an object." }, 400) };
  }
  return { ok: true, data: parsed as Record<string, unknown> };
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function generateFleetToken(): { rawToken: string; prefix: string } {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const rawToken = `fh_live_${hex}`;
  return { rawToken, prefix: rawToken.slice(0, 14) };
}

export async function requireSessionUser(
  env: AuthRuntimeEnv,
  request: Request,
): Promise<AuthenticatedUser | null> {
  const auth = createAuth(env, request);
  const sessionResult = await auth.api.getSession({ headers: request.headers });
  if (!sessionResult?.user) {
    return null;
  }
  return {
    id: sessionResult.user.id,
    email: sessionResult.user.email,
    name: sessionResult.user.name,
    authMethod: "session",
  };
}

export async function requireSessionOrBearerUser(
  env: AuthRuntimeEnv,
  request: Request,
): Promise<AuthenticatedUser | null> {
  const sessionUser = await requireSessionUser(env, request);
  if (sessionUser) {
    return sessionUser;
  }

  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return null;
  }
  const rawToken = authHeader.slice("Bearer ".length).trim();
  if (!rawToken.startsWith("fh_live_")) {
    return null;
  }

  const tokenHash = await sha256Hex(rawToken);
  const db = drizzle(env.DB, { schema });
  const rows = await db
    .select({
      tokenId: schema.apiTokens.id,
      lastUsedAt: schema.apiTokens.lastUsedAt,
      userId: schema.user.id,
      email: schema.user.email,
      name: schema.user.name,
    })
    .from(schema.apiTokens)
    .innerJoin(schema.user, eq(schema.apiTokens.userId, schema.user.id))
    .where(and(eq(schema.apiTokens.tokenHash, tokenHash)))
    .limit(1);

  const match = rows[0];
  if (!match) {
    return null;
  }

  const now = Date.now();
  if (!match.lastUsedAt || now - match.lastUsedAt > TOKEN_LAST_USED_THROTTLE_MS) {
    await db
      .update(schema.apiTokens)
      .set({ lastUsedAt: now })
      .where(eq(schema.apiTokens.id, match.tokenId));
  }

  return {
    id: match.userId,
    email: match.email,
    name: match.name,
    authMethod: "bearer",
  };
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function unauthorizedResponse(): Response {
  return jsonResponse({ error: "Unauthorized" }, 401);
}
