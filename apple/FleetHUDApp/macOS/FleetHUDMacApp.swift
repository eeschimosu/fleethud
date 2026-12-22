import AppKit
import FleetHUDKit
import SwiftUI

@main
struct FleetHUDMacApp: App {
    @State private var store = FleetStore(initialSource: .demo(.healthy))
    @Environment(\.openWindow) private var openWindow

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
            .task {
                store.startPolling()
            }
        } label: {
            menuBarLabel
        }
        .menuBarExtraStyle(.window)

        Window("FleetHUD", id: "main-hud") {
            FleetDashboardView(store: store)
                .frame(minWidth: 520, minHeight: 620)
        }
        .defaultSize(width: 640, height: 760)
    }

    @ViewBuilder
    private var menuBarLabel: some View {
        HStack(spacing: 4) {
            if let nsImage = NSImage(named: "MenuBarIcon") {
                Image(nsImage: configuredTemplate(nsImage))
            } else {
                Image(systemName: "chart.bar.fill")
            }
            Text("\(store.snapshot.onlineHostCount)/\(store.snapshot.hosts.count)")
                .monospacedDigit()
        }
        .accessibilityLabel("FleetHUD: \(store.snapshot.onlineHostCount) of \(store.snapshot.hosts.count) hosts online")
    }

    private func configuredTemplate(_ image: NSImage) -> NSImage {
        let copy = (image.copy() as? NSImage) ?? image
        copy.isTemplate = true
        copy.size = NSSize(width: 16, height: 16)
        return copy
    }
}
