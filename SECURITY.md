# Security Policy

## Supported Versions

Security fixes are applied to the latest commit on `main`.

| Component | Supported |
|---|---|
| `fleethud-agent` (`agent/`) | `main` (latest) |
| `FleetHUDKit` & Apple apps (`apple/`) | `main` (latest) |
| Web & Cloud Console (`web/`) | `main` (latest) |

## Security Architecture Summary

FleetHUD is engineered to observe developer machines safely without creating a remote control plane:

- **Read-only Go collector (`fleethud-agent`):** Exposes only `GET /v1/health`, `/v1/host`, `/v1/activity` and `/v1/fleet`, rejects non-GET methods with `HTTP 405`, requires no root privileges, runs zero shell mutations, and uses constant-time Bearer token verification (`FLEETHUD_AGENT_TOKEN`) when configured. Without a token it also refuses requests whose `Host` header is not an IP address, a `ts.net` name or its own name, which stops web pages from reading it through DNS rebinding.
- **Hub mode:** A machine with a fleet file sends `GET` requests to the peers listed there and to nothing else. Plain `http://` is accepted only for loopback and Tailscale, checked on the open connection and not just by name, redirects are not followed, unknown fields are rejected, and tokens are named by `tokenEnv` or `tokenFile` so the fleet file holds no secret. Every value from a peer is checked before it is merged, and a hub refuses to start without its own token when a peer needs one. Without tokens, anyone who can reach a hub can read the whole fleet.
- **AI quotas and lanes:** The collector keeps percentages, reset times, repository names, session names and pull request numbers. It never reads prompts, API keys or login files. Its files in `~/.fleethud` are written by `fleethud-agent claude-statusline`, which you turn on yourself.
- **Optional push:** `--push-url` is off by default. It sends host vitals over HTTPS to the console you name, with the token taken from `FLEETHUD_PUSH_TOKEN`.
- **Native Darwin collector (`LocalMacTelemetryProvider`):** Reads local macOS vitals via native `mach` / `sysctl` / `FileManager` APIs with zero subprocess shell invocations.
- **Transport & Keychain hygiene:** Non-loopback collector endpoints require `https://` (`http://` is restricted to `127.0.0.1` / `localhost`). Redirect credential forwarding is blocked. Bearer tokens are stored in Apple Keychain (`Security.framework`) and hashed with SHA-256 in Cloudflare D1 — never persisted in `UserDefaults` or plaintext config files.
- **Strict API & MCP isolation:** All `/api/fleet/*` routes and the private `get_fleet_snapshot` MCP tool enforce authenticated Better Auth session cookies or Keychain Bearer tokens (`HTTP 401` otherwise), tenant-scoped D1 queries, fixed-window edge rate limits, and 32 KiB request body caps.

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues.**

Instead, report them privately via **GitHub Security Advisories** ("Security" tab -> "Report a vulnerability" in this repository).

Please include:
- The affected component (`agent/`, `apple/`, or `web/`) and commit SHA
- Clear reproduction steps or a minimal proof of concept
- Potential impact and any suggested remediation

### Response Targets
- **Initial acknowledgment:** within 48 hours
- **Triage & fix plan:** within 5 business days
- **Coordinated disclosure:** once a fix is verified and released on `main`

## Out of Scope
- Synthetic demo data in `fleetFixtures.ts` and `MockFleetProvider` (all demo hostnames, thread IDs, and quota figures are fictional).
- Local-dev-only magic-link preview endpoints (strictly gated on explicit server env `ALLOW_MAGIC_PREVIEW=1`, returning `HTTP 403` in production regardless of request headers).
