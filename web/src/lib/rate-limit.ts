export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtSeconds: number;
  retryAfterSeconds: number;
}

interface RateLimitBucket {
  scope: string;
  limit: number;
  windowMs: number;
}

export function resolveRateLimitBucket(pathname: string): RateLimitBucket | null {
  if (pathname.startsWith("/api/auth/")) {
    return { scope: "auth", limit: 25, windowMs: 60_000 };
  }
  if (pathname.startsWith("/api/fleet/")) {
    return { scope: "fleet", limit: 60, windowMs: 60_000 };
  }
  if (pathname === "/api/pro" || pathname.startsWith("/api/pro/")) {
    return { scope: "pro", limit: 30, windowMs: 60_000 };
  }
  if (pathname === "/mcp") {
    return { scope: "mcp", limit: 30, windowMs: 60_000 };
  }
  return null;
}

export function clientIP(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim().slice(0, 64);
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim().slice(0, 64);
  return "127.0.0.1";
}

export async function checkEdgeRateLimit(
  db: D1Database,
  request: Request,
  bucket: RateLimitBucket,
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowId = Math.floor(now / bucket.windowMs);
  const resetAt = (windowId + 1) * bucket.windowMs;
  const key = `${bucket.scope}:${clientIP(request)}:${windowId}`;

  // Opportunistic expired bucket cleanup (~2% of calls to keep D1 lean)
  if (Math.random() < 0.02) {
    await db
      .prepare("DELETE FROM rate_limits WHERE reset_at < ?1")
      .bind(now)
      .run()
      .catch(() => {});
  }

  const row = await db
    .prepare(
      `INSERT INTO rate_limits (bucket_key, count, reset_at)
       VALUES (?1, 1, ?2)
       ON CONFLICT(bucket_key) DO UPDATE SET count = count + 1
       RETURNING count, reset_at`,
    )
    .bind(key, resetAt)
    .first<{ count: number; reset_at: number }>();

  const count = row?.count ?? 1;
  const effectiveReset = row?.reset_at ?? resetAt;
  const remaining = Math.max(0, bucket.limit - count);
  const retryAfterSeconds = Math.max(1, Math.ceil((effectiveReset - now) / 1000));

  return {
    allowed: count <= bucket.limit,
    limit: bucket.limit,
    remaining,
    resetAtSeconds: Math.ceil(effectiveReset / 1000),
    retryAfterSeconds,
  };
}
