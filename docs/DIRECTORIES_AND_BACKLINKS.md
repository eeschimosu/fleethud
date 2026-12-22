# FleetHUD — Directories, Launch Copy & Backlinks Dossier

> **Drafts only — never submit externally without explicit approval.**
>
> **Canonical URL:** `https://fleethud.iglustar.io`
> **GitHub Repository (MIT):** `https://github.com/eeschimosu/fleethud`
> **Privacy Policy:** `https://fleethud.iglustar.io/privacy`
> **OpenAPI 3.1 / MCP:** `https://fleethud.iglustar.io/openapi.json` · `https://fleethud.iglustar.io/.well-known/mcp.json`

---

## 1. Show HN (`news.ycombinator.com/submit`)

### Title (74 / 80 chars)
```text
Show HN: FleetHUD – Native SwiftUI & Go menu-bar/iOS monitor for AI fleets
```

### URL
```text
https://fleethud.iglustar.io
```

### First Comment (Founder Technical Context)
```text
Hi HN — I built FleetHUD because I run parallel Claude Code, Codex, and Gemini sessions across a MacBook, a headless Linux worker box, and a CI runner, and kept hitting the same three failure modes:

1. A test suite quietly eats 95% RAM/swap or fills a disk on a remote box 40 minutes before I notice.
2. One 5-hour AI quota window hits 100% while another subscription pool sits at 30%.
3. A host drops off Tailscale or a systemd backup timer fails, and dashboards either require 4 Grafana tabs or keep showing stale cached green indicators.

How FleetHUD is built (MIT open source: https://github.com/eeschimosu/fleethud):

- Zero-dependency Go collector (`fleethud-agent`): a single static binary for Linux and macOS that exposes strictly two read-only endpoints (`GET /v1/health` and `GET /v1/host`) over localhost or Tailscale, rejects non-GET requests with 405, needs no root, executes zero remote mutations, and supports constant-time Bearer auth (`FLEETHUD_AGENT_TOKEN`) plus an optional backup freshness JSON file.
- Native Swift 6 Darwin collector (`LocalMacTelemetryProvider`): reads local Mac CPU, RAM, swap, load average, uptime, and volume capacity directly via `host_statistics64`, `sysctl`, and `FileManager` — no subprocess shelling out.
- Native macOS MenuBarExtra + iOS + WidgetKit + Live Activity: one shared Swift 6 package (`FleetHUDKit`) with Keychain token storage, configurable alert rules, and 1-tap `t3code://` deep links back into active agent threads.
- Honest offline states: when a host stops answering, units explicitly flip to "unverified" and the recorder draws a gap instead of leaving an old green checkmark on screen.
- Optional self-hostable Cloud Sync Console + Agent Layer on Cloudflare Workers + D1 (`web/`): Better Auth (Passkeys + Magic Link), SHA-256 Keychain Bearer tokens, OpenAPI 3.1 (`/openapi.json`), WebMCP tools, and a Streamable HTTP MCP endpoint (`POST /mcp`).

I also deliberately made it light-mode by default (warm paper / Daylight Instrument palette with a Dark toggle) because every observability tool I looked at was dark neon.

You can try the interactive demo cockpit, night strip-chart recorder, and public MCP tools live at https://fleethud.iglustar.io without creating an account. Curious what metrics or collectors other multi-machine builders actually check from their menu bar or phone.
```

---

## 2. Product Hunt (`producthunt.com/posts/new`)

- **Name:** `FleetHUD`
- **Tagline (55 / 60 chars):** `Native Mac & iOS HUD for multi-machine AI coding fleets`
- **Website:** `https://fleethud.iglustar.io`
- **GitHub:** `https://github.com/eeschimosu/fleethud`
- **Topics:** `Developer Tools`, `Mac`, `iOS`, `Open Source`, `Artificial Intelligence`
- **Pricing:** `Open Source / Free`

### Description (249 / 260 chars)
```text
FleetHUD is an open-source Swift 6 macOS menu bar monitor, iOS app, WidgetKit companion, and zero-dependency Go collector for multi-machine AI coding setups. Track CPU, RAM, failed units, backup age, AI quota resets, and active PR lanes at a glance.
```

### Maker's First Comment
```text
Hey Product Hunt!

When you're running parallel AI coding agents across a MacBook, a Linux worker box, and a CI runner, checking four terminal windows or Grafana tabs breaks flow — and missing an OOM kill or a 5-hour quota cliff wastes hours.

FleetHUD is a native Swift 6 instrument built for that exact workflow:
- macOS MenuBarExtra popover + full HUD window (no Electron)
- iPhone app + Home Screen & Lock Screen widgets + Live Activity
- Zero-dependency read-only Go collector (`fleethud-agent`) for Linux & macOS over Tailscale or localhost
- Native Darwin `mach`/`sysctl` telemetry on your local Mac
- Daylight Instrument light mode by default, with an instant Dark toggle
- Optional self-hosted Cloudflare Workers + D1 Cloud Sync Console with Passkeys, OpenAPI 3.1, and Streamable HTTP MCP

Everything is open source under MIT (https://github.com/eeschimosu/fleethud), and you can test the live interactive cockpit and strip-chart night recorder right at https://fleethud.iglustar.io.

Would love your feedback on what collectors or AI quota providers we should add next!
```

