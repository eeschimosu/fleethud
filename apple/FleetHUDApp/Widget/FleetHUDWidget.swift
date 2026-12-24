import ActivityKit
import FleetHUDKit
import SwiftUI
import WidgetKit

// MARK: - Live Activity Attributes (iOS Lock Screen & Dynamic Island)

public struct FleetLiveActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable, Sendable {
        public var onlineHosts: Int
        public var totalHosts: Int
        public var peakQuotaName: String
        public var peakQuotaPercent: Int
        public var quotaResetLabel: String
        public var runningLanes: Int
        public var criticalAlertCount: Int

        public init(
            onlineHosts: Int,
            totalHosts: Int,
            peakQuotaName: String,
            peakQuotaPercent: Int,
            quotaResetLabel: String,
            runningLanes: Int,
            criticalAlertCount: Int
        ) {
            self.onlineHosts = onlineHosts
            self.totalHosts = totalHosts
            self.peakQuotaName = peakQuotaName
            self.peakQuotaPercent = peakQuotaPercent
            self.quotaResetLabel = quotaResetLabel
            self.runningLanes = runningLanes
            self.criticalAlertCount = criticalAlertCount
        }
    }

    public var fleetName: String

    public init(fleetName: String = "FleetHUD") {
        self.fleetName = fleetName
    }
}

// MARK: - Widget Timeline

struct FleetWidgetEntry: TimelineEntry {
    let date: Date
    let snapshot: FleetSnapshot
}

struct FleetTimelineProvider: TimelineProvider {
    func placeholder(in context: Context) -> FleetWidgetEntry {
        FleetWidgetEntry(date: .now, snapshot: MockFleetProvider.snapshot(for: .healthy))
    }

    func getSnapshot(in context: Context, completion: @escaping (FleetWidgetEntry) -> Void) {
        completion(FleetWidgetEntry(date: .now, snapshot: MockFleetProvider.snapshot(for: .healthy)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<FleetWidgetEntry>) -> Void) {
        let now = Date()
        let entry = FleetWidgetEntry(date: now, snapshot: MockFleetProvider.snapshot(for: .healthy, now: now))
        let nextRefresh = Calendar.current.date(byAdding: .minute, value: 15, to: now) ?? now.addingTimeInterval(900)
        completion(Timeline(entries: [entry], policy: .after(nextRefresh)))
    }
}

// MARK: - Widget Views

struct FleetWidgetEntryView: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var renderingMode
    let entry: FleetWidgetEntry

    var body: some View {
        switch family {
        case .systemSmall:
            smallWidget
        case .systemMedium:
            mediumWidget
        case .accessoryCircular:
            circularLockScreen
        case .accessoryRectangular:
            rectangularLockScreen
        default:
            mediumWidget
        }
    }

    private var smallWidget: some View {
        let topQuota = entry.snapshot.quotas.max(by: { $0.usedPercent < $1.usedPercent })
        let severity = entry.snapshot.overallSeverity(referenceDate: entry.date)
        return VStack(alignment: .leading, spacing: 8) {
            HStack {
                statusMark(severity)
                Text("FleetHUD demo")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(SiennaTheme.inkPrimary)
                Spacer()
            }

            VStack(alignment: .leading, spacing: 2) {
                Text("\(entry.snapshot.onlineHostCount)/\(entry.snapshot.hosts.count)")
                    .font(.title2.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(SiennaTheme.inkPrimary)
                Text("hosts online · \(entry.snapshot.runningLaneCount) lanes")
                    .font(.caption2)
                    .foregroundStyle(SiennaTheme.inkSecondary)
            }

            Spacer(minLength: 0)

            if let q = topQuota {
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(q.accountLabel)
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(SiennaTheme.inkBody)
                            .lineLimit(1)
                        Spacer()
                        Text("\(Int(q.usedPercent.rounded()))%")
                            .font(.caption2.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(SiennaTheme.color(for: q.severity))
                    }
                    meter(q, height: 5)
                }
            }
        }
        .containerBackground(SiennaTheme.canvas, for: .widget)
        .widgetURL(URL(string: "fleethud://tab/fleet"))
    }

