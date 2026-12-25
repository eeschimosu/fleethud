# FleetHUD — App Store Launch Pack (macOS & iOS)

> **Status:** Staged metadata & unsigned Release builds verified for macOS 15+ and iOS 18+ (WidgetKit & Live Activity). Before submitting to App Store Review: (1) configure Apple Distribution code signing in Xcode and run a signed archive, and (2) replace the web-rendered marketing previews in `docs/screenshots/` with native Simulator/macOS app captures per App Store Guideline 2.3. Do not submit without explicit go-ahead.

---

## 1. App Store Connect Metadata (Shared iOS & macOS)

| Field | Value | Constraint Check |
|---|---|---|
| **App Name** | `FleetHUD` | 8 / 30 chars |
| **Subtitle** | `AI Coding Fleet & Node HUD` | 26 / 30 chars |
| **Primary Category** | `Developer Tools` (`public.app-category.developer-tools`) | Valid on iOS & macOS |
| **Secondary Category** | `Utilities` | Valid on iOS & macOS |
| **Bundle ID (iOS)** | `com.fleethud.app` | Matches `project.pbxproj` |
| **Bundle ID (WidgetKit)** | `com.fleethud.app.widget` | Matches `project.pbxproj` |
| **Bundle ID (macOS)** | `com.fleethud.macos` | Matches `project.pbxproj` |
| **Version / Build** | `0.3.0` (Build `2`) | Aligned across iOS, Widget, macOS |
| **Age Rating** | `4+` (No objectionable content) | Clean |
| **Pricing** | Open Core Free (or paid pro tier per release decision) | Configurable in ASC |
| **Support URL** | `https://fleethud.iglustar.io` | Live (`HTTP 200`) |
| **Marketing URL** | `https://fleethud.iglustar.io` | Live (`HTTP 200`) |
| **Privacy Policy URL** | `https://fleethud.iglustar.io/privacy` | Live (`HTTP 200`) |
| **Export Compliance** | `ITSAppUsesNonExemptEncryption = false` | Declared in iOS & macOS `Info.plist` |

### Keywords (98 / 100 characters)
```text
claude,codex,gemini,server,monitor,ssh,tailscale,devops,homelab,cpu,ram,systemd,widget,menubar,hud
```

### Promotional Text (156 / 170 characters)
```text
Watch every Mac, Linux worker, AI quota reset, and active agent lane from your macOS menu bar and iPhone Lock Screen. Local-first, read-only, zero tracking.
```

### Full Description (macOS & iOS)
```text
Know before your AI coding agents stall.

Running parallel Claude, Codex, or Gemini sessions across a MacBook, a Linux worker box, and a CI runner creates three recurring blind spots: silent RAM and disk pressure, uneven subscription quota cliffs, and failed systemd or launchd daemons you only notice forty minutes late.

FleetHUD puts your entire multi-machine coding fleet into one native Swift 6 instrument — in your macOS menu bar, on your iPhone, and on your Lock Screen.

WHAT FLEETHUD MONITORS
• Machine vitals at a glance: CPU load, RAM pressure, swap usage, disk capacity, uptime, and sparkline trends across macOS and Linux nodes.
• Honest failure states: When a host stops answering, FleetHUD marks its units as unverified instead of leaving a stale green checkmark on screen.
• Service & backup health: Surface failed systemd units and stale or failed backups immediately.
• AI subscription quota runway: Track 5-hour and weekly windows across multiple Claude and Codex accounts with live reset countdowns, and add any other provider through a small JSON file.
• Active coding lanes: See which machine is running each branch and pull request, check CI status, and jump straight back into the thread with one tap.

BUILT NATIVE, LOCAL-FIRST, AND READ-ONLY
• Native Swift 6 & SwiftUI: Fast launch, low memory footprint, macOS MenuBarExtra popover with monochrome template glyph, iOS app, Home Screen & Lock Screen widgets, and Live Activity.
• Daylight Instrument design: Light by default for crisp daytime readability, with instant Dark and System appearances in Source settings.
• Zero shell execution: Reads local Mac vitals directly through native Darwin mach and sysctl APIs. Connects to remote Linux or macOS nodes via the open-source, zero-dependency Go collector (fleethud-agent) exposing read-only GET endpoints over localhost or Tailscale.
• Apple Keychain security: Optional Bearer tokens are stored exclusively in Apple Keychain — never in plaintext preferences.
• Zero tracking: No third-party analytics, no ad SDKs, and no account required. Open source under the MIT License.
```

### What's New in This Version (`0.3.0`)
```text
Initial release of FleetHUD for macOS and iOS:
• Native macOS menu bar popover and full HUD window
• iPhone app with Fleet, Quotas, Lanes, and Source tabs
• Home Screen widgets, Lock Screen gauges, and Live Activity support
• Native Darwin local Mac telemetry and read-only HTTP/HTTPS collector adapter
• Configurable CPU, RAM, disk, swap, and quota alert thresholds
• Daylight Instrument Light mode (default) with Dark and System appearance options
```

---

## 2. App Privacy (App Store Connect Nutrition Label)

### Tracking & Third-Party SDKs
- **Do you or your third-party partners collect data from this app?**
  - **Local / Self-Hosted Mode (Default):** **No** — *"Data Not Collected"*.
  - **If enabling optional hosted Cloud Sync account creation inside the app flow:** Select **Yes** -> **Contact Info: Email Address** and **Name** (Purpose: *App Functionality* only; Linked to User: *Yes*; Used for Tracking: *No*).
- **Tracking (`NSPrivacyTracking`):** `false` (zero IDFA, zero ad networks, zero analytics SDKs).