---

## 3. AlternativeTo (`alternativeto.net`)

- **Application Name:** `FleetHUD`
- **Official Website:** `https://fleethud.iglustar.io`
- **Source Code:** `https://github.com/eeschimosu/fleethud`
- **License:** `Open Source (MIT)`
- **Platforms:** `macOS`, `iOS`, `Linux` (Go Collector), `Self-Hosted` (Cloudflare Workers + D1)
- **Tags:** `system-monitor`, `menu-bar`, `server-monitoring`, `self-hosted`, `swiftui`, `tailscale`, `ai-coding`, `devops`
- **Alternative To:** `iStat Menus`, `Netdata`, `Glances`, `Grafana`, `Uptime Kuma`, `Stats (macOS)`

### Description
```text
FleetHUD is an open-source, native Swift 6 macOS menu-bar monitor, iOS app, and WidgetKit companion paired with a zero-dependency read-only Go collector (fleethud-agent) for developers running multi-machine setups and parallel AI coding agents. It monitors CPU, RAM, swap, disk, failed systemd/launchd units, backup freshness, rolling AI quota windows (Claude, Codex, Gemini), and active agent lanes without root access, remote shell execution, or third-party tracking.
```

---

## 4. MacUpdate (`macupdate.com/submit`)

- **App Name:** `FleetHUD`
- **Short Description (118 chars):** `Native SwiftUI menu-bar & iOS telemetry monitor for Mac, Linux, and multi-machine AI coding fleets with a Go collector.`
- **Category:** `Developer Tools -> Monitoring / System Utilities`
- **License:** `Open Source (MIT)`
- **System Requirements:** `macOS 15.0 or later (Apple Silicon & Intel); iOS 18.0+ companion`
- **Homepage URL:** `https://fleethud.iglustar.io`
- **Source / Download URL:** `https://github.com/eeschimosu/fleethud`

### Full Listing Copy
```text
FleetHUD brings multi-machine server and AI coding fleet visibility straight to the macOS menu bar and iOS Lock Screen without Electron bloat or heavy browser dashboards.

Key Features:
- Native macOS MenuBarExtra popover with monochrome template icon and live host-count badge.
- Local Mac hardware vitals collected via native Darwin mach and sysctl APIs (zero subprocesses, zero root).
- Companion zero-dependency Go collector (fleethud-agent) for Linux and remote Macs exposing read-only GET endpoints (/v1/health, /v1/host) over localhost or Tailscale.
- Honest offline telemetry: unreachable hosts show units as unverified instead of stale green checkmarks.
- AI coding quota tracking across Claude, Codex, and Gemini rolling windows with live reset countdowns.
- Daylight Instrument light mode by default, with Dark and System appearance modes and Apple Keychain Bearer token storage.
- Open source (MIT) with optional self-hostable Cloudflare Workers + D1 Cloud Sync Console, OpenAPI 3.1, and MCP server.
```

---

## 5. `r/macapps` (Reddit Launch Draft)

### Post Title
```text
FleetHUD (Open Source, MIT) – Native SwiftUI macOS menu-bar & iOS monitor for multi-machine AI coding fleets
```

### Post Body
```text
I built **FleetHUD**, a native Swift 6 / SwiftUI macOS menu-bar app (plus iOS + WidgetKit companion) and a tiny zero-dependency Go collector for people running coding workloads or AI agents across multiple machines (e.g. a MacBook + Linux worker box + CI Mac).

**Live interactive demo (no signup):** https://fleethud.iglustar.io  
**Source code (MIT):** https://github.com/eeschimosu/fleethud

**Why I built it:**
- Wanted a genuinely native macOS menu-bar instrument (not an Electron wrapper or 4 pinned Grafana tabs) that opens in crisp Light mode by default (with a Dark toggle).
- Needed to catch RAM/swap spikes, failed `systemd` units, stale backups, and 5-hour AI quota resets across Claude/Codex/Gemini before overnight runs stall.
- Wanted strict read-only security: the Go agent (`fleethud-agent`) only serves `GET /v1/health` and `GET /v1/host`, returns `405` on everything else, needs no root, and runs over localhost or Tailscale. Local Mac metrics come directly from Darwin `mach`/`sysctl` APIs.
- When a node drops offline, it explicitly marks units as *unverified* rather than leaving an outdated green checkmark.

**Tech stack:** Swift 6 (`FleetHUDKit` shared package for macOS `MenuBarExtra`, iOS, WidgetKit, and Live Activity), Go 1.24 (zero external dependencies), optional self-hostable Cloudflare Workers + D1 console with Passkeys + Keychain Bearer tokens.

Everything compiles cleanly from source on macOS 15+ / Xcode with Swift 6 (`swift test` + `xcodebuild`). Feedback from fellow Mac app builders and self-hosters is very welcome!
```

