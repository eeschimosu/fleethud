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

  await db
    .update(schema.apiTokens)
    .set({ lastUsedAt: Date.now() })
    .where(eq(schema.apiTokens.id, match.tokenId));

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
