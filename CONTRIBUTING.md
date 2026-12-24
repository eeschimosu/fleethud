# Contributing to FleetHUD

Thanks for your interest in improving FleetHUD. This repository contains four tightly integrated components:

- `agent/` — Zero-dependency Go 1.24 read-only host telemetry collector (`fleethud-agent`)
- `apple/FleetHUDKit/` — Shared Swift 6 package (models, Darwin collector, Keychain store, alert rules, SwiftUI views)
- `apple/FleetHUDApp/` — Xcode project for the macOS Menu Bar app, iOS app, WidgetKit extension, and Live Activity
- `web/` — Astro 5 + React 19 + Tailwind v4 landing page, interactive cockpit, Cloud Sync Console (Better Auth + Drizzle D1), OpenAPI 3.1, and Streamable HTTP MCP server

## Core Design Guardrails

Before opening a PR, please keep these invariants in mind:

1. **Read-only telemetry by construction:** `fleethud-agent` exposes only `GET /v1/health`, `/v1/host`, `/v1/activity` and `/v1/fleet`. Do not add mutating endpoints, remote command execution, or secret scraping.
2. **Honest offline states:** When a host is unreachable, display units and vitals as unverified/missing — never leave stale green checkmarks on screen.
3. **Light-by-default Daylight Instrument UI:** Both the web app and native Apple apps default to Light mode with an explicit Light/Dark toggle and WCAG AA (`>= 4.5:1`) text contrast in both modes.
4. **Zero secrets or personal infrastructure:** Never commit tokens, private IPs, Tailscale hostnames, Apple team IDs, or personal paths. All fixtures must use generic synthetic names (e.g., `macbook-m4`, `worker-01`, `ci-node`, `linux-desk`).

## Local Development & Verification

### 1. Go Read-Only Agent (`agent/`)
```bash
cd agent
go vet ./...
go test -race -v ./...
go build ./cmd/fleethud-agent
```

### 2. Swift 6 Package & Apple Apps (`apple/`)
Requires macOS 15+ and Xcode with Swift 6 support.

```bash
# Shared Swift 6 package tests
cd apple/FleetHUDKit
swift test

# Build macOS Menu Bar app (unsigned)
cd ../FleetHUDApp
xcodebuild -project FleetHUD.xcodeproj \
  -scheme FleetHUD-macOS \
  -configuration Debug \
  build CODE_SIGNING_ALLOWED=NO

# Build iOS + WidgetKit Simulator app (unsigned)
xcodebuild -project FleetHUD.xcodeproj \
  -scheme FleetHUD-iOS \
  -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -configuration Debug \
  build CODE_SIGNING_ALLOWED=NO
```

### 3. Web Landing Page & Cloud Console (`web/`)
Requires Node 24+ and `pnpm` 12+.

```bash
cd web
pnpm install
pnpm fmt:check
pnpm check        # runs oxlint + astro check
pnpm build
pnpm test:unit    # playground simulation and setup generator, checked against the real agent
pnpm test:e2e     # Playwright E2E across Light/Dark, desktop/mobile, auth & MCP
```

## Pull Request Checklist

- [ ] Changes stay focused and scoped to the issue or feature.
- [ ] All relevant test suites pass (`go test -race`, `swift test`, `pnpm check`, `pnpm test:e2e`).
- [ ] Additive D1 SQL migrations only (never rewrite or drop columns in existing migrations under `web/drizzle/`).
- [ ] `gitleaks detect --source .` reports zero findings.
- [ ] Documentation (`README.md`, `docs/`) updated if flags, endpoints, or env vars changed.
