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

    public var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            header
            if !store.activeAlerts.isEmpty {
                AlertBannerCard(alerts: store.activeAlerts)
            }
            hostSelectorStrip
            if let host = focusedHost {
                focusedHostCard(host)
            }
            if !store.snapshot.quotas.isEmpty {
                quotaCompactSection
            }
            if !store.snapshot.lanes.isEmpty {
                lanesCompactSection
            }
            Divider().overlay(SiennaTheme.hairline)
            footerControls
        }
        .padding(14)
        .frame(width: 388)
        .background(SiennaTheme.canvas)
        .fleetAppearance()
    }

    private var header: some View {
        HStack {
            HStack(spacing: 7) {
                TelemetryLED(color: SiennaTheme.fill(for: store.overallSeverity), size: 8, pulse: store.overallSeverity == .healthy)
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
                ForEach(FleetScenario.allCases) { scenario in
                    Button(scenario.rawValue) { store.selectScenario(scenario) }
                }
                Divider()
                Button("Live Local Mac") { store.useLiveLocalMac() }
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
                    Button {
                        focusedHostId = host.id
                    } label: {
                        HStack(spacing: 5) {
                            Circle()
                                .fill(SiennaTheme.fill(for: host.severity()))
                                .frame(width: 6, height: 6)
                            Text(host.name)
                                .font(.caption2.weight(isSelected ? .bold : .medium))
                                .foregroundStyle(isSelected ? SiennaTheme.inkPrimary : SiennaTheme.inkSecondary)
                        }
                        .padding(.horizontal, 9)
                        .padding(.vertical, 5)
                        .siennaCard(
                            cornerRadius: 8,
                            fill: isSelected ? SiennaTheme.surfacePure : SiennaTheme.surface,
                            borderColor: isSelected ? SiennaTheme.accentText : SiennaTheme.hairline
                        )
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func focusedHostCard(_ host: HostTelemetry) -> some View {
        VStack(alignment: .leading, spacing: 9) {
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
                    SparklineView(points: host.cpuHistory, tint: SiennaTheme.fill(for: host.severity()))
                        .frame(width: 64, height: 22)
                }
            }

            if host.reachability == .offline {
                Text(host.errorMessage ?? "Host collector unreachable.")
                    .font(.caption2)
                    .foregroundStyle(SiennaTheme.crimson)
            } else {
                HStack(spacing: 10) {
                    MetricMicroTile(label: "CPU", value: "\(Int(host.cpuPercent.rounded()))%", percent: host.cpuPercent)
                    MetricMicroTile(label: "RAM", value: "\(Int(host.memoryPercent.rounded()))%", percent: host.memoryPercent)
                    MetricMicroTile(label: "Swap", value: "\(Int(host.swapPercent.rounded()))%", percent: host.swapPercent)
                    MetricMicroTile(label: "Disk", value: "\(Int(host.diskPercent.rounded()))%", percent: host.diskPercent)
                }
            }

            HStack(spacing: 8) {
                Text(
                    host.reachability == .offline ? "Units unverified" :
                    host.failedUnits.isEmpty ? "0 failed units" : "\(host.failedUnits.count) failed unit\(host.failedUnits.count == 1 ? "" : "s")"
                )
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(
                        host.reachability == .offline ? SiennaTheme.inkSecondary :
                        host.failedUnits.isEmpty ? SiennaTheme.sage : SiennaTheme.crimson
                    )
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
            Text("Quotas")
                .font(.caption.weight(.bold))
                .foregroundStyle(SiennaTheme.inkSecondary)
            ForEach(store.snapshot.quotas.prefix(3)) { quota in
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(quota.accountLabel)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(SiennaTheme.inkPrimary)
                        Spacer()
                        Text("\(Int(quota.usedPercent.rounded()))% · \(quota.resetCountdown())")
                            .font(.caption2.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(SiennaTheme.color(for: quota.severity))
                    }
                    SegmentedMeterBar(percent: quota.usedPercent, segments: 18, tint: SiennaTheme.fill(for: quota.severity), height: 5)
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
                Text("\(store.snapshot.lanes.count) total")
                    .font(.caption2)
                    .monospacedDigit()
                    .foregroundStyle(SiennaTheme.inkSecondary)
            }

            ForEach(store.snapshot.lanes.prefix(3)) { lane in
                AgentLaneRow(lane: lane, compact: true) { tapped in
                    if let url = tapped.t3DeepLink, DeepLinkBuilder.isAllowedScheme(url) {
                        openURL(url)
                    }
                }
            }
        }
    }

    private var footerControls: some View {
        HStack {
            Button {
                Task { await store.refresh() }
            } label: {
                Label("Refresh", systemImage: "arrow.clockwise")
                    .font(.caption.weight(.semibold))
            }
            .buttonStyle(.plain)
            .foregroundStyle(SiennaTheme.inkBody)

            Spacer()

            Button("Open HUD", action: onOpenMainWindow)
                .font(.caption.weight(.bold))
                .foregroundStyle(SiennaTheme.accentText)
                .buttonStyle(.plain)

            Text("·")
                .foregroundStyle(SiennaTheme.hairline)

            Button("Quit", action: onQuit)
                .font(.caption.weight(.medium))
                .foregroundStyle(SiennaTheme.inkSecondary)
                .buttonStyle(.plain)
        }
    }

    private var shortModeLabel: String {
        switch store.sourceMode {
        case .demo(let s): s.rawValue
        case .liveLocalMac: "Live Mac"
        case .remoteCollector: "Collector"
        }
    }
}
