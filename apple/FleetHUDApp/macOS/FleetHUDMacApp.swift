import AppKit
import FleetHUDKit
import SwiftUI

@main
struct FleetHUDMacApp: App {
    @State private var store: FleetStore
    @State private var pro = ProStore(app: "fleethud", productID: "com.fleethud.app.pro")
    @Environment(\.openWindow) private var openWindow

    init() {
        let s = FleetStore()
        s.startPolling()
        _store = State(initialValue: s)
    }

    var body: some Scene {
        MenuBarExtra {
            MenuBarPopoverView(
                store: store,
                onOpenMainWindow: {
                    NSApp.activate(ignoringOtherApps: true)
                    openWindow(id: "main-hud")
                },
                onQuit: {
                    NSApplication.shared.terminate(nil)
                }
            )
        } label: {
            menuBarLabel
        }
        .menuBarExtraStyle(.window)

        Window("FleetHUD", id: "main-hud") {
            FleetDashboardView(store: store, pro: pro)
                .frame(minWidth: 520, minHeight: 620)
        }
        .defaultSize(width: 640, height: 760)
        .commands {
            CommandMenu("Fleet") {
                Button("Refresh Telemetry") {
                    Task { await store.refresh() }
                }
                .keyboardShortcut("r", modifiers: .command)

                Divider()

                Button("Fleet") { store.selectedTab = .fleet }
                    .keyboardShortcut("1", modifiers: .command)
                Button("Quotas") { store.selectedTab = .quotas }
                    .keyboardShortcut("2", modifiers: .command)
                Button("Lanes") { store.selectedTab = .lanes }
                    .keyboardShortcut("3", modifiers: .command)
                Button("Source & Thresholds") { store.selectedTab = .settings }
                    .keyboardShortcut("4", modifiers: .command)
                Button("Settings") { store.selectedTab = .settings }
                    .keyboardShortcut(",", modifiers: .command)
            }
        }
    }

    @ViewBuilder
    private var menuBarLabel: some View {
        let severity = store.overallSeverity
        let peakQuota = store.snapshot.quotas.map(\.usedPercent).max() ?? 0
        let countText = "\(store.snapshot.onlineHostCount)/\(store.snapshot.hosts.count)"
        let suffix: String = {
            if store.isDemoMode { return "Demo" }
            if severity != .healthy && peakQuota >= store.alertRules.quotaWarningPercent {
                return "\(Int(peakQuota.rounded()))%"
            }
            return ""
        }()
        let topAlert = store.activeAlerts.first?.title ?? store.lastErrorMessage

        HStack(spacing: 4) {
            if let nsImage = NSImage(named: "MenuBarIcon") {
                Image(nsImage: configuredTemplate(nsImage))
            } else {
                Image(systemName: "chart.bar.fill")
            }
            if severity != .healthy {
                Image(systemName: "exclamationmark.triangle.fill")
                    .font(.caption2)
            }
            Text(suffix.isEmpty ? countText : "\(countText) · \(suffix)")
                .monospacedDigit()
        }
        .accessibilityLabel(
            "FleetHUD \(severity.label): \(store.snapshot.onlineHostCount) of \(store.snapshot.hosts.count) hosts online"
                + (store.isDemoMode ? ", demo mode" : "")
                + (topAlert.map { ", \($0)" } ?? "")
        )
    }

    private func configuredTemplate(_ image: NSImage) -> NSImage {
        let copy = (image.copy() as? NSImage) ?? image
        copy.isTemplate = true
        copy.size = NSSize(width: 16, height: 16)
        return copy
    }
}
