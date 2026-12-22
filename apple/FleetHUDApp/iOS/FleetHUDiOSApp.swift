import FleetHUDKit
import SwiftUI

@main
struct FleetHUDiOSApp: App {
    @State private var store = FleetStore(initialSource: .demo(.healthy))

    init() {
        #if os(iOS)
        let appearance = UITabBarAppearance()
        appearance.configureWithOpaqueBackground()
        appearance.backgroundColor = UIColor(SiennaTheme.surface)
        appearance.shadowColor = UIColor(SiennaTheme.hairline)
        UITabBar.appearance().standardAppearance = appearance
        UITabBar.appearance().scrollEdgeAppearance = appearance
        #endif
    }

    var body: some Scene {
        WindowGroup {
            FleetDashboardView(store: store)
                .onOpenURL { url in
                    handleDeepLink(url)
                }
        }
    }

    private func handleDeepLink(_ url: URL) {
        guard url.scheme?.lowercased() == "fleethud" else { return }
        let hostComponent = url.host()?.lowercased() ?? ""
        let pathToken = url.pathComponents.dropFirst().first ?? ""

        switch hostComponent {
        case "host":
            if !pathToken.isEmpty {
                store.selectedTab = .fleet
                store.selectedHostId = pathToken
            }
        case "tab":
            switch pathToken.lowercased() {
            case "fleet": store.selectedTab = .fleet
            case "quotas": store.selectedTab = .quotas
            case "lanes": store.selectedTab = .lanes
            case "source", "settings": store.selectedTab = .settings
            default: break
            }
        case "scenario":
            switch pathToken.lowercased() {
            case "healthy": store.selectScenario(.healthy)
            case "quota": store.selectScenario(.quotaPressure)
            case "offline": store.selectScenario(.degradedOffline)
            default: break
            }
        default:
            break
        }
    }
}
