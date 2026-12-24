# Brand & Visual Identity Specification

## 1. Visual Direction: Daylight Instrument
Warm paper, white instrument faces, graphite ink, and one burnt-sienna control colour. FleetHUD is **light by default** on the web and in the app, whatever the OS prefers. Dark is a choice the user makes: the header toggle on the web (stored in `localStorage` as `fleethud-theme`), Source > Appearance in the app. Widgets follow the system.

Rules that keep it from drifting:
- Status colour appears only on data. Normal load is sage; amber starts at 74%, red at 88%.
- The product is in the first viewport. Never a hero of text alone.
- Sentence case. No uppercase mono eyebrows, chip rows, section numbering, or cockpit jargon.
- One filled button per section, and no cards inside cards.
- Missing data is shown as missing ("units unverified", a gap in the chart), never as the last good value.

## 2. Colour Tokens
One table for `web/src/styles/global.css` and `SiennaTheme.swift`. Text tokens clear 4.5:1 on every surface in both themes; `SiennaThemeTests` and the Playwright contrast sweep enforce it.

| Swift | CSS | Light | Dark | Role |
|---|---|---|---|---|
| `canvas` | `--ground` | `#F4F1EA` | `#191714` | Page and app ground |
| `surface` | `--surface-1` | `#FBF9F5` | `#211E1A` | Raised bands, native cards |
| `surfacePure` | `--surface-2` | `#FFFFFF` | `#2A2621` | Instrument faces, inputs |
| `selection` | `--surface-3` | `#EAE5DB` | `#342F29` | Segmented control wells, hover |
| `meterTrack` | `--track` | `#DDD6C9` | `#453F37` | Unfilled meter segments |
| `hairline` | `--hairline` | `#DED8CC` | `#3A352E` | 1px dividers |
| `inkPrimary` | `--ink-1` | `#1B1916` | `#F5F1E9` | Titles, readings |
| `inkBody` | `--ink-2` | `#45403A` | `#CFC8BC` | Body copy |
| `inkSecondary` | `--ink-3` | `#635C53` | `#ABA294` | Metadata |
| `accent` | `--accent` | `#B4492B` | `#E8825F` | Filled controls (text on it: `onAccent`) |
| `accentText` | `--accent-text` | `#9C3D22` | `#F09777` | Links and accent text |
| `sage` | `--ok` | `#3F6212` | `#A3C46A` | Healthy text (fill `#55801F` / `#8DB04F`) |
| `amber` | `--warn` | `#7A4B00` | `#EBB04E` | Near a limit (fill `#A06300` / `#E0A03A`) |
| `crimson` | `--crit` | `#B01E28` | `#FF9189` | Act now (fill `#C9303A` / `#F2655F`) |

## 3. Typography
- **Native Apple Apps (SwiftUI)**: SF Pro / SF Compact Rounded for headings and UI labels, with `.monospacedDigit()` on every telemetry metric, countdown, and percentage.
- **Marketing Web (Astro)**: Plus Jakarta Sans (weights 500, 600, 700, 800) with `font-variant-numeric: tabular-nums`, paired with JetBrains Mono only for commands, JSON, and deep links (2 families total).

## 4. Iconography & Brand Assets
All generated assets live under `assets/brand/` and are mirrored into the Xcode Asset Catalog and `web/public/`:
- **App Icon (`AppIcon-1024.png`)**: Warm cream milled dial plate with a rounded anodized border, three ascending sienna-to-sage precision telemetry bars, and a crisp status indicator dot representing a 4-node fleet.
- **macOS Menu Bar Template Icon**: Pure monochrome vector glyph (`18pt @1x/@2x/@3x`, `.isTemplate = true`) — 3 crisp telemetry bars + top pulse dot so macOS tints it automatically on light and dark menu bars.
- **Web Favicon (`favicon.svg`, `favicon.png`)**: Matching simplified mark legible at 16x16.
- **Studio hero (`web/public/studio/hero-light.webp`, `hero-dark.webp`, `1920x1080`)**: One laptop on one desk, in daylight and in the evening. The site shows the one that fits the theme, the README the one that fits the reader's system.
- **Open Graph Card (`og-image.webp`, `1200x630`, with a PNG copy)**: The same desk in daylight, with the wordmark and the headline of the site.
- **Demo video and launch slides (`web/public/samples/`, `docs/launch-gallery/`)**: 15 seconds at 1920x1080 with quiet synthesized sound, and five 1270x760 slides. `web/scripts/render-launch-media.mjs` rebuilds them from the running site.

The desks and the shelf in `assets/brand/studio/` were generated with Gemini, and every display is empty. `web/scripts/render-studio.mjs` puts a screenshot of the running demo on it, so the interface and its text are never generated. Run the script again after the demo widget changes.
