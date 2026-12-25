import { defineMiddleware } from "astro:middleware";
import { checkEdgeRateLimit, resolveRateLimitBucket } from "./lib/rate-limit";

// The build replaces the placeholder with the hashes of Astro's inline scripts (scripts/csp-hashes.mjs).
// The dev server has no build step, so it alone allows inline scripts.
const INLINE_SCRIPTS = import.meta.env.DEV ? "'unsafe-inline'" : "__INLINE_SCRIPT_HASHES__";
const CSP = `default-src 'self'; script-src 'self' ${INLINE_SCRIPTS}; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'`;

const MAX_API_BODY_BYTES = 32_768;

function applySecurityHeaders(headers: Headers, pathname: string) {
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  headers.set("Content-Security-Policy", CSP);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

  if (
    pathname.startsWith("/api/auth/") ||
    pathname.startsWith("/api/fleet/") ||
    pathname === "/mcp" ||
    pathname === "/console"
  ) {
    headers.set("Cache-Control", "no-store, private");
  }
}

/** Where to send a plain-http visitor. Only the edge sets cf-ray, so `wrangler dev` stays on http. */
function httpsUpgrade(request: Request): Response | null {
  if (!request.url.startsWith("http:") || !request.headers.has("cf-ray")) return null;
  return new Response(null, {
    status: request.method === "GET" || request.method === "HEAD" ? 301 : 308,
    headers: { Location: request.url.replace("http:", "https:") },
  });
}

export const onRequest = defineMiddleware(async (context, next) => {
  const upgrade = httpsUpgrade(context.request);
  if (upgrade) return upgrade;

  const url = new URL(context.request.url);
  const pathname = url.pathname;
  const method = context.request.method.toUpperCase();

  // Enforce strict request body size guard on mutating API & MCP calls
  if (
    (method === "POST" || method === "PATCH" || method === "PUT") &&
    (pathname.startsWith("/api/") || pathname === "/mcp")
  ) {
    const contentLength = Number(context.request.headers.get("content-length") || "0");
    if (contentLength > MAX_API_BODY_BYTES) {
      const headers = new Headers({ "Content-Type": "application/json; charset=utf-8" });
      applySecurityHeaders(headers, pathname);
      return new Response(JSON.stringify({ error: "Request body exceeds 32 KiB limit." }), {
        status: 413,
        headers,
      });
    }
  }

  // Enforce D1-backed edge rate limits on /api/auth/*, /api/fleet/*, and /mcp
  const bucket = resolveRateLimitBucket(pathname);
  const db = context.locals.runtime?.env?.DB;
  let rateResult: Awaited<ReturnType<typeof checkEdgeRateLimit>> | null = null;
  if (bucket && db) {
    try {
      rateResult = await checkEdgeRateLimit(db, context.request, bucket);
      if (!rateResult.allowed) {
        const headers = new Headers({
          "Content-Type": "application/json; charset=utf-8",
          "Retry-After": String(rateResult.retryAfterSeconds),
          "X-RateLimit-Limit": String(rateResult.limit),
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": String(rateResult.resetAtSeconds),
        });
        applySecurityHeaders(headers, pathname);
        return new Response(
          JSON.stringify({ error: "Rate limit exceeded. Please retry shortly." }),
          { status: 429, headers },
        );
      }
    } catch (err) {
      console.error("Rate limit check failed:", err);
      if (bucket.scope === "auth") {
        const headers = new Headers({ "Content-Type": "application/json; charset=utf-8" });
        applySecurityHeaders(headers, pathname);
        return new Response(
          JSON.stringify({ error: "Authentication service temporarily unavailable." }),
          { status: 503, headers },
        );
      }
    }
  }

  const response = await next();
  const headers = new Headers(response.headers);
  applySecurityHeaders(headers, pathname);

  if (rateResult) {
    headers.set("X-RateLimit-Limit", String(rateResult.limit));
    headers.set("X-RateLimit-Remaining", String(rateResult.remaining));
    headers.set("X-RateLimit-Reset", String(rateResult.resetAtSeconds));
  }

  // Guarantee unknown /api/* routes always return JSON 404, never HTML
  if (
    pathname.startsWith("/api/") &&
    response.status === 404 &&
    !(headers.get("content-type") || "").toLowerCase().includes("application/json")
  ) {
    headers.set("Content-Type", "application/json; charset=utf-8");
    headers.set("Cache-Control", "no-store, private");
    headers.delete("Content-Length");
    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers,
    });
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});