---

## 6. SaaSHub (`saashub.com/submit`)

- **Name:** `FleetHUD`
- **URL:** `https://fleethud.iglustar.io`
- **Repository:** `https://github.com/eeschimosu/fleethud`
- **One-Liner:** `Native SwiftUI macOS menu-bar, iOS widget, and read-only Go telemetry monitor for multi-machine AI coding fleets.`
- **Categories:** `Server Monitoring`, `System Monitoring`, `Developer Tools`, `Open Source`, `Self-Hosted`
- **Key Features:** `Native macOS MenuBarExtra`, `iOS & Lock Screen Widgets`, `Zero-Dependency Go Collector`, `Read-Only Telemetry`, `AI Quota Countdown Tracking`, `Cloudflare Workers + D1 Self-Hosting`, `OpenAPI 3.1 & MCP Server`
- **Alternatives:** `Netdata`, `Uptime Kuma`, `Grafana`, `Glances`, `iStat Menus`

---

## 7. Draft PR — `awesome-macos` (`jaywcjlove/awesome-macos`)

- **Target Section:** `Developer Tools` or `Menu Bar Tools` (alphabetical placement)
- **PR Title:** `Add FleetHUD to Menu Bar Tools`
- **Exact Markdown Entry:**
```markdown
- [FleetHUD](https://fleethud.iglustar.io) - Native Swift 6 menu-bar & iOS monitor for multi-machine AI coding fleets with a read-only Go collector. [![Open-Source Software][oss-icon]](https://github.com/eeschimosu/fleethud) [![Freeware][freeware-icon]](https://fleethud.iglustar.io)
```
- **PR Body:**
```markdown
Adds [FleetHUD](https://fleethud.iglustar.io) ([source](https://github.com/eeschimosu/fleethud)), an MIT-licensed native Swift 6 / SwiftUI macOS menu-bar monitor (with iOS & WidgetKit companion and zero-dependency Go host collector) for tracking CPU, RAM, disk, failed units, backup freshness, and AI subscription quota resets across Mac and Linux machines.

- Native Swift 6 / SwiftUI `MenuBarExtra` (no Electron)
- MIT open source, read-only telemetry, zero tracking
- Live interactive preview at https://fleethud.iglustar.io
```

---

## 8. Draft PR — `awesome-selfhosted` (`awesome-selfhosted/awesome-selfhosted`)

- **Target Category:** `Monitoring` (`software/fleethud.yml` in `awesome-selfhosted-data`, which generates the README list)
- **PR Title:** `Add FleetHUD`
- **Rendered Markdown Line (for reference):**
```markdown
- [FleetHUD](https://fleethud.iglustar.io) - Native macOS menu-bar and iOS monitor paired with a zero-dependency read-only Go host collector and self-hostable Cloudflare Workers + D1 sync console for multi-machine developer and AI coding fleets. ([Demo](https://fleethud.iglustar.io), [Source Code](https://github.com/eeschimosu/fleethud)) `MIT` `Go/Swift`
```
- **Draft `awesome-selfhosted-data` YAML (`software/fleethud.yml`):**
```yaml
name: FleetHUD
website_url: https://fleethud.iglustar.io
source_code_url: https://github.com/eeschimosu/fleethud
demo_url: https://fleethud.iglustar.io
description: Native macOS menu-bar and iOS monitor paired with a zero-dependency read-only Go collector and self-hostable sync console for multi-machine developer and AI coding fleets.
licenses:
  - MIT
platforms:
  - Go
  - Swift
  - Nodejs
tags:
  - Monitoring
```
- **PR Body:**
```markdown
Adds **FleetHUD** to Monitoring:

- **License:** MIT (`LICENSE` at repo root)
- **Self-hosted components:**
  1. Zero-dependency read-only Go collector (`fleethud-agent`, `GET /v1/health` and `GET /v1/host`, Linux & macOS)
  2. Optional self-hostable Cloud Sync Console (Astro + Drizzle D1 + Better Auth with `wrangler.example.jsonc`)
  3. Native Swift 6 macOS menu bar & iOS/WidgetKit client
- **Live demo (no login required):** https://fleethud.iglustar.io
```
