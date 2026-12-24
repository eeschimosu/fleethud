import SwiftUI

public struct MenuBarPopoverView: View {
    @Bindable public var store: FleetStore
    public let onOpenMainWindow: () -> Void
    public let onQuit: () -> Void
    @Environment(\.openURL) private var openURL
    @State private var focusedHostId: String?

    public init(
        store: FleetStore,
        onOpenMainWindow: @escaping () -> Void,
        onQuit: @escaping () -> Void
    ) {
        self.store = store
        self.onOpenMainWindow = onOpenMainWindow
        self.onQuit = onQuit
    }

    private var focusedHost: HostTelemetry? {
        if let focusedHostId, let match = store.snapshot.hosts.first(where: { $0.id == focusedHostId }) {
            return match
        }
        return store.snapshot.hosts.first
    }

    private var sortedQuotas: [QuotaAccount] {
        store.snapshot.quotas.sorted { a, b in
            let sa = a.severity(rules: store.alertRules)
            let sb = b.severity(rules: store.alertRules)
            if sa != sb { return sa > sb }
            return a.usedPercent > b.usedPercent
        }
    }

    private var sortedLanes: [AgentLane] {
        store.snapshot.lanes.sorted { a, b in
            if a.severity != b.severity { return a.severity > b.severity }
            return a.updatedAt > b.updatedAt
        }
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            header

            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if let error = store.lastErrorMessage {
                        HStack(spacing: 8) {
                            Image(systemName: "wifi.slash")
                                .foregroundStyle(SiennaTheme.crimson)
                            Text(error)
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(SiennaTheme.inkPrimary)
                                .lineLimit(3)
                            Spacer(minLength: 0)
                        }
                        .padding(10)
                        .siennaCard(
                            cornerRadius: 10,
                            fill: SiennaTheme.crimson.opacity(0.10),
                            borderColor: SiennaTheme.crimson.opacity(0.35)
                        )
                    }

                    if !store.activeAlerts.isEmpty {
                        AlertBannerCard(alerts: store.activeAlerts) { alert in
                            if store.snapshot.hosts.contains(where: { $0.id == alert.sourceId }) {
                                focusedHostId = alert.sourceId
                            }
                        }
                    }

                    if store.snapshot.hosts.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(store.isRefreshing ? "Connecting…" : "No hosts connected")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(SiennaTheme.inkPrimary)
                            Text("Switch to Local Mac, Demo Fleet, or register a host in Cloud Console.")
                                .font(.caption2)
                                .foregroundStyle(SiennaTheme.inkSecondary)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(11)
                        .siennaCard(cornerRadius: 12, fill: SiennaTheme.surfacePure)
                    } else {
                        hostSelectorStrip
                        if let host = focusedHost {
                            focusedHostCard(host)
                        }
                    }