### Required Reason APIs (`PrivacyInfo.xcprivacy`)
Bundled in [`apple/FleetHUDKit/Sources/FleetHUDKit/PrivacyInfo.xcprivacy`](../apple/FleetHUDKit/Sources/FleetHUDKit/PrivacyInfo.xcprivacy):
- `NSPrivacyAccessedAPICategoryUserDefaults` — Reason **`CA92.1`** (persisting user appearance preference).
- `NSPrivacyAccessedAPICategorySystemBootTime` — Reason **`35F9.1`** (displaying local Mac uptime via `ProcessInfo.processInfo.systemUptime`).
- `NSPrivacyAccessedAPICategoryDiskSpace` — Reason **`85F4.1`** (displaying local volume capacity via `URLResourceKey.volumeTotalCapacityKey` / `volumeAvailableCapacityKey`).

### Mac App Store Entitlements & Info.plist Checklist
- [`apple/FleetHUDApp/macOS/FleetHUDMac.entitlements`](../apple/FleetHUDApp/macOS/FleetHUDMac.entitlements):
  - `com.apple.security.app-sandbox` = `true`
  - `com.apple.security.network.client` = `true`
- [`apple/FleetHUDApp/macOS/Info.plist`](../apple/FleetHUDApp/macOS/Info.plist):
  - `LSApplicationCategoryType` = `public.app-category.developer-tools`
  - `ITSAppUsesNonExemptEncryption` = `false`
- [`apple/FleetHUDApp/iOS/Info.plist`](../apple/FleetHUDApp/iOS/Info.plist):
  - `ITSAppUsesNonExemptEncryption` = `false`
  - `NSSupportsLiveActivities` = `true`
  - All 4 iPad multitasking orientations declared (`UISupportedInterfaceOrientations~ipad`).

---

## 3. App Review Notes (Copy-Paste into App Store Connect)

```text
Thank you for reviewing FleetHUD!

No account, sign-in, or external server is required to test every feature of FleetHUD.

How to test immediately (Demo Mode):
1. Launch FleetHUD (on macOS, click the FleetHUD meter icon in the menu bar and optionally click "Open HUD"; on iOS, the main dashboard opens directly).
2. By default on first launch, FleetHUD starts in "Demo Fleet" mode ("All Green") with 4 live simulated hosts (macbook-m4, worker-01, ci-node, linux-desk), AI quota reset countdowns, and active coding lanes.
3. Tap any host row to inspect full CPU, RAM, swap, disk, service unit, and backup details.
4. Switch across the Fleet, Quotas, Lanes, and Source tabs.
5. In the Source tab, you can:
   - Switch demo scenarios between "All Green", "Quota Burn", and "Host Offline" to verify critical alerts and offline unverified-unit handling.
   - Switch to "This machine (read-only Darwin API)" on macOS to view live read-only local machine CPU, memory, swap, disk, and uptime via Darwin APIs.
   - Adjust CPU, RAM, swap, disk, and quota alert thresholds (persisted locally across relaunches).
   - Toggle Appearance between Light (default), Dark, and System.

Optional deep-link test URLs on iOS (paste into Safari):
- fleethud://scenario/quota
- fleethud://scenario/offline
- fleethud://tab/quotas

Optional Remote Collector / Cloud Sync:
Users who self-host the open-source read-only Go collector (fleethud-agent) or the optional Cloud Sync Console at https://fleethud.iglustar.io/console can enter their collector HTTPS URL and optional Keychain Bearer token in the Source tab. This is strictly optional and not required for core app functionality.

FleetHUD is strictly read-only, executes no remote shell commands, and contains zero third-party analytics or tracking SDKs. Source code is publicly inspectable at https://github.com/eeschimosu/fleethud.
```

---

## 4. Marketing & Layout Preview Screenshots (`docs/screenshots/`)

Generated from the live FleetHUD interactive Daylight Instrument web cockpit at crisp Retina resolution for marketing & layout planning. **Note (App Store Guideline 2.3):** Capture native macOS window / iOS Simulator screenshots of the signed app build before final App Store Connect submission.

### macOS Showcase (16:9 — `2560 × 1440`)
| File | Scene |
|---|---|
| [`docs/screenshots/macos-01-cockpit-light.png`](screenshots/macos-01-cockpit-light.png) | Daylight Instrument light-mode hero, macOS menu-bar popover, and iPhone quota cockpit (`All green`) |
| [`docs/screenshots/macos-02-offline-alert.png`](screenshots/macos-02-offline-alert.png) | `Host offline` fault drill showing honest `"Units unverified (offline)"` and failed systemd units |
| [`docs/screenshots/macos-03-night-recorder.png`](screenshots/macos-03-night-recorder.png) | Scrollable strip-chart Night Recorder + iPhone Lock Screen synced at `02:03` with offline gap |
| [`docs/screenshots/macos-04-dark-mode.png`](screenshots/macos-04-dark-mode.png) | Dark mode toggle on the interactive multi-machine fleet workbench |

### iPhone 6.9" Display Showcase (`1320 × 2868` — App Store 6.9" Pro Max Spec)
| File | Scene |
|---|---|
| [`docs/screenshots/ios-6.9-01-fleet-light.png`](screenshots/ios-6.9-01-fleet-light.png) | 6.9" Light-mode mobile cockpit & live host status cards |
| [`docs/screenshots/ios-6.9-02-quota-burn.png`](screenshots/ios-6.9-02-quota-burn.png) | 6.9" `Quota burn` critical alert banner & AI rolling window reset timers |
| [`docs/screenshots/ios-6.9-03-widgets.png`](screenshots/ios-6.9-03-widgets.png) | 6.9" Light & Dark Home Screen widget previews and native iPhone capabilities |
| [`docs/screenshots/ios-6.9-04-dark-mode.png`](screenshots/ios-6.9-04-dark-mode.png) | 6.9" Dark mode mobile telemetry cockpit |
