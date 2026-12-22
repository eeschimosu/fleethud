-- Phase 4 strictly additive D1 hardening migration:
-- 1. Composite tenant-list indexes (WHERE user_id = ? ORDER BY created_at DESC)
CREATE INDEX IF NOT EXISTS idx_fleet_hosts_user_created ON fleet_hosts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alert_rules_user_created ON alert_rules(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_tokens_user_created ON api_tokens(user_id, created_at DESC);

-- 2. Expiry cleanup indexes for sessions, Better Auth verifications, and magic link previews
CREATE INDEX IF NOT EXISTS idx_session_expires_at ON session(expires_at);
CREATE INDEX IF NOT EXISTS idx_verification_expires_at ON verification(expires_at);
CREATE INDEX IF NOT EXISTS idx_magic_link_previews_expires_at ON magic_link_previews(expires_at);

-- 3. Edge rate-limiting buckets for /api/auth/*, /api/fleet/*, and /mcp
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY NOT NULL,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON rate_limits(reset_at);
