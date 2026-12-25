# Positioning & Roadmap

> Background thinking. The current offer and launch steps are in [`LAUNCH_PACK.md`](LAUNCH_PACK.md).

## 1. Positioning
- **Category**: Native Apple telemetry HUD for multi-machine AI coding fleets.
- **Core Hook**: *"See every machine, every AI quota window, and every active agent lane in one glanceable macOS menu bar and iOS widget."*
- **Target Audience**:
  1. Solo founders running Claude Code, Codex, Gemini CLI, or T3 Code across a MacBook + Linux VPS/mini-PC + CI box.
  2. Power developers running 4 to 8 parallel agent worktrees who hate discovering a stalled quota or OOM host 40 minutes late.
  3. Homelab & Tailscale builders who want native SwiftUI polish instead of heavy Grafana tabs.

## 2. Differentiation
- **Native Swift 6 / SwiftUI**: Instant launch, real macOS MenuBarExtra + iOS Widgets + Lock Screen gauges.
- **Read-only Go agent**: Single static binary, zero root privileges, one machine can act as hub for the rest, works over Tailscale with zero cloud telemetry dependency.
- **Warm Sienna Instrument UI**: Stands apart visually on social feeds saturated with dark purple neon dashboards.

## 3. Launch Sequencing (Zero-Spend Day-1 -> Public Beta)
1. **Stage 0 (Now)**: Open-source `fleethud-agent` (MIT) + interactive web workbench on Cloudflare + TestFlight waitlist capture.
2. **Stage 1 (TestFlight Alpha — 50 builders)**: Share a 20-second screen recording on X showing 4 hosts, live quota countdowns, and a 1-tap jump from iOS Lock Screen into a T3 Code PR lane.
3. **Stage 2 (Show HN + Reddit r/LocalLLaMA & r/MacApps)**: Technical post titled *"Show HN: FleetHUD – Native SwiftUI menu-bar & iOS monitor for multi-machine AI coding setups"* linking directly to the Go agent repo and live interactive HUD demo.
4. **Stage 3 (Monetization — Optional)**:
   - **Open Core Free**: Unlimited local Mac telemetry + up to 2 remote hosts + open-source Go agent.
   - **Fleet Pro (€29 one-time, or €49/yr with the All-Access pass)**: Unlimited remote hosts, iOS Widgets & Live Activities, quota burn forecasting, multi-subscription tracking, and push alerts for failed units/stale backups.

## 4. Ready-to-Review Launch Assets
- Interactive landing page at `web/` with live scenario switching.
- High-contrast Sienna OG card (`assets/brand/og-image.webp`, with a PNG copy) sized for X / HN / Discord unfurls.
- Clean iOS Simulator & macOS menu-bar screenshots verified across light daylight surfaces.
