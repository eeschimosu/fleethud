# FleetHUD

**Native Swift 6 macOS menu-bar monitor, iOS app, WidgetKit companion, and zero-dependency Go read-only collector for multi-machine AI coding fleets.**

[![Live Preview](https://img.shields.io/badge/Live%20Preview-fleethud.iglustar.io-B4492B?style=flat-square)](https://fleethud.iglustar.io)
[![Swift 6](https://img.shields.io/badge/Swift-6-F05138?style=flat-square)](apple/FleetHUDKit)
[![Go 1.24](https://img.shields.io/badge/Go-1.24%20Zero--Dep-00ADD8?style=flat-square)](agent)
[![License: MIT](https://img.shields.io/badge/License-MIT-3F6212?style=flat-square)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="web/public/studio/hero-dark.webp">
  <img src="web/public/studio/hero-light.webp" alt="FleetHUD open under the menu bar of a laptop: four demo machines online, with CPU, RAM, swap, disk and three agent lanes" width="1920">
</picture>

<sub>Demo fleet, in a generated studio scene. [Watch the 15-second demo](web/public/samples/demo.mp4), with sound.</sub>

Running parallel Claude Code, Codex, or Gemini sessions across a MacBook, a Linux worker box, and a CI runner creates three recurring blind spots: silent RAM/swap/disk pressure, uneven AI subscription quota cliffs, and failed `systemd`/`launchd` units you only discover 40 minutes after a run stalls.

**FleetHUD** replaces heavy Grafana browser tabs with a tactile, light-by-default native instrument in your macOS menu bar and on your iPhone Lock Screen — backed by a read-only Go collector and an optional self-hostable Cloudflare Workers + D1 Cloud Sync Console.

> **Try the live interactive cockpit:** [https://fleethud.iglustar.io](https://fleethud.iglustar.io)
> Build your own fleet in the [playground](https://fleethud.iglustar.io/#playground), break it, then copy the Homebrew, Nix or SSH commands for the same machines.
>
> Also includes live scenario switching, the scrollable strip-chart night recorder, Light/Dark toggle, OpenAPI 3.1 (`/openapi.json`), and a live Streamable HTTP MCP endpoint (`POST /mcp`).

---

## What's Inside

| Component | Path | Highlights |
|---|---|---|
| **Zero-Dependency Go Collector** | [`agent/`](agent/) | Single static binary for Linux & macOS. Read-only `GET /v1/health`, `/v1/host`, `/v1/activity` and `/v1/fleet` over localhost or Tailscale, a hub mode that merges every machine into one snapshot, real Claude and Codex quota windows, NVIDIA, AMD and Apple GPU load, optional constant-time Bearer auth (`FLEETHUD_AGENT_TOKEN`), failed `systemd` unit checks, backup freshness JSON reader, zero shell mutations. Installs with [Homebrew](Formula/), [Nix](flake.nix) or [SSH](scripts/ssh-install.sh). |
| **Native Swift 6 Darwin Collector** | [`apple/FleetHUDKit/`](apple/FleetHUDKit/) | `LocalMacTelemetryProvider` reads local Mac CPU, RAM, swap, load average, uptime, and disk directly via Darwin `mach`/`sysctl`/`FileManager` APIs — zero subprocesses, zero privileges. Strict Swift 6 concurrency (`Sendable`, `@Observable`). |
| **macOS + iOS + WidgetKit Apps** | [`apple/FleetHUDApp/`](apple/FleetHUDApp/) | Native macOS `MenuBarExtra` popover with monochrome template glyph, iOS app (Fleet, Quotas, Lanes, Source tabs), Home Screen / Lock Screen widgets, Live Activity, Apple Keychain token storage, Light-by-default Daylight Instrument UI + Dark toggle, and 1-tap `t3code://` deep links. |
| **Cloud Console & Agent Layer** | [`web/`](web/) | Astro 5 + React 19 + Tailwind v4 on Cloudflare Workers + D1. Better Auth (Passkeys + Email/Password + Magic Link), tenant-isolated host/rule/token management, SHA-256 Keychain Bearer tokens, OpenAPI 3.1, WebMCP, and Streamable HTTP MCP (`POST /mcp`). |

---

## 60-Second Self-Hosting Quickstart

### 1. Run the Read-Only Go Collector (Linux or macOS)
Zero external dependencies — only Go 1.24+ is required.

```bash
cd agent
go test -race ./...

# Generate a Bearer token and bind to localhost or your private Tailscale interface
export FLEETHUD_AGENT_TOKEN="$(openssl rand -hex 24)"
go run ./cmd/fleethud-agent \
  --listen 127.0.0.1:9420 \
  --host-id worker-01 \
  --role "Agent Runner"
```

Verify locally:
```bash
curl -s -H "Authorization: Bearer $FLEETHUD_AGENT_TOKEN" http://127.0.0.1:9420/v1/health
curl -s -H "Authorization: Bearer $FLEETHUD_AGENT_TOKEN" http://127.0.0.1:9420/v1/host | jq .
```

Or install it. The [playground](https://fleethud.iglustar.io/#playground) writes these steps with your own machine names in them:

```bash
# Homebrew, macOS or Linux. The formula lives in this repository.
brew tap eeschimosu/fleethud https://github.com/eeschimosu/fleethud
brew install eeschimosu/fleethud/fleethud-agent
brew services start eeschimosu/fleethud/fleethud-agent

# Nix: run it once, or import nixosModules.default / darwinModules.default
nix run github:eeschimosu/fleethud

# Over SSH, to machines without Go, Homebrew or root
scripts/ssh-install.sh gpu-01 build-02
```

For remote Tailscale or LAN HTTPS access, wrap the loopback listener with `tailscale serve` or pass `--tls-cert` and `--tls-key` (non-loopback binds refuse to start without `FLEETHUD_AGENT_TOKEN` unless `--allow-unauthenticated` is explicitly passed). Optional: pass `--backup-status-file /var/lib/fleethud/backup.json` (`{"target":"restic-s3","lastSuccessAt":"2026-12-22T06:00:00Z"}`) to track backup freshness automatically.

#### One hub for the whole fleet
The apps connect to one address. Give that machine a fleet file and it reads the others for you:

```json
{
  "name": "My fleet",
  "peers": [
    { "id": "gpu-01", "role": "GPU server", "url": "http://127.0.0.1:9421" },
    { "id": "build-02", "url": "https://build-02.your-tailnet.ts.net", "tokenEnv": "BUILD_02_TOKEN" }
  ],
  "codexHomes": ["~/.codex"]
}
```

```bash
ssh -fN -L 9421:127.0.0.1:9420 gpu-01        # or `tailscale serve --bg 9420` on gpu-01
export BUILD_02_TOKEN="..." FLEETHUD_AGENT_TOKEN="$(openssl rand -hex 24)"
fleethud-agent --check --fleet-file fleet.json
fleethud-agent --fleet-file fleet.json
```

Then set `http://127.0.0.1:9420/v1/fleet` in the app's **Source** tab. Plain `http://` peers are accepted only on loopback and Tailscale addresses. Tokens go in `tokenEnv` or `tokenFile`, never in the file itself, and a hub whose peers use tokens needs its own `FLEETHUD_AGENT_TOKEN`. A peer that stops answering is shown as offline, with its readings cleared.

#### AI quotas and running lanes

| Provider | Where the numbers come from | Set up |
|---|---|---|
| Claude | The JSON that Claude Code hands to its status line | `"statusLine": { "type": "command", "command": "fleethud-agent claude-statusline --account Claude" }` in `~/.claude/settings.json`. Keep your current status line by adding it after `--`. |
| Codex | The session files Codex already writes | `"codexHomes": ["~/.codex"]` in the fleet file, one entry per account |
| Gemini and others | They publish no local figure, so a file you or a script writes | One JSON file per window in `~/.fleethud/quotas/` |

A quota file looks like this. It disappears from the HUD once `resetsAt` has passed:

```json
{
  "id": "gemini-daily", "provider": "gemini", "accountLabel": "Gemini", "planName": "Pro",
  "windowLabel": "Daily", "usedPercent": 41, "resetsAt": "2026-12-25T00:00:00Z",
  "observedAt": "2026-12-24T09:00:00Z"
}
```

No login, API key or prompt text is read. Everything stays on the machine unless you also turn on `--push-url` and `--push-host-id` (with the token in `FLEETHUD_PUSH_TOKEN`), which sends this machine's vitals to your own Cloud Console once a minute.

### 2. Build & Run the Native macOS & iOS Apps
Requires macOS 15+ and Xcode with Swift 6.

```bash
# Run shared Swift 6 tests (models, alert rules, Keychain store, Darwin collector, theme contrast)
cd apple/FleetHUDKit && swift test

# Build the macOS Menu Bar app
xcodebuild -project ../FleetHUDApp/FleetHUD.xcodeproj \
  -scheme FleetHUD-macOS -configuration Debug build CODE_SIGNING_ALLOWED=NO

# Build the iOS + WidgetKit Simulator app
xcodebuild -project ../FleetHUDApp/FleetHUD.xcodeproj \
  -scheme FleetHUD-iOS -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -configuration Debug build CODE_SIGNING_ALLOWED=NO
```

Open `apple/FleetHUDApp/FleetHUD.xcodeproj` in Xcode to run directly on your Mac or iPhone Simulator. Switch between **Demo Fleet**, **Local Mac (Darwin)**, and **Remote Collector / Cloud Sync** inside the **Source** tab.

### 3. Self-Host the Cloud Console on Cloudflare Workers + D1 (Optional)
Run locally with Wrangler or deploy to your own Cloudflare account in under a minute:

```bash
cd web
cp wrangler.example.jsonc wrangler.jsonc
pnpm install

# Local dev with local D1
pnpm db:migrate:local
pnpm wrangler d1 execute fleethud-db --local -y --file=./drizzle/0002_phase4_hardening.sql
pnpm build && pnpm preview
```

For production Cloudflare deployment:
```bash
pnpm wrangler d1 create fleethud-db
# Paste the returned database_id into web/wrangler.jsonc and set your custom domain

pnpm wrangler d1 execute fleethud-db --remote --file=./drizzle/0001_init.sql
pnpm wrangler d1 execute fleethud-db --remote --file=./drizzle/0002_phase4_hardening.sql
pnpm wrangler secret put BETTER_AUTH_SECRET   # >= 32 random characters

# Optional transactional magic-link relay:
# pnpm wrangler secret put MAIL_RELAY_URL
# pnpm wrangler secret put MAIL_RELAY_SECRET

SITE_URL=https://fleethud.example.com pnpm build
pnpm wrangler deploy
```

---

## Read-Only Security & Honest Failure Design

- **Look, never touch:** `fleethud-agent` exposes only `GET /v1/health`, `/v1/host`, `/v1/activity` and `/v1/fleet`, returns `405 Method Not Allowed` on any non-GET request, needs no root privileges, and executes zero remote shell commands.
- **Honest offline states:** When a host stops answering, FleetHUD explicitly marks its units as **unverified** and renders a gap in the recorder — never leaving a stale green checkmark on screen.
- **Keychain + HTTPS enforcement:** Remote collector URLs require `https://` (`http://` is restricted to `127.0.0.1` / `localhost`), redirect credential forwarding is disabled, and Bearer tokens live exclusively in Apple Keychain and SHA-256 hashed D1 rows.
- **Strict API & MCP boundaries:** Every `/api/fleet/*` endpoint and the private `get_fleet_snapshot` MCP tool strictly require a verified session or Bearer token (`401` otherwise), with fixed-window edge rate limiting and strict cross-tenant D1 isolation.

See [`SECURITY.md`](SECURITY.md) for the full threat model and private vulnerability reporting process.

---

## Agent & Automation Endpoints

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /v1/health` (Go agent) | Optional Bearer | Liveness & `readOnly: true` status |
| `GET /v1/host` (Go agent) | Optional Bearer | Live `HostTelemetry` v1 JSON snapshot |
| `GET /v1/activity` (Go agent) | Optional Bearer | AI quota windows and running lanes on this machine |
| `GET /v1/fleet` (Go agent) | Optional Bearer | `FleetSnapshot` v1 of this machine plus every peer in the fleet file |
| `GET /api/health` (Web) | Public | Worker + D1 health check |
| `GET /openapi.json` | Public | OpenAPI 3.1 contract |
| `GET /.well-known/mcp.json` | Public | Streamable HTTP MCP discovery manifest |
| `POST /mcp` | Public demo / `401` private | JSON-RPC 2.0 MCP tools (`inspect_demo_cluster`, `simulate_host_alert`, `list_alert_rule_schema`, `generate_fleet_setup`, authenticated `get_fleet_snapshot`) |
| `POST /api/fleet/ingest` | Session or Keychain Bearer | Push real host metrics into a registered tenant host |
| `GET /api/fleet/snapshot` | Session or Keychain Bearer | Tenant-isolated `FleetSnapshot` v1 payload + synced alert rules for macOS & iOS |

---

## Repository Structure

```text
fleethud/
├── agent/                  # Zero-dependency Go 1.24 read-only collector (fleethud-agent)
├── apple/
│   ├── FleetHUDKit/        # Shared Swift 6 package (models, Darwin APIs, Keychain, SwiftUI)
│   └── FleetHUDApp/        # Xcode project (macOS MenuBarExtra, iOS app, WidgetKit, Live Activity)
├── web/                    # Astro 5 + React 19 + Tailwind v4 + Better Auth + Drizzle D1 + MCP
├── assets/brand/           # AppIcon, menu-bar template icon, favicon, OG card
├── Formula/                # Homebrew formula for the collector
├── nix/                    # Nix package, NixOS and nix-darwin modules (entry point: flake.nix)
├── docs/                   # Architecture, Cloudflare deployment, brand tokens, QA reviews
├── scripts/                # SSH installer, brand asset generator
├── CONTRIBUTING.md         # Local setup, tests, and PR guardrails
├── SECURITY.md             # Read-only security model & private disclosure
└── LICENSE                 # MIT License
```

## Contributing & License

Contributions are welcome — see [`CONTRIBUTING.md`](CONTRIBUTING.md) for local setup and verification commands.

Released under the [MIT License](LICENSE).