    private var mediumWidget: some View {
        let severity = entry.snapshot.overallSeverity(referenceDate: entry.date)
        return HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 5) {
                HStack(spacing: 6) {
                    statusMark(severity)
                    Text("FleetHUD demo")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(SiennaTheme.inkPrimary)
                }

                ForEach(entry.snapshot.hosts.prefix(4)) { host in
                    HStack(spacing: 6) {
                        statusMark(host.severity(referenceDate: entry.date))
                        Text(host.name)
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(SiennaTheme.inkPrimary)
                            .lineLimit(1)
                        Spacer()
                        Text("\(Int(host.cpuPercent.rounded()))%")
                            .font(.caption2.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(SiennaTheme.inkSecondary)
                    }
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity)

            Divider().overlay(SiennaTheme.hairline)

            VStack(alignment: .leading, spacing: 5) {
                Text("Quotas")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(SiennaTheme.inkSecondary)
                ForEach(entry.snapshot.quotas.prefix(3)) { quota in
                    VStack(alignment: .leading, spacing: 2.5) {
                        HStack {
                            Text(quota.accountLabel)
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(SiennaTheme.inkPrimary)
                                .lineLimit(1)
                            Spacer()
                            Text("\(Int(quota.usedPercent.rounded()))%")
                                .font(.caption2.weight(.bold))
                                .monospacedDigit()
                                .foregroundStyle(SiennaTheme.color(for: quota.severity))
                        }
                        meter(quota, height: 4)
                    }
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity)
        }
        .containerBackground(SiennaTheme.canvas, for: .widget)
        .widgetURL(URL(string: "fleethud://tab/quotas"))
    }

    @ViewBuilder
    private func statusMark(_ severity: FleetHealthSeverity) -> some View {
        if renderingMode == .fullColor {
            Circle()
                .fill(SiennaTheme.fill(for: severity))
                .frame(width: 8, height: 8)
        } else {
            Image(systemName: severity == .healthy ? "checkmark.circle.fill" : "exclamationmark.triangle.fill")
                .font(.caption2)
                .widgetAccentable()
        }
    }

    /// Tinted and clear Home Screens keep only opacity, so the fill and track must differ in opacity.
    @ViewBuilder
    private func meter(_ quota: QuotaAccount, height: CGFloat) -> some View {
        if renderingMode == .fullColor {
            SegmentedMeterBar(percent: quota.usedPercent, segments: 10, tint: SiennaTheme.fill(for: quota.severity), height: height)
        } else {
            Capsule()
                .fill(.primary.opacity(0.25))
                .overlay(alignment: .leading) {
                    GeometryReader { proxy in
                        Capsule()
                            .frame(width: proxy.size.width * min(1, quota.usedPercent / 100))
                            .widgetAccentable()
                    }
                }
                .frame(height: height)
                .accessibilityLabel("\(Int(quota.usedPercent.rounded())) percent")
        }
    }

    private var circularLockScreen: some View {
        let peak = entry.snapshot.quotas.map(\.usedPercent).max() ?? 0
        return Gauge(value: peak, in: 0...100) {
            Text("Demo")
        } currentValueLabel: {
            Text("\(Int(peak.rounded()))")
                .monospacedDigit()
        }
        .gaugeStyle(.accessoryCircular)
        .containerBackground(for: .widget) { AccessoryWidgetBackground() }
        .widgetURL(URL(string: "fleethud://tab/quotas"))
    }

    private var rectangularLockScreen: some View {
        let peakQuota = entry.snapshot.quotas.max(by: { $0.usedPercent < $1.usedPercent })
        let peakRAM = Int((entry.snapshot.hosts.map(\.memoryPercent).max() ?? 0).rounded())
        return VStack(alignment: .leading, spacing: 2) {
            Text("FleetHUD Demo · \(entry.snapshot.onlineHostCount)/\(entry.snapshot.hosts.count) · RAM \(peakRAM)%")
                .font(.caption.weight(.bold))
                .monospacedDigit()
                .lineLimit(1)
            if let peakQuota {
                Text("\(peakQuota.accountLabel) \(Int(peakQuota.usedPercent.rounded()))% · \(peakQuota.resetCountdown(from: entry.date))")
                    .font(.caption2)
                    .monospacedDigit()
                    .lineLimit(1)
            }
        }
        .containerBackground(.clear, for: .widget)
        .widgetURL(URL(string: "fleethud://tab/fleet"))
    }
}

struct FleetSummaryWidget: Widget {
    let kind = "FleetSummaryWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: FleetTimelineProvider()) { entry in
            FleetWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("FleetHUD Monitor")
        .description("Hosts, AI quota burn, and active agent lanes. Shows demo data until your fleet is connected.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}

struct FleetLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: FleetLiveActivityAttributes.self) { context in
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(context.attributes.fleetName)
                        .font(.caption.weight(.bold))
                        .foregroundStyle(SiennaTheme.inkPrimary)
                    Text("\(context.state.onlineHosts)/\(context.state.totalHosts) hosts · \(context.state.runningLanes) lanes")
                        .font(.caption2)
                        .monospacedDigit()
                        .foregroundStyle(SiennaTheme.inkSecondary)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    Text("\(context.state.peakQuotaName) \(context.state.peakQuotaPercent)%")
                        .font(.caption.weight(.bold))
                        .monospacedDigit()
                        .foregroundStyle(SiennaTheme.accentText)
                    Text("Resets \(context.state.quotaResetLabel)")
                        .font(.caption2)
                        .foregroundStyle(SiennaTheme.inkSecondary)
                }
            }
            .padding(14)
            .activityBackgroundTint(SiennaTheme.canvas)
            .activitySystemActionForegroundColor(SiennaTheme.inkPrimary)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Text("\(context.state.onlineHosts)/\(context.state.totalHosts) hosts")
                        .font(.caption.weight(.bold))
                        .monospacedDigit()
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text("\(context.state.peakQuotaPercent)% quota")
                        .font(.caption.weight(.bold))
                        .monospacedDigit()
                        .foregroundStyle(SiennaTheme.accentOnBlack)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text("\(context.state.runningLanes) active agent lanes · resets in \(context.state.quotaResetLabel)")
                        .font(.caption2)
                }
            } compactLeading: {
                Text("\(context.state.onlineHosts)/\(context.state.totalHosts)")
                    .font(.caption2.weight(.bold))
                    .monospacedDigit()
            } compactTrailing: {
                Text("\(context.state.peakQuotaPercent)%")
                    .font(.caption2.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(SiennaTheme.accentOnBlack)
            } minimal: {
                Text("\(context.state.runningLanes)")
                    .font(.caption2.weight(.bold))
            }
        }
    }
}

@main
struct FleetHUDWidgetBundle: WidgetBundle {
    var body: some Widget {
        FleetSummaryWidget()
        FleetLiveActivityWidget()
    }
}