                    if !sortedQuotas.isEmpty {
                        quotaCompactSection
                    }
                    if !sortedLanes.isEmpty {
                        lanesCompactSection
                    }
                }
            }
            .frame(maxHeight: 460)

            Divider().overlay(SiennaTheme.hairline)
            footerControls
        }
        .padding(14)
        .frame(width: 396)
        .background(SiennaTheme.canvas)
        .fleetAppearance()
    }

    private var header: some View {
        HStack {
            HStack(spacing: 7) {
                TelemetryLED(
                    color: store.snapshot.hosts.isEmpty ? SiennaTheme.inkSecondary : SiennaTheme.fill(for: store.overallSeverity),
                    size: 8,
                    pulse: !store.snapshot.hosts.isEmpty && store.overallSeverity == .healthy
                )
                Text("FleetHUD")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(SiennaTheme.inkPrimary)
                Text("\(store.snapshot.onlineHostCount)/\(store.snapshot.hosts.count) online")
                    .font(.caption.weight(.medium))
                    .monospacedDigit()
                    .foregroundStyle(SiennaTheme.inkSecondary)
            }
            Spacer()
            Menu {
                Section("Demo Fleet") {
                    ForEach(FleetScenario.allCases) { scenario in
                        Button(scenario.rawValue) { store.selectScenario(scenario) }
                    }
                }
                Divider()
                Button("Local Mac") { store.useLiveLocalMac() }
            } label: {
                Text(shortModeLabel)
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(SiennaTheme.accentText)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .siennaCard(cornerRadius: 7, fill: SiennaTheme.surface)
            }
            .menuStyle(.borderlessButton)
            .fixedSize()
        }
    }

    private var hostSelectorStrip: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(store.snapshot.hosts) { host in
                    let isSelected = focusedHost?.id == host.id
                    let severity = host.severity(rules: store.alertRules)
                    Button {
                        focusedHostId = host.id
                    } label: {
                        HStack(spacing: 5) {
                            Circle()
                                .fill(SiennaTheme.fill(for: severity))
                                .frame(width: 6, height: 6)
                            Text(host.name)
                                .font(.caption2.weight(isSelected ? .bold : .medium))
                                .foregroundStyle(isSelected ? SiennaTheme.inkPrimary : SiennaTheme.inkSecondary)
                        }
                        .padding(.horizontal, 9)
                        .padding(.vertical, 6)
                        .siennaCard(
                            cornerRadius: 8,
                            fill: isSelected ? SiennaTheme.surfacePure : SiennaTheme.surface,
                            borderColor: isSelected ? SiennaTheme.accentText : SiennaTheme.hairline
                        )
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(host.name), \(severity.label)")
                    .accessibilityAddTraits(isSelected ? .isSelected : [])
                }
            }
        }
    }

    private func focusedHostCard(_ host: HostTelemetry) -> some View {
        let severity = host.severity(rules: store.alertRules)
        let unitsText: String = {
            if host.reachability == .offline || host.unitsState == .unavailable { return "Units unverified" }
            if host.unitsState == .unsupported { return "Units not monitored" }
            return host.failedUnits.isEmpty
                ? "0 failed units"
                : "\(host.failedUnits.count) failed unit\(host.failedUnits.count == 1 ? "" : "s")"
        }()
        let unitsTint: Color = {
            if host.reachability == .offline || host.unitsState != .verified { return SiennaTheme.inkSecondary }
            return host.failedUnits.isEmpty ? SiennaTheme.sage : SiennaTheme.crimson
        }()

        return VStack(alignment: .leading, spacing: 9) {
            HStack {
                VStack(alignment: .leading, spacing: 1) {
                    Text("\(host.name) · \(host.role)")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(SiennaTheme.inkPrimary)
                    Text("\(host.os) · \(host.reachability == .offline ? "Offline" : "Up \(host.formattedUptime)")")
                        .font(.caption2)
                        .foregroundStyle(host.reachability == .offline ? SiennaTheme.crimson : SiennaTheme.inkSecondary)
                }
                Spacer()
                if host.reachability != .offline {
                    SparklineView(points: host.cpuHistory, tint: SiennaTheme.fill(for: severity))
                        .frame(width: 64, height: 22)
                }
            }

            if host.reachability == .offline {
                Text(host.errorMessage ?? "Host collector unreachable.")
                    .font(.caption2)
                    .foregroundStyle(SiennaTheme.crimson)
            } else {
                HStack(spacing: 10) {
                    MetricMicroTile(
                        label: "CPU",
                        value: "\(Int(host.cpuPercent.rounded()))%",
                        percent: host.cpuPercent,
                        tint: SiennaTheme.fill(for: store.alertRules.severity(forCPU: host.cpuPercent))
                    )
                    MetricMicroTile(
                        label: "RAM",
                        value: "\(Int(host.memoryPercent.rounded()))%",
                        percent: host.memoryPercent,
                        tint: SiennaTheme.fill(for: store.alertRules.severity(forRAM: host.memoryPercent))
                    )
                    MetricMicroTile(
                        label: "Swap",
                        value: "\(Int(host.swapPercent.rounded()))%",
                        percent: host.swapPercent,
                        tint: SiennaTheme.fill(for: store.alertRules.severity(forSwap: host.swapPercent))
                    )
                    MetricMicroTile(
                        label: "Disk",
                        value: "\(Int(host.diskPercent.rounded()))%",
                        percent: host.diskPercent,
                        tint: SiennaTheme.fill(for: store.alertRules.severity(forDisk: host.diskPercent))
                    )
                }
            }

            HStack(spacing: 8) {
                Text(unitsText)
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(unitsTint)
                Spacer()
                Text("Backup \(host.backup.state.label.lowercased()) · \(host.backup.ageDescription())")
                    .font(.caption2)
                    .foregroundStyle(SiennaTheme.inkSecondary)
            }
        }
        .padding(11)
        .siennaCard(cornerRadius: 12, fill: SiennaTheme.surfacePure)
    }

    private var quotaCompactSection: some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack {
                Text("Quotas")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(SiennaTheme.inkSecondary)
                Spacer()
                if sortedQuotas.count > 3 {
                    Button("Show all \(sortedQuotas.count)", action: onOpenMainWindow)
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(SiennaTheme.accentText)
                        .buttonStyle(.plain)
                }
            }
            ForEach(sortedQuotas.prefix(3)) { quota in
                let sev = quota.severity(rules: store.alertRules)
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(quota.accountLabel)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(SiennaTheme.inkPrimary)
                        Spacer()
                        Text("\(Int(quota.usedPercent.rounded()))% · \(quota.resetCountdown())")
                            .font(.caption2.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(SiennaTheme.color(for: sev))
                    }
                    SegmentedMeterBar(percent: quota.usedPercent, segments: 18, tint: SiennaTheme.fill(for: sev), height: 5, decorative: true)
                }
            }
        }
        .padding(11)
        .siennaCard(cornerRadius: 12, fill: SiennaTheme.surface)
    }

    private var lanesCompactSection: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Active lanes")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(SiennaTheme.inkSecondary)
                Spacer()
                Text("\(sortedLanes.count) total")
                    .font(.caption2)
                    .monospacedDigit()
                    .foregroundStyle(SiennaTheme.inkSecondary)
            }

            ForEach(sortedLanes.prefix(3)) { lane in
                AgentLaneRow(lane: lane, compact: true) { tapped in
                    if let url = tapped.t3DeepLink, DeepLinkBuilder.isAllowedScheme(url) {
                        openURL(url)
                    }
                }
            }
        }
    }

    private var footerControls: some View {
        HStack(spacing: 8) {
            Button {
                Task { await store.refresh() }
            } label: {
                Label("Refresh", systemImage: "arrow.clockwise")
                    .font(.caption.weight(.semibold))
                    .frame(minHeight: 28)
                    .padding(.horizontal, 6)
            }
            .buttonStyle(.plain)
            .foregroundStyle(SiennaTheme.inkBody)
            .keyboardShortcut("r", modifiers: .command)

            if let updated = store.lastSuccessfulRefreshAt, !store.isDemoMode {
                Text(updated.formatted(.relative(presentation: .numeric)))
                    .font(.caption2)
                    .foregroundStyle(SiennaTheme.inkSecondary)
            }

            Spacer()

            Button(action: onOpenMainWindow) {
                Text("Open HUD")
                    .font(.caption.weight(.bold))
                    .frame(minHeight: 28)
                    .padding(.horizontal, 6)
            }
            .foregroundStyle(SiennaTheme.accentText)
            .buttonStyle(.plain)
            .keyboardShortcut("o", modifiers: .command)

            Text("·")
                .foregroundStyle(SiennaTheme.hairline)

            Button(action: onQuit) {
                Text("Quit")
                    .font(.caption.weight(.medium))
                    .frame(minHeight: 28)
                    .padding(.horizontal, 6)
            }
            .foregroundStyle(SiennaTheme.inkSecondary)
            .buttonStyle(.plain)
            .keyboardShortcut("q", modifiers: .command)
        }
    }

    private var shortModeLabel: String {
        switch store.sourceMode {
        case .demo(let s): "Demo: \(s.rawValue)"
        case .liveLocalMac: "Local Mac"
        case .remoteCollector: "Collector"
        }
    }
}
