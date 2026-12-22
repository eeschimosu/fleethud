# Live E2E & Human-Role QA Review

All checks were executed live against built binaries on macOS (Xcode 27.3 / Swift 6.4.4, Go 1.27.4, Astro 5.18.2 / pnpm 12.9) and visually verified on **iPhone 17 Pro (iOS 26.4 Simulator)** via T3 `device_*` tools and across desktop (`1440x900`) and mobile (`390x844`) web viewports.

## Role 1: Solo Founder Away From Desk (iPhone 17 Pro Simulator)
- **Goal**: Glance at fleet RAM pressure, backup freshness, and AI subscription quota burn/reset countdowns in under 5 seconds on mobile.
- **Verified Flows**:
  - Launched `com.fleethud.app` on iPhone 17 Pro Simulator.
  - Confirmed top summary tiles (`4/4` hosts, `64%` peak quota, `4 active` lanes) and per-host CPU/RAM/Disk segmented meters + sparklines are legible in warm cream daylight contrast.
  - Tapped `worker-01` card -> inspected Host Detail sheet (CPU, Memory `42.6 / 64 GB`, Swap `1.1 / 16 GB`, Disk `340 / 1000 GB`, `0 failed` units, `Fresh` backup, and active lanes with `T3` deep links).
  - Switched to `Quotas` tab -> verified all 4 pools (`Claude Max A`, `Claude Max B`, `Codex Pro`, `Gemini Ultra`) show remaining runway (`2.5h runway @ 14%/h`) and rolling reset countdowns (`Resets in 1h 41m`).
- **Verdict**: Pass. Zero clutter, instant scan speed, native iOS 26 Liquid Glass tab bar aligns cleanly over Sienna cream ground.

## Role 2: Developer Watching 6 Parallel Agent Lanes (macOS Menu Bar & Lanes View)
- **Goal**: Track 6 active threads across `macbook-m4`, `worker-01`, and `ci-node`, check PR CI state, and jump into a thread in one tap.
- **Verified Flows**:
  - Built native `FleetHUDMac.app` (`FleetHUD-macOS` scheme) with `MenuBarExtra(.window)`, monochrome `MenuBarIcon` template glyph, host selector strip, compact vitals, quota bars, and active lane rows.
  - Verified `Lanes` tab on iOS Simulator showing all 6 parallel lanes (`PR #142`, `#143`, `#889`, `#57`, `#144`, `#311`), segmented filter (`All / Running / Attention`), and `T3` deep-link buttons validated by `DeepLinkBuilder` (`t3code://thread/<id>?host=<hostId>`).
  - Verified live Go read-only collector (`fleethud-agent`) returns real Darwin CPU, RAM, swap, disk, and uptime JSON on `GET /v1/host` and rejects `POST /v1/host` with `HTTP 405`.
- **Verdict**: Pass.

## Role 3: Skeptic / QA Engineer Testing Offline & Disconnected Failure States
- **Goal**: Break assumptions by triggering an unreachable host, failed `systemd` units, stale/failed backups, invalid collector URLs, and tight mobile viewports.
- **Defects Found & Fixed Live**:
  1. **Offline host falsely showed green "Units clean"**: During the live `Host Offline` fault drill on iPhone 17 Pro (`fleethud://scenario/offline`), unreachable `ci-node` rendered `"Units clean"` with a green checkmark because `failedUnits` was empty. **Fix**: Updated `HostInstrumentRow`, `HostDetailView`, `MenuBarPopoverView`, and `FleetWorkbench.tsx` to display `"Units unknown"` / `"Units unverified"` in muted ink whenever a host is `.offline`. Rebuilt, reinstalled, and visually verified fixed on iPhone 17 Pro Simulator.
  2. **Healthy fleet severity escalated by normal running PR checks**: `Swift Testing` caught `AgentLane.severity` elevating overall fleet health to `.warning` while CI was still running on a healthy PR. **Fix**: Scoped lane alert escalation strictly to `.blocked` or `.failing` CI checks; re-ran `swift test` (8/8 passing).
  3. **Mobile 390px web header nav wrap**: Visual check at `390x844` caught `"Go Agent"` wrapping onto two lines next to the `FleetHUD` wordmark. **Fix**: Added `whitespace-nowrap`, tightened mobile nav links (`Telemetry`, `Agent` on `<640px`), and confirmed zero horizontal overflow (`scrollWidth === innerWidth === 390`).
- **Verdict**: Pass after fixes. All automated suites (`swift test`, `go test -race ./...`, `go vet ./...`, `oxlint`, `astro check`, `astro build`, `xcodebuild` macOS + iOS + WidgetKit) green.

## Phase 2 Fresh-Eyes Audit, Production Auth & Playwright E2E Verification
- **Real Bugs Found & Fixed**:
  1. **Missing Keychain Bearer Auth in Swift Collector Client**: `FleetStore` previously instantiated `HTTPJSONTelemetryProvider` without passing any Bearer token and offered no Keychain storage UI. Added `KeychainTokenStore` (`Security.framework`, zero secrets in `UserDefaults`), wired Keychain token persistence/rotation into `FleetStore` & `Source` tab, and verified token lifecycle via Swift Testing (`10/10` tests passing).
  2. **Missing RAM/Disk/CPU Pressure Alerts & Hardcoded Thresholds**: Added configurable `AlertRuleSet` (`Sendable & Codable`) evaluated across `HostTelemetry.severity(rules:)` and `FleetSnapshot.alerts(rules:)`, emitting explicit RAM/Disk/CPU pressure alerts and exposing live threshold controls in SwiftUI.
  3. **In-Flight Refresh Race on Source Switch & First-Tick Local CPU**: Cancelled in-flight refresh tasks on source switches in `FleetStore`, skipped redundant demo polling ticks, and used load-normalized CPU on first local Darwin tick before Mach delta exists.
  4. **Go Collector Probe Timeouts & Swap Unit Parsing**: Enforced 2-second `context.WithTimeout` on all macOS/Linux probe commands and fixed `parseDarwinSwap` to handle `M`, `G`, and `K` suffixes cleanly.
- **Production Auth & Tenant Isolation (Better Auth + Drizzle D1 + Cloudflare Workers)**:
  - Protected `/console` and `/api/fleet/*` with `better-auth` + `@better-auth/passkey` + Email/Password + Magic Link (configurable `MAIL_RELAY_URL` with clean preview fallback when `MAIL_RELAY_URL` or `MAIL_RELAY_SECRET` is unset).
  - Verified in Playwright E2E (`4/4` passing): strict `401` on all unauthenticated `/api/fleet/*` endpoints, full signup/CRUD/Bearer `GET /api/fleet/snapshot` token verification, magic-link preview roundtrip, and cross-tenant isolation (User B sees 0 of User A's records and cross-user `DELETE` returns `404`).
  - Visually verified Playwright screenshots at `1440x900` desktop and `390x844` mobile (`scrollWidth <= innerWidth`, zero console/page errors).
