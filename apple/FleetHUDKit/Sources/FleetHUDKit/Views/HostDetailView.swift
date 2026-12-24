import SwiftUI

public struct HostDetailView: View {
    public let host: HostTelemetry
    public let lanes: [AgentLane]
    public let rules: AlertRuleSet
    public let onOpenT3: (AgentLane) -> Void
    public let onDismiss: () -> Void

    public init(
        host: HostTelemetry,
        lanes: [AgentLane],
        rules: AlertRuleSet = .default,
        onOpenT3: @escaping (AgentLane) -> Void,
        onDismiss: @escaping () -> Void
    ) {
        self.host = host
        self.lanes = lanes
        self.rules = rules
        self.onOpenT3 = onOpenT3
        self.onDismiss = onDismiss
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    headerCard
                    if host.reachability == .offline {
                        offlineCard
                    } else {
                        resourcesCard
                    }
                    unitsCard
                    backupCard
                    if !lanes.isEmpty {
                        lanesSection
                    }
                }
                .padding(16)
            }
            .background(SiennaTheme.canvas.ignoresSafeArea())
            .navigationTitle(host.name)
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done", action: onDismiss)
                        .fontWeight(.semibold)
                        .foregroundStyle(SiennaTheme.accentText)
                        .keyboardShortcut(.cancelAction)
                }
            }
        }
        #if os(macOS)
        .frame(minWidth: 480, minHeight: 560)
        #endif
    }

    private var headerCard: some View {
        let severity = host.severity(rules: rules)
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                TelemetryLED(color: SiennaTheme.fill(for: severity), size: 9, pulse: host.reachability == .online)
                Text(host.reachability.label)
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(SiennaTheme.color(for: severity))
                Spacer()
                Text("\(host.os) · \(host.arch)")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(SiennaTheme.inkSecondary)
            }

            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 10) {
                statBlock(title: "Role", value: host.role)
                statBlock(title: "Uptime", value: host.reachability == .offline ? "Offline" : host.formattedUptime)
                statBlock(title: "Load 1m", value: host.reachability == .offline ? "—" : String(format: "%.2f", host.loadAverage1m))
                statBlock(title: "Last seen", value: host.lastSeenAt.formatted(.relative(presentation: .numeric)))
            }
        }
        .padding(14)
        .siennaCard()
    }

    private var offlineCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("Host unreachable", systemImage: "wifi.exclamationmark")
                .font(.subheadline.weight(.bold))
                .foregroundStyle(SiennaTheme.crimson)
            Text(host.errorMessage ?? "FleetHUD could not reach the read-only telemetry collector on this host.")
                .font(.caption)
                .foregroundStyle(SiennaTheme.inkBody)
            Text("Check Tailscale peer status and verify `fleethud-agent` is listening on port 9420.")
                .font(.caption)
                .foregroundStyle(SiennaTheme.inkSecondary)
        }
        .padding(14)
        .siennaCard(fill: SiennaTheme.crimson.opacity(0.08), borderColor: SiennaTheme.crimson.opacity(0.35))
    }

    private var resourcesCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("System resources")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(SiennaTheme.inkPrimary)
                Spacer()
                SparklineView(points: host.cpuHistory, tint: SiennaTheme.fill(for: host.severity(rules: rules)))
                    .frame(width: 90, height: 24)
            }

            resourceRow(
                title: "CPU utilization",
                detail: "\(Int(host.cpuPercent.rounded()))%",
                percent: host.cpuPercent,
                tint: SiennaTheme.fill(for: rules.severity(forCPU: host.cpuPercent))
            )
            resourceRow(
                title: "Memory",
                detail: host.memoryTotalGB > 0
                    ? String(format: "%.1f / %.0f GB (%d%%)", host.memoryUsedGB, host.memoryTotalGB, Int(host.memoryPercent.rounded()))
                    : "—",
                percent: host.memoryPercent,
                tint: SiennaTheme.fill(for: rules.severity(forRAM: host.memoryPercent))
            )
            resourceRow(
                title: "Swap",
                detail: host.swapTotalGB > 0
                    ? String(format: "%.1f / %.0f GB (%d%%)", host.swapUsedGB, host.swapTotalGB, Int(host.swapPercent.rounded()))
                    : "0 / 0 GB",
                percent: host.swapPercent,
                tint: SiennaTheme.fill(for: rules.severity(forSwap: host.swapPercent))
            )
            resourceRow(
                title: "Disk",
                detail: host.diskTotalGB > 0
                    ? String(format: "%.0f / %.0f GB (%d%%)", host.diskUsedGB, host.diskTotalGB, Int(host.diskPercent.rounded()))
                    : "—",
                percent: host.diskPercent,
                tint: SiennaTheme.fill(for: rules.severity(forDisk: host.diskPercent))
            )
            ForEach(Array(host.gpus.enumerated()), id: \.offset) { _, gpu in
                resourceRow(
                    title: gpu.name,
                    detail: gpu.memoryTotalGB > 0
                        ? String(format: "%d%% · %.1f / %.0f GB", Int(gpu.utilPercent.rounded()), gpu.memoryUsedGB, gpu.memoryTotalGB)
                        : "\(Int(gpu.utilPercent.rounded()))%",
                    percent: gpu.utilPercent,
                    // A busy GPU is doing its job, so load alone never raises a warning colour.
                    tint: SiennaTheme.fill(for: .healthy)
                )
            }
        }
        .padding(14)
        .siennaCard()
    }

    private var unitsCard: some View {
        let statusText: String = {
            if host.reachability == .offline || host.unitsState == .unavailable { return "Unverified" }
            if host.unitsState == .unsupported { return "Not monitored" }
            return host.failedUnits.isEmpty ? "0 failed" : "\(host.failedUnits.count) failed"
        }()

        let statusColor: Color = {
            if host.reachability == .offline || host.unitsState != .verified { return SiennaTheme.inkSecondary }
            return host.failedUnits.isEmpty ? SiennaTheme.sage : SiennaTheme.crimson
        }()

        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Services & daemons")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(SiennaTheme.inkPrimary)
                Spacer()
                Text(statusText)
                    .font(.caption.weight(.bold))
                    .foregroundStyle(statusColor)
            }

            if host.reachability == .offline || host.unitsState == .unavailable {
                Label("Unit health cannot be verified while this collector is unreachable or systemd is unavailable.", systemImage: "questionmark.circle")
                    .font(.caption)
                    .foregroundStyle(SiennaTheme.inkSecondary)
            } else if host.unitsState == .unsupported {
                Label("Service unit inspection is not monitored on local Darwin telemetry.", systemImage: "info.circle")
                    .font(.caption)
                    .foregroundStyle(SiennaTheme.inkSecondary)
            } else if host.failedUnits.isEmpty {
                Label("All monitored systemd units are healthy.", systemImage: "checkmark.seal.fill")
                    .font(.caption)
                    .foregroundStyle(SiennaTheme.inkSecondary)
            } else {
                ForEach(host.failedUnits) { unit in
                    VStack(alignment: .leading, spacing: 3) {
                        HStack {
                            Text(unit.name)
                                .font(.caption.weight(.bold))
                                .foregroundStyle(SiennaTheme.crimson)
                            Spacer()
                            Text(unit.manager)
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(SiennaTheme.inkSecondary)
                        }
                        Text(unit.detail)
                            .font(.caption)
                            .foregroundStyle(SiennaTheme.inkBody)
                    }
                    .padding(10)
                    .siennaCard(cornerRadius: 10, fill: SiennaTheme.surfacePure, borderColor: SiennaTheme.crimson.opacity(0.3))
                }
            }
        }
        .padding(14)
        .siennaCard()
    }

    private var backupCard: some View {
        HStack {
            VStack(alignment: .leading, spacing: 3) {
                Text("Backup freshness")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(SiennaTheme.inkPrimary)
                Text("\(host.backup.target) · \(host.backup.ageDescription())")
                    .font(.caption)
                    .foregroundStyle(SiennaTheme.inkSecondary)
            }
            Spacer()
            Text(host.backup.state.label)
                .font(.caption.weight(.bold))
                .foregroundStyle(
                    host.backup.state == .fresh ? SiennaTheme.sage :
                    host.backup.state == .stale ? SiennaTheme.amber :
                    host.backup.state == .failed ? SiennaTheme.crimson : SiennaTheme.inkSecondary
                )
        }
        .padding(14)
        .siennaCard()
    }

    private var lanesSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Active lanes on \(host.name)")
                .font(.subheadline.weight(.bold))
                .foregroundStyle(SiennaTheme.inkPrimary)
            ForEach(lanes) { lane in
                AgentLaneRow(lane: lane, compact: false, onOpenT3: onOpenT3)
            }
        }
    }

    private func statBlock(title: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title)
                .font(.caption2)
                .foregroundStyle(SiennaTheme.inkSecondary)
            Text(value)
                .font(.caption.weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(SiennaTheme.inkPrimary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func resourceRow(title: String, detail: String, percent: Double, tint: Color) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack {
                Text(title)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(SiennaTheme.inkBody)
                Spacer()
                Text(detail)
                    .font(.caption.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(SiennaTheme.inkPrimary)
            }
            SegmentedMeterBar(percent: percent, segments: 20, tint: tint, height: 7, decorative: true)
        }
    }
}
