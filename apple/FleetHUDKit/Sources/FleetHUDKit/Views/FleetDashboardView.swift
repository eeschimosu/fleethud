import SwiftUI

public struct FleetDashboardView: View {
    @Bindable public var store: FleetStore
    private let pro: ProStore
    @Environment(\.openURL) private var openURL
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var laneFilter: LaneFilter = .all
    @State private var tokenDraft: String = ""
    @AppStorage(AppAppearance.storageKey) private var appearance: AppAppearance = .light

    public init(store: FleetStore, pro: ProStore) {
        self.store = store
        self.pro = pro
    }

    private enum LaneFilter: String, CaseIterable, Identifiable {
        case all = "All"
        case running = "Running"
        case attention = "Attention"

        var id: String { rawValue }
    }

    public var body: some View {
        ZStack(alignment: .bottom) {
            SiennaTheme.canvas.ignoresSafeArea()

            VStack(spacing: 0) {
                topBar
                Divider().overlay(SiennaTheme.hairline)

                TabView(selection: $store.selectedTab) {
                    fleetTab
                        .tag(FleetTab.fleet)
                        .tabItem { Label(FleetTab.fleet.rawValue, systemImage: FleetTab.fleet.systemImage) }

                    quotasTab
                        .tag(FleetTab.quotas)
                        .tabItem { Label(FleetTab.quotas.rawValue, systemImage: FleetTab.quotas.systemImage) }

                    lanesTab
                        .tag(FleetTab.lanes)
                        .tabItem { Label(FleetTab.lanes.rawValue, systemImage: FleetTab.lanes.systemImage) }

                    sourceTab
                        .tag(FleetTab.settings)
                        .tabItem { Label(FleetTab.settings.rawValue, systemImage: FleetTab.settings.systemImage) }
                }
                .tint(SiennaTheme.accent)
            }

            if let toast = store.toastMessage {
                Text(toast)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(SiennaTheme.canvas)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 9)
                    .background(SiennaTheme.inkPrimary, in: Capsule())
                    .padding(.bottom, 64)
                    .transition(reduceMotion ? .opacity : .move(edge: .bottom).combined(with: .opacity))
            }
        }
        .fleetAppearance()
        .animation(reduceMotion ? .easeOut(duration: 0.2) : .snappy, value: store.toastMessage)
        .sheet(isPresented: Binding(
            get: { store.selectedHost != nil },
            set: { if !$0 { store.selectedHostId = nil } }
        )) {
            if let host = store.selectedHost {
                HostDetailView(
                    host: host,
                    lanes: store.snapshot.lanes.filter { $0.hostId == host.id },
                    rules: store.alertRules,
                    onOpenT3: openT3Lane,
                    onDismiss: { store.selectedHostId = nil }
                )
            }
        }
        .task {
            store.startPolling()
            await pro.run()
        }
    }

    private var topBar: some View {
        HStack(spacing: 12) {
            HStack(spacing: 8) {
                TelemetryLED(color: SiennaTheme.fill(for: store.overallSeverity), size: 9, pulse: store.overallSeverity == .healthy)
                VStack(alignment: .leading, spacing: 1) {
                    Text("FleetHUD")
                        .font(.headline.weight(.bold))
                        .foregroundStyle(SiennaTheme.inkPrimary)
                    Text(store.snapshot.sourceName)
                        .font(.caption2.weight(.medium))
                        .foregroundStyle(SiennaTheme.inkSecondary)
                        .lineLimit(1)
                }
            }

            Spacer()

            Menu {
                Section("Demo Fleet Scenarios") {
                    ForEach(FleetScenario.allCases) { scenario in
                        Button {
                            store.selectScenario(scenario)
                        } label: {
                            Label(scenario.rawValue, systemImage: scenarioIcon(scenario))
                        }
                    }
                }
                Section("Live Sources") {
                    Button {
                        store.useLiveLocalMac()
                    } label: {
                        Label("Live Local Device", systemImage: "desktopcomputer")
                    }
                }
            } label: {
                HStack(spacing: 5) {
                    Text(shortSourceLabel)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(SiennaTheme.inkPrimary)
                    Image(systemName: "chevron.up.chevron.down")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(SiennaTheme.accentText)
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .siennaCard(cornerRadius: 10, fill: SiennaTheme.surface)
            }
            .buttonStyle(.plain)

            Button {
                Task { await store.refresh() }
            } label: {
                Image(systemName: "arrow.clockwise")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(SiennaTheme.inkPrimary)
                    .rotationEffect(.degrees(store.isRefreshing && !reduceMotion ? 360 : 0))
                    .animation(store.isRefreshing && !reduceMotion ? .linear(duration: 0.7).repeatForever(autoreverses: false) : .default, value: store.isRefreshing)
                    .frame(width: 32, height: 32)
                    .siennaCard(cornerRadius: 10, fill: SiennaTheme.surface)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Refresh telemetry")
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(SiennaTheme.canvas)
    }

    private var fleetTab: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let error = store.lastErrorMessage {
                    errorBanner(error)
                }

                summaryStrip

                if !store.activeAlerts.isEmpty {
                    AlertBannerCard(alerts: store.activeAlerts) { alert in
                        if store.snapshot.hosts.contains(where: { $0.id == alert.sourceId }) {
                            store.selectedHostId = alert.sourceId
                        } else if store.snapshot.quotas.contains(where: { $0.id == alert.sourceId }) {
                            store.selectedTab = .quotas
                        } else if store.snapshot.lanes.contains(where: { $0.id == alert.sourceId }) {
                            store.selectedTab = .lanes
                        }
                    }
                }

                HStack {
                    Text("Machines")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(SiennaTheme.inkPrimary)
                    Spacer()
                    Text("\(store.snapshot.onlineHostCount)/\(store.snapshot.hosts.count) online")
                        .font(.caption.weight(.semibold))
                        .monospacedDigit()
                        .foregroundStyle(SiennaTheme.inkSecondary)
                }

                if store.snapshot.hosts.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        Text(store.isRefreshing ? "Connecting to collector…" : "No hosts connected yet")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(SiennaTheme.inkPrimary)
                        Text("Monitor this Mac locally via Darwin APIs, explore the interactive demo fleet, or connect a read-only collector in Source.")
                            .font(.caption)
                            .foregroundStyle(SiennaTheme.inkSecondary)
                        HStack(spacing: 8) {
                            Button("Use Local Mac") { store.useLiveLocalMac() }
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(SiennaTheme.onAccent)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 8)
                                .background(SiennaTheme.accent, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
                                .buttonStyle(.plain)
                            Button("Try Demo Fleet") { store.selectScenario(.healthy) }
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(SiennaTheme.inkPrimary)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 8)
                                .siennaCard(cornerRadius: 9, fill: SiennaTheme.surfacePure)
                                .buttonStyle(.plain)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
                    .siennaCard()
                } else {
                    ForEach(store.snapshot.hosts) { host in
                        HostInstrumentRow(host: host, rules: store.alertRules) {
                            store.selectedHostId = host.id
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(SiennaTheme.canvas)
        .refreshable {
            await store.refresh()
        }
    }

    private var quotasTab: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Text("AI subscription quotas")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(SiennaTheme.inkPrimary)
                    Spacer()
                    Text("\(store.snapshot.quotas.count) pools")
                        .font(.caption.weight(.semibold))
                        .monospacedDigit()
                        .foregroundStyle(SiennaTheme.inkSecondary)
                }

                if store.snapshot.quotas.isEmpty {
                    emptyStateCard(
                        title: "No quota pools connected",
                        detail: "Quotas come from fleethud-agent. Set \"fleethud-agent claude-statusline\" as your Claude Code status line, or list codexHomes in the fleet file, then connect to its /v1/fleet endpoint."
                    )
                } else {
                    ForEach(store.snapshot.quotas) { quota in
                        QuotaBurnCard(quota: quota, rules: store.alertRules)
                    }
                }
            }
            .padding(16)
        }
        .background(SiennaTheme.canvas)
        .refreshable {
            await store.refresh()
        }
    }

    private var lanesTab: some View {
        let filtered = store.snapshot.lanes.filter { lane in
            switch laneFilter {
            case .all: true
            case .running: lane.state == .running
            case .attention: lane.severity != .healthy
            }
        }

        return ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Text("Agent threads & PR checks")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(SiennaTheme.inkPrimary)
                    Spacer()
                    Picker("Lane filter", selection: $laneFilter) {
                        ForEach(LaneFilter.allCases) { item in
                            Text(item.rawValue).tag(item)
                        }
                    }
                    .pickerStyle(.segmented)
                    .frame(maxWidth: 210)
                }

                if filtered.isEmpty {
                    emptyStateCard(
                        title: "No lanes in this view",
                        detail: "Claude Code sessions appear here once \"fleethud-agent claude-statusline\" is your status line. Sessions started in T3 Code open with one tap."
                    )
                } else {
                    ForEach(filtered) { lane in
                        AgentLaneRow(lane: lane, compact: false, onOpenT3: openT3Lane)
                    }
                }
            }
            .padding(16)
        }
        .background(SiennaTheme.canvas)
        .refreshable {
            await store.refresh()
        }
    }

    private var sourceTab: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Appearance")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(SiennaTheme.inkPrimary)
                    Picker("Appearance", selection: $appearance) {
                        ForEach(AppAppearance.allCases) { option in
                            Text(option.rawValue).tag(option)
                        }
                    }
                    .pickerStyle(.segmented)
                    .labelsHidden()
                }

                if pro.isOffered {
                    VStack(alignment: .leading, spacing: 10) {
                        ProSettingsSection(
                            name: "FleetHUD",
                            site: URL(string: "https://fleethud.iglustar.io/#pro")!,
                            store: pro
                        )
                    }
                    .font(.subheadline)
                    .foregroundStyle(SiennaTheme.inkPrimary)
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .siennaCard(cornerRadius: 12)
                }

                VStack(alignment: .leading, spacing: 10) {
                    Text("Demo scenarios")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(SiennaTheme.inkPrimary)
                    ForEach(FleetScenario.allCases) { scenario in
                        let isSelected = store.sourceMode == .demo(scenario)
                        Button {
                            store.selectScenario(scenario)
                            store.showToast("Loaded \(scenario.rawValue)")
                        } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(scenario.rawValue)
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(SiennaTheme.inkPrimary)
                                    Text(scenario.subtitle)
                                        .font(.caption)
                                        .foregroundStyle(SiennaTheme.inkSecondary)
                                }
                                Spacer()
                                Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                                    .foregroundStyle(isSelected ? SiennaTheme.accentText : SiennaTheme.inkSecondary)
                            }
                            .padding(12)
                            .siennaCard(
                                cornerRadius: 12,
                                fill: isSelected ? SiennaTheme.surfacePure : SiennaTheme.surface,
                                borderColor: isSelected ? SiennaTheme.accentText : SiennaTheme.hairline
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }

                VStack(alignment: .leading, spacing: 10) {
                    Text("Live local telemetry")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(SiennaTheme.inkPrimary)
                    Button {
                        store.useLiveLocalMac()
                        store.showToast("Switched to live local telemetry")
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("This machine (read-only Darwin API)")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(SiennaTheme.inkPrimary)
                                Text("Samples real CPU, RAM, swap, disk, and uptime directly.")
                                    .font(.caption)
                                    .foregroundStyle(SiennaTheme.inkSecondary)
                            }
                            Spacer()
                            Image(systemName: store.sourceMode == .liveLocalMac ? "checkmark.circle.fill" : "desktopcomputer")
                                .foregroundStyle(store.sourceMode == .liveLocalMac ? SiennaTheme.accentText : SiennaTheme.inkSecondary)
                        }
                        .padding(12)
                        .siennaCard(cornerRadius: 12)
                    }
                    .buttonStyle(.plain)
                }

                VStack(alignment: .leading, spacing: 10) {
                    Text("Cloud Sync & collector endpoint")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(SiennaTheme.inkPrimary)
                    Text("Connect to FleetHUD Cloud Console (`fleethud.iglustar.io/api/fleet/snapshot`) or to your own hub, for example `http://127.0.0.1:9420/v1/fleet`. Bearer tokens are stored in Apple Keychain.")
                        .font(.caption)
                        .foregroundStyle(SiennaTheme.inkSecondary)

                    TextField("https://fleethud.iglustar.io/api/fleet/snapshot", text: $store.collectorURLText)
                        .textFieldStyle(.plain)
                        .font(.footnote.monospaced())
                        .padding(10)
                        .siennaCard(cornerRadius: 10, fill: SiennaTheme.surfacePure)
                        #if os(iOS)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.URL)
                        #endif

                    HStack(spacing: 8) {
                        SecureField(store.hasStoredToken ? "Keychain token saved (paste to rotate)" : "Bearer token (saved in Keychain)", text: $tokenDraft)
                            .textFieldStyle(.plain)
                            .font(.footnote.monospaced())
                            .padding(10)
                            .siennaCard(cornerRadius: 10, fill: SiennaTheme.surfacePure)

                        Button {
                            store.saveBearerToken(tokenDraft)
                            tokenDraft = ""
                        } label: {
                            Text("Save")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(SiennaTheme.canvas)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 10)
                                .background(SiennaTheme.inkPrimary, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                        }
                        .buttonStyle(.plain)
                        .disabled(tokenDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }

                    if store.hasStoredToken {
                        HStack {
                            Label("Bearer token active in Apple Keychain", systemImage: "key.fill")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(SiennaTheme.sage)
                            Spacer()
                            Button("Clear token") {
                                store.clearBearerToken()
                            }
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(SiennaTheme.crimson)
                            .buttonStyle(.plain)
                        }
                    }

                    Button {
                        store.connectCollector(urlString: store.collectorURLText)
                    } label: {
                        Text(store.isRefreshing ? "Connecting…" : "Connect read-only endpoint")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(SiennaTheme.onAccent)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 11)
                            .background(SiennaTheme.accent, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                    }
                    .buttonStyle(.plain)

                    if let error = store.lastErrorMessage {
                        Text(error)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(SiennaTheme.crimson)
                    } else if case .remoteCollector = store.sourceMode, !store.isRefreshing {
                        Text("Connected · \(store.snapshot.hosts.count) host\(store.snapshot.hosts.count == 1 ? "" : "s") loaded")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(SiennaTheme.sage)
                    }
                }
                .padding(14)
                .siennaCard()

                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text("Alert thresholds")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(SiennaTheme.inkPrimary)
                        Spacer()
                        if store.rulesSyncedFromCloud {
                            Text("Synced from Cloud")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(SiennaTheme.sage)
                        }
                    }
                    Stepper(
                        "CPU warning: \(Int(store.alertRules.cpuWarningPercent))%",
                        value: $store.alertRules.cpuWarningPercent,
                        in: 50...99,
                        step: 5
                    )
                    .font(.caption.weight(.medium))
                    .monospacedDigit()
                    Stepper(
                        "RAM critical: \(Int(store.alertRules.ramCriticalPercent))%",
                        value: $store.alertRules.ramCriticalPercent,
                        in: 75...99,
                        step: 1
                    )
                    .font(.caption.weight(.medium))
                    .monospacedDigit()
                    Stepper(
                        "Swap warning: \(Int(store.alertRules.swapWarningPercent))%",
                        value: $store.alertRules.swapWarningPercent,
                        in: 30...95,
                        step: 5
                    )
                    .font(.caption.weight(.medium))
                    .monospacedDigit()
                    Stepper(
                        "Disk critical: \(Int(store.alertRules.diskCriticalPercent))%",
                        value: $store.alertRules.diskCriticalPercent,
                        in: 75...99,
                        step: 1
                    )
                    .font(.caption.weight(.medium))
                    .monospacedDigit()
                    Stepper(
                        "Quota critical: \(Int(store.alertRules.quotaCriticalPercent))%",
                        value: $store.alertRules.quotaCriticalPercent,
                        in: 70...99,
                        step: 5
                    )
                    .font(.caption.weight(.medium))
                    .monospacedDigit()
                }
                .padding(14)
                .siennaCard()
            }
            .padding(16)
        }
        .background(SiennaTheme.canvas)
    }

    private var summaryStrip: some View {
        let peakQuota = store.snapshot.quotas.map(\.usedPercent).max() ?? 0
        let hostsTint: Color = {
            if store.snapshot.hosts.isEmpty { return SiennaTheme.inkSecondary }
            return store.snapshot.onlineHostCount == store.snapshot.hosts.count ? SiennaTheme.sage : SiennaTheme.crimson
        }()
        return HStack(spacing: 10) {
            summaryTile(
                title: "Hosts",
                value: "\(store.snapshot.onlineHostCount)/\(store.snapshot.hosts.count)",
                tint: hostsTint
            )
            summaryTile(
                title: "Peak quota",
                value: store.snapshot.quotas.isEmpty ? "—" : "\(Int(peakQuota.rounded()))%",
                tint: store.snapshot.quotas.isEmpty
                    ? SiennaTheme.inkSecondary
                    : SiennaTheme.color(for: SiennaTheme.severity(forMeterPercent: peakQuota))
            )
            summaryTile(
                title: "Lanes",
                value: "\(store.snapshot.runningLaneCount) active",
                tint: SiennaTheme.accentText
            )
        }
    }

    private func summaryTile(title: String, value: String, tint: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(SiennaTheme.inkSecondary)
            Text(value)
                .font(.headline.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(tint)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .siennaCard(cornerRadius: 14, fill: SiennaTheme.surface)
    }

    private func errorBanner(_ message: String) -> some View {
        HStack(spacing: 10) {
            Image(systemName: "wifi.slash")
                .foregroundStyle(SiennaTheme.crimson)
            Text(message)
                .font(.caption)
                .foregroundStyle(SiennaTheme.inkPrimary)
            Spacer()
        }
        .padding(12)
        .siennaCard(cornerRadius: 12, fill: SiennaTheme.crimson.opacity(0.10), borderColor: SiennaTheme.crimson.opacity(0.4))
    }

    private func emptyStateCard(title: String, detail: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.subheadline.weight(.bold))
                .foregroundStyle(SiennaTheme.inkPrimary)
            Text(detail)
                .font(.caption)
                .foregroundStyle(SiennaTheme.inkSecondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .siennaCard()
    }

    private var shortSourceLabel: String {
        switch store.sourceMode {
        case .demo(let scenario): scenario.rawValue
        case .liveLocalMac: "Live Local"
        case .remoteCollector: "Collector"
        }
    }

    private func scenarioIcon(_ scenario: FleetScenario) -> String {
        switch scenario {
        case .healthy: "checkmark.circle"
        case .quotaPressure: "flame"
        case .degradedOffline: "exclamationmark.triangle"
        }
    }

    private func openT3Lane(_ lane: AgentLane) {
        guard let url = lane.t3DeepLink, DeepLinkBuilder.isAllowedScheme(url) else {
            store.showToast("Invalid T3 link for \(lane.title)")
            return
        }
        openURL(url)
        store.showToast("Opening \(lane.repo) in T3 Code")
    }
}
