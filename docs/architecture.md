# FleetHUD Architecture

## 1. Problem Statement
Solo founders and indie teams running parallel AI coding agents across multiple machines (a primary MacBook, a dedicated Linux agent box, a CI runner, and a secondary workstation) hit three recurring blind spots:
1. **Silent host pressure**: RAM/swap thrashing, full disks, crashed `systemd` or `launchd` units, and stale backups go unnoticed until an agent run fails.
2. **Subscription quota cliff**: Parallel Claude, Codex, and Gemini sessions burn 5-hour rolling windows and weekly caps unevenly, stalling lanes mid-PR.
3. **Fragmented thread visibility**: Knowing which host is running which agent lane, whether PR checks are green or failing, and jumping directly into the exact T3 Code thread takes too many window switches.

FleetHUD solves this with a single native Swift 6 / SwiftUI instrument panel on macOS (menu bar + popover + full HUD window) and iOS (app + Home Screen / Lock Screen widgets + Live Activity support).

## 2. System Topology

```text
+--------------------+      +---------------------+      +-------------------+
| Primary Mac        |      | Headless Agent Box  |      | CI / Workstation  |
| Local Darwin API   |      | fleethud-agent (Go) |      | fleethud-agent    |
| (mach/sysctl)      |      | 127.0.0.1 / Tailnet |      | (Read-only JSON)  |
+---------+----------+      +----------+----------+      +---------+---------+
          |                            |                           |
          +----------------------------+---------------------------+
                                       | HTTPS / Tailscale private network
                                       v
                     +-----------------------------------+
                     | FleetHUDKit (Swift 6 Package)     |
                     |  - TelemetryProvider adapters     |
                     |  - Strict Sendable domain models  |
                     |  - @MainActor @Observable store   |
                     |  - Sienna tactile SwiftUI views   |
                     +-----------------+-----------------+
                                       |
               +-----------------------+-----------------------+
               v                                               v
  macOS MenuBarExtra App                          iOS App + WidgetKit Extension
  (Template icon + HUD popover)                   (Fleet / Quotas / Lanes + Widgets)
               |                                               |
               +-----------------------+-----------------------+
                                       | 1-tap deep link (t3code://thread/...)
                                       v
                                   T3 Code
```

## 3. Telemetry Contract (`FleetSnapshot` v1)
All adapters normalize into a single versioned `Sendable & Codable` JSON contract:
- `schemaVersion`: `1`
- `generatedAt`: ISO-8601 UTC timestamp
- `hosts[]`: `id`, `name`, `role`, `os`, `reachability` (`online | degraded | offline`), `lastSeenAt`, `uptimeSeconds`, `cpuPercent`, `loadAverage1m`, `memoryUsedGB`, `memoryTotalGB`, `swapUsedGB`, `swapTotalGB`, `diskUsedGB`, `diskTotalGB`, `failedUnits[]`, `backup` (`state`, `lastSuccessAt`, `target`), `activeLaneCount`, `cpuHistory[]` (sparkline points)
- `hosts[].gpus[]` (optional): `name`, `utilPercent`, `memoryUsedGB`, `memoryTotalGB`, `temperatureC`
- `quotas[]`: `id`, `provider` (`claude | codex | gemini | other`), `accountLabel`, `planName`, `windowLabel`, `usedPercent`, `resetsAt`, `burnRatePerHour`, `activeLanes`, `status`
- `lanes[]`: `id`, `title`, `hostId`, `hostName`, `agentName`, `provider`, `branch`, `repo`, `state` (`running | waitingReview | blocked | idle`), `prNumber`, `prCheckState` (`passing | running | failing | none`), `updatedAt`, `t3DeepLink`

## 4. Telemetry Adapters
1. **`LocalMacTelemetryProvider`**: Native Darwin `host_statistics64`, `sysctl` (`vm.swapusage`, `vm.loadavg`, `hw.memsize`, `kern.boottime`), and `FileManager` volume attributes. Zero shell invocations, zero privileges required.
2. **`HTTPJSONTelemetryProvider`**: Pulls read-only snapshots from `fleethud-agent` or a hub (`fleethud-agent --fleet-file`, which merges its peers on `GET /v1/fleet`) over Tailscale/HTTPS with strict 4-second timeout, optional Bearer token from Keychain (never stored in code/UserDefaults), and explicit offline/stale-age degradation.
3. **`MockFleetProvider`**: Deterministic multi-host demo scenarios (`healthy`, `quotaPressure`, `degradedOffline`) powering first-run onboarding, SwiftUI previews, XCTest/Swift Testing suites, and QA fault injection.

## 5. Deep Links into T3 Code
Every lane carries a structured `t3code://thread/<threadId>?host=<hostId>` URL (validated via `DeepLinkBuilder` to allow only `t3code` or `https` schemes). Tapping a lane opens T3 Code directly on macOS or iOS; if the scheme is unregistered on a fresh device, FleetHUD copies the thread link and displays a subtle confirmation banner.

## 6. Security & Non-Goals
- **Read-only by construction**: `fleethud-agent` exposes only `GET /v1/health`, `/v1/host`, `/v1/activity` and `/v1/fleet`. No POST/PUT/DELETE endpoints, no command execution endpoints, no secret scraping.
- **No tracked secrets**: Personal hostnames, Tailscale IPs, and tokens live exclusively in local Keychain or environment variables outside git.
