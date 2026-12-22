import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// Light is the product default. Dark and System are opt-in from the Source tab.
public enum AppAppearance: String, CaseIterable, Identifiable, Sendable {
    case light = "Light"
    case dark = "Dark"
    case system = "System"

    public static let storageKey = "fleethud.appearance"

    public var id: String { rawValue }

    public var colorScheme: ColorScheme? {
        switch self {
        case .light: .light
        case .dark: .dark
        case .system: nil
        }
    }
}

private struct AppAppearanceModifier: ViewModifier {
    @AppStorage(AppAppearance.storageKey) private var appearance: AppAppearance = .light

    func body(content: Content) -> some View {
        content.preferredColorScheme(appearance.colorScheme)
    }
}

/// Warm paper, white instrument faces, graphite ink, one burnt-sienna control colour.
/// Same values as `web/src/styles/global.css`. Every text token clears 4.5:1 on every surface
/// in both appearances (asserted in `SiennaThemeTests`).
public enum SiennaTheme {
    public struct Pair: Sendable {
        public let light: UInt32
        public let dark: UInt32
    }

    public enum Palette {
        public static let canvas = Pair(light: 0xF4F1EA, dark: 0x191714)
        public static let surface = Pair(light: 0xFBF9F5, dark: 0x211E1A)
        public static let surfacePure = Pair(light: 0xFFFFFF, dark: 0x2A2621)
        public static let selection = Pair(light: 0xEAE5DB, dark: 0x342F29)
        public static let meterTrack = Pair(light: 0xDDD6C9, dark: 0x453F37)
        public static let hairline = Pair(light: 0xDED8CC, dark: 0x3A352E)
        public static let inkPrimary = Pair(light: 0x1B1916, dark: 0xF5F1E9)
        public static let inkBody = Pair(light: 0x45403A, dark: 0xCFC8BC)
        public static let inkSecondary = Pair(light: 0x635C53, dark: 0xABA294)
        public static let accent = Pair(light: 0xB4492B, dark: 0xE8825F)
        public static let onAccent = Pair(light: 0xFFFFFF, dark: 0x1B1916)
        public static let accentText = Pair(light: 0x9C3D22, dark: 0xF09777)
        public static let ok = Pair(light: 0x3F6212, dark: 0xA3C46A)
        public static let okFill = Pair(light: 0x55801F, dark: 0x8DB04F)
        public static let warn = Pair(light: 0x7A4B00, dark: 0xEBB04E)
        public static let warnFill = Pair(light: 0xA06300, dark: 0xE0A03A)
        public static let crit = Pair(light: 0xB01E28, dark: 0xFF9189)
        public static let critFill = Pair(light: 0xC9303A, dark: 0xF2655F)
    }

    public static let canvas = dynamic(Palette.canvas)
    public static let surface = dynamic(Palette.surface)
    public static let surfacePure = dynamic(Palette.surfacePure)
    public static let selection = dynamic(Palette.selection)
    public static let meterTrack = dynamic(Palette.meterTrack)
    public static let hairline = dynamic(Palette.hairline)

    public static let inkPrimary = dynamic(Palette.inkPrimary)
    public static let inkBody = dynamic(Palette.inkBody)
    public static let inkSecondary = dynamic(Palette.inkSecondary)

    /// Filled controls. Put `onAccent` on top; use `accentText` when the accent is the text itself.
    public static let accent = dynamic(Palette.accent)
    public static let onAccent = dynamic(Palette.onAccent)
    public static let accentText = dynamic(Palette.accentText)

    /// Status text and symbols.
    public static let sage = dynamic(Palette.ok)
    public static let amber = dynamic(Palette.warn)
    public static let crimson = dynamic(Palette.crit)

    /// The Dynamic Island is black in both appearances, so it needs the dark accent at all times.
    public static let accentOnBlack = color(Palette.accentText.dark)

    public static func color(for severity: FleetHealthSeverity) -> Color {
        switch severity {
        case .healthy: sage
        case .warning: amber
        case .critical: crimson
        }
    }

    /// Dots, meters, and sparklines.
    public static func fill(for severity: FleetHealthSeverity) -> Color {
        switch severity {
        case .healthy: dynamic(Palette.okFill)
        case .warning: dynamic(Palette.warnFill)
        case .critical: dynamic(Palette.critFill)
        }
    }

    /// Normal load stays sage. Colour changes only when a reading nears its limit.
    public static func severity(forMeterPercent percent: Double) -> FleetHealthSeverity {
        if percent >= 88 { return .critical }
        if percent >= 74 { return .warning }
        return .healthy
    }

    public static func color(for prState: PRCheckState) -> Color {
        switch prState {
        case .passing: sage
        case .running: amber
        case .failing: crimson
        case .none: inkSecondary
        }
    }

    private static func dynamic(_ pair: Pair) -> Color {
        #if canImport(UIKit)
        Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(color(pair.dark)) : UIColor(color(pair.light)) })
        #else
        Color(nsColor: NSColor(name: nil) { appearance in
            appearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? NSColor(color(pair.dark)) : NSColor(color(pair.light))
        })
        #endif
    }

    private static func color(_ hex: UInt32) -> Color {
        Color(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

public struct SiennaSurfaceModifier: ViewModifier {
    public let cornerRadius: CGFloat
    public let fill: Color
    public let borderColor: Color

    public init(cornerRadius: CGFloat = 14, fill: Color = SiennaTheme.surface, borderColor: Color = SiennaTheme.hairline) {
        self.cornerRadius = cornerRadius
        self.fill = fill
        self.borderColor = borderColor
    }

    public func body(content: Content) -> some View {
        content
            .background(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .fill(fill)
            )
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .strokeBorder(borderColor, lineWidth: 1)
            )
    }
}

public extension View {
    func siennaCard(
        cornerRadius: CGFloat = 14,
        fill: Color = SiennaTheme.surface,
        borderColor: Color = SiennaTheme.hairline
    ) -> some View {
        modifier(SiennaSurfaceModifier(cornerRadius: cornerRadius, fill: fill, borderColor: borderColor))
    }
}

public extension View {
    /// Applies the appearance chosen in the Source tab. Use once per scene root.
    func fleetAppearance() -> some View {
        modifier(AppAppearanceModifier())
    }
}
