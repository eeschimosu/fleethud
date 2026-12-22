import Foundation
import Testing
@testable import FleetHUDKit

@Suite("Sienna theme")
struct SiennaThemeTests {
    private typealias P = SiennaTheme.Palette

    private func luminance(_ hex: UInt32) -> Double {
        func channel(_ shift: UInt32) -> Double {
            let c = Double((hex >> shift) & 0xFF) / 255
            return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
    }

    private func contrast(_ a: UInt32, _ b: UInt32) -> Double {
        let (x, y) = (luminance(a), luminance(b))
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    @Test("Text tokens clear 4.5:1 on every surface in light and dark")
    func textContrast() {
        let grounds = [P.canvas, P.surface, P.surfacePure, P.selection]
        for text in [P.inkPrimary, P.inkBody, P.inkSecondary, P.accentText, P.ok, P.warn, P.crit] {
            for ground in grounds {
                #expect(contrast(text.light, ground.light) >= 4.5)
                #expect(contrast(text.dark, ground.dark) >= 4.5)
            }
        }
        #expect(contrast(P.onAccent.light, P.accent.light) >= 4.5)
        #expect(contrast(P.onAccent.dark, P.accent.dark) >= 4.5)
    }

    @Test("Meter fills stay distinct from their track")
    func fillContrast() {
        for fill in [P.okFill, P.warnFill, P.critFill] {
            #expect(contrast(fill.light, P.meterTrack.light) >= 3)
            #expect(contrast(fill.dark, P.meterTrack.dark) >= 3)
        }
    }

    @Test("Normal load is never coloured as an alarm")
    func meterSeverity() {
        #expect(SiennaTheme.severity(forMeterPercent: 64) == .healthy)
        #expect(SiennaTheme.severity(forMeterPercent: 74) == .warning)
        #expect(SiennaTheme.severity(forMeterPercent: 88) == .critical)
    }

    @Test("Light is the default appearance")
    func defaultAppearance() {
        #expect(AppAppearance.light.colorScheme == .light)
        #expect(AppAppearance.system.colorScheme == nil)
        #expect(AppAppearance.allCases.first == .light)
    }
}
