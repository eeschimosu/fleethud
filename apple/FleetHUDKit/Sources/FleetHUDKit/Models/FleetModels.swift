import Foundation

public enum FleetHealthSeverity: String, Codable, Sendable, CaseIterable, Comparable {
    case healthy
    case warning
    case critical

    private var rank: Int {
        switch self {
        case .healthy: 0
        case .warning: 1
        case .critical: 2
        }
    }

    public static func < (lhs: FleetHealthSeverity, rhs: FleetHealthSeverity) -> Bool {
        lhs.rank < rhs.rank
    }

    public var label: String {
        switch self {
        case .healthy: "Healthy"
        case .warning: "Attention"
        case .critical: "Critical"
        }
    }
}

public enum HostReachability: String, Codable, Sendable {
    case online
    case degraded
    case offline

    public var label: String {
        switch self {
        case .online: "Online"
        case .degraded: "Degraded"
        case .offline: "Offline"
        }
    }
}

public enum UnitsCheckState: String, Codable, Sendable {
    case verified
    case unavailable
    case unsupported
}

public struct CloudAlertRule: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let name: String
    public let metric: String
    public let thresholdPercent: Double
    public let severity: String

    public init(id: String, name: String, metric: String, thresholdPercent: Double, severity: String) {
        self.id = id
        self.name = name
        self.metric = metric
        self.thresholdPercent = thresholdPercent
        self.severity = severity
    }
}

public struct SystemUnitStatus: Identifiable, Codable, Sendable, Hashable {
    public let id: String
    public let name: String
    public let manager: String
    public let state: String
    public let detail: String

    public init(id: String, name: String, manager: String, state: String, detail: String) {
        self.id = id
        self.name = name
        self.manager = manager
        self.state = state
        self.detail = detail
    }
}

public enum BackupState: String, Codable, Sendable {
    case fresh
    case stale
    case failed
    case unknown

    public var label: String {
        switch self {
        case .fresh: "Fresh"
        case .stale: "Stale"
        case .failed: "Failed"
        case .unknown: "Unknown"
        }
    }
}

public struct BackupTelemetry: Codable, Sendable, Hashable {
    public let state: BackupState
    public let lastSuccessAt: Date?
    public let target: String

    public init(state: BackupState, lastSuccessAt: Date?, target: String) {
        self.state = state
        self.lastSuccessAt = lastSuccessAt
        self.target = target
    }

    public func ageDescription(referenceDate: Date = .now) -> String {
        guard let lastSuccessAt else { return "Never verified" }
        let seconds = max(0, Int(referenceDate.timeIntervalSince(lastSuccessAt)))
        if seconds < 3600 {
            return "\(max(1, seconds / 60))m ago"
        } else if seconds < 86_400 {
            return "\(seconds / 3600)h ago"
        } else {
            return "\(seconds / 86_400)d ago"
        }
    }
}

public struct AlertRuleSet: Codable, Sendable, Hashable {
    public var cpuWarningPercent: Double
    public var ramWarningPercent: Double
    public var ramCriticalPercent: Double
    public var diskWarningPercent: Double
    public var diskCriticalPercent: Double
    public var swapWarningPercent: Double
    public var quotaWarningPercent: Double
    public var quotaCriticalPercent: Double
    public var staleHeartbeatSeconds: TimeInterval

    public static let `default` = AlertRuleSet(
        cpuWarningPercent: 85,
        ramWarningPercent: 80,
        ramCriticalPercent: 92,
        diskWarningPercent: 82,
        diskCriticalPercent: 92,
        swapWarningPercent: 65,
        quotaWarningPercent: 75,
        quotaCriticalPercent: 90,
        staleHeartbeatSeconds: 120
    )

    public init(
        cpuWarningPercent: Double = 85,
        ramWarningPercent: Double = 80,
        ramCriticalPercent: Double = 92,
        diskWarningPercent: Double = 82,
        diskCriticalPercent: Double = 92,
        swapWarningPercent: Double = 65,
        quotaWarningPercent: Double = 75,
        quotaCriticalPercent: Double = 90,
        staleHeartbeatSeconds: TimeInterval = 120
    ) {
        self.cpuWarningPercent = cpuWarningPercent
        self.ramWarningPercent = ramWarningPercent
        self.ramCriticalPercent = ramCriticalPercent
        self.diskWarningPercent = diskWarningPercent
        self.diskCriticalPercent = diskCriticalPercent
        self.swapWarningPercent = swapWarningPercent
        self.quotaWarningPercent = quotaWarningPercent
        self.quotaCriticalPercent = quotaCriticalPercent
        self.staleHeartbeatSeconds = staleHeartbeatSeconds
    }

    public func severity(forCPU percent: Double) -> FleetHealthSeverity {
        percent >= cpuWarningPercent ? .warning : .healthy
    }

    public func severity(forRAM percent: Double) -> FleetHealthSeverity {
        if percent >= ramCriticalPercent { return .critical }
        if percent >= ramWarningPercent { return .warning }
        return .healthy
    }

    public func severity(forDisk percent: Double) -> FleetHealthSeverity {
        if percent >= diskCriticalPercent { return .critical }
        if percent >= diskWarningPercent { return .warning }
        return .healthy
    }

    public func severity(forSwap percent: Double) -> FleetHealthSeverity {
        percent >= swapWarningPercent ? .warning : .healthy
    }

    public func applying(cloudRules: [CloudAlertRule]) -> AlertRuleSet {
        var next = self
        for rule in cloudRules {
            let pct = min(100, max(10, rule.thresholdPercent))
            let isCrit = rule.severity.lowercased() == "critical"
            switch rule.metric.lowercased() {
            case "cpu":
                next.cpuWarningPercent = pct
            case "ram":
                if isCrit { next.ramCriticalPercent = pct } else { next.ramWarningPercent = pct }
            case "disk":
                if isCrit { next.diskCriticalPercent = pct } else { next.diskWarningPercent = pct }
            case "swap":
                next.swapWarningPercent = pct
            case "quota":
                if isCrit { next.quotaCriticalPercent = pct } else { next.quotaWarningPercent = pct }
            default:
                break
            }
        }
        return next
    }
}

/// One graphics card. Memory is zero when the driver does not report it, as on Apple silicon.
/// Percentages from the network. `Int(_:)` traps on a huge value, so none may get past decoding.
private func safePercent(_ value: Double) -> Double {
    value.isFinite ? min(100, max(0, value)) : 0
}

public struct GPUTelemetry: Codable, Sendable, Hashable {
    public let name: String
    public let utilPercent: Double
    public let memoryUsedGB: Double
    public let memoryTotalGB: Double

    public init(name: String, utilPercent: Double, memoryUsedGB: Double = 0, memoryTotalGB: Double = 0) {
        self.name = name
        self.utilPercent = safePercent(utilPercent)
        self.memoryUsedGB = memoryUsedGB
        self.memoryTotalGB = memoryTotalGB
    }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            name: try c.decode(String.self, forKey: .name),
            utilPercent: try c.decode(Double.self, forKey: .utilPercent),
            memoryUsedGB: try c.decode(Double.self, forKey: .memoryUsedGB),
            memoryTotalGB: try c.decode(Double.self, forKey: .memoryTotalGB)
        )
    }
}

public struct HostTelemetry: Identifiable, Codable, Sendable, Hashable {
    public let id: String
    public let name: String
    public let role: String
    public let os: String
    public let arch: String
    public let reachability: HostReachability
    public let lastSeenAt: Date
    public let uptimeSeconds: Int
    public let cpuPercent: Double
    public let loadAverage1m: Double
    public let memoryUsedGB: Double
    public let memoryTotalGB: Double
    public let swapUsedGB: Double
    public let swapTotalGB: Double
    public let diskUsedGB: Double
    public let diskTotalGB: Double
    public let unitsState: UnitsCheckState
    public let failedUnits: [SystemUnitStatus]
    public let backup: BackupTelemetry
    public let activeLaneCount: Int
    public let cpuHistory: [Double]
    public let errorMessage: String?
    public let gpus: [GPUTelemetry]

    public init(
        id: String,
        name: String,
        role: String,
        os: String,
        arch: String,
        reachability: HostReachability,
        lastSeenAt: Date,
        uptimeSeconds: Int,
        cpuPercent: Double,
        loadAverage1m: Double,
        memoryUsedGB: Double,
        memoryTotalGB: Double,
        swapUsedGB: Double,
        swapTotalGB: Double,
        diskUsedGB: Double,
        diskTotalGB: Double,
        unitsState: UnitsCheckState? = nil,
        failedUnits: [SystemUnitStatus],
        backup: BackupTelemetry,
        activeLaneCount: Int,
        cpuHistory: [Double],
        errorMessage: String? = nil,
        gpus: [GPUTelemetry] = []
    ) {
        self.id = id
        self.name = name
        self.role = role
        self.os = os
        self.arch = arch
        self.reachability = reachability
        self.lastSeenAt = lastSeenAt
        self.uptimeSeconds = uptimeSeconds
        self.cpuPercent = cpuPercent
        self.loadAverage1m = loadAverage1m
        self.memoryUsedGB = memoryUsedGB
        self.memoryTotalGB = memoryTotalGB
        self.swapUsedGB = swapUsedGB
        self.swapTotalGB = swapTotalGB
        self.diskUsedGB = diskUsedGB
        self.diskTotalGB = diskTotalGB
        self.unitsState = unitsState ?? (reachability == .offline ? .unavailable : .verified)
        self.failedUnits = failedUnits
        self.backup = backup
        self.activeLaneCount = activeLaneCount
        self.cpuHistory = cpuHistory
        self.errorMessage = errorMessage
        self.gpus = gpus
    }

    private enum CodingKeys: String, CodingKey {
        case id, name, role, os, arch, reachability, lastSeenAt, uptimeSeconds
        case cpuPercent, loadAverage1m, memoryUsedGB, memoryTotalGB
        case swapUsedGB, swapTotalGB, diskUsedGB, diskTotalGB
        case unitsState, failedUnits, backup, activeLaneCount, cpuHistory, errorMessage, gpus
    }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        role = try c.decode(String.self, forKey: .role)
        os = try c.decode(String.self, forKey: .os)
        arch = try c.decode(String.self, forKey: .arch)
        reachability = try c.decode(HostReachability.self, forKey: .reachability)
        lastSeenAt = try c.decode(Date.self, forKey: .lastSeenAt)
        uptimeSeconds = try c.decode(Int.self, forKey: .uptimeSeconds)
        cpuPercent = safePercent(try c.decode(Double.self, forKey: .cpuPercent))
        loadAverage1m = try c.decode(Double.self, forKey: .loadAverage1m)
        memoryUsedGB = try c.decode(Double.self, forKey: .memoryUsedGB)
        memoryTotalGB = try c.decode(Double.self, forKey: .memoryTotalGB)
        swapUsedGB = try c.decode(Double.self, forKey: .swapUsedGB)
        swapTotalGB = try c.decode(Double.self, forKey: .swapTotalGB)
        diskUsedGB = try c.decode(Double.self, forKey: .diskUsedGB)
        diskTotalGB = try c.decode(Double.self, forKey: .diskTotalGB)
        failedUnits = try c.decode([SystemUnitStatus].self, forKey: .failedUnits)
        backup = try c.decode(BackupTelemetry.self, forKey: .backup)
        activeLaneCount = try c.decode(Int.self, forKey: .activeLaneCount)
        cpuHistory = try c.decode([Double].self, forKey: .cpuHistory).map(safePercent)
        errorMessage = try c.decodeIfPresent(String.self, forKey: .errorMessage)
        gpus = try c.decodeIfPresent([GPUTelemetry].self, forKey: .gpus) ?? []
        unitsState = try c.decodeIfPresent(UnitsCheckState.self, forKey: .unitsState)
            ?? (reachability == .offline ? .unavailable : .verified)
    }

    public var memoryPercent: Double {
        guard memoryTotalGB > 0 else { return 0 }
        return min(100, max(0, (memoryUsedGB / memoryTotalGB) * 100))
    }

    public var swapPercent: Double {
        guard swapTotalGB > 0 else { return 0 }
        return min(100, max(0, (swapUsedGB / swapTotalGB) * 100))
    }

    public var diskPercent: Double {
        guard diskTotalGB > 0 else { return 0 }
        return min(100, max(0, (diskUsedGB / diskTotalGB) * 100))
    }

    public var formattedUptime: String {
        guard uptimeSeconds > 0 else { return "0m" }
        let days = uptimeSeconds / 86_400
        let hours = (uptimeSeconds % 86_400) / 3600
        let mins = (uptimeSeconds % 3600) / 60
        if days > 0 { return "\(days)d \(hours)h" }
        if hours > 0 { return "\(hours)h \(mins)m" }
        return "\(max(1, mins))m"
    }

    public func isStale(referenceDate: Date = .now, thresholdSeconds: TimeInterval = 120) -> Bool {
        referenceDate.timeIntervalSince(lastSeenAt) > thresholdSeconds
    }

    public func severity(referenceDate: Date = .now, rules: AlertRuleSet = .default) -> FleetHealthSeverity {
        if reachability == .offline
            || !failedUnits.isEmpty
            || backup.state == .failed
            || diskPercent >= rules.diskCriticalPercent
            || memoryPercent >= rules.ramCriticalPercent
        {
            return .critical
        }
        if reachability == .degraded
            || isStale(referenceDate: referenceDate, thresholdSeconds: rules.staleHeartbeatSeconds)
            || backup.state == .stale
            || cpuPercent >= rules.cpuWarningPercent
            || memoryPercent >= rules.ramWarningPercent
            || diskPercent >= rules.diskWarningPercent
            || swapPercent >= rules.swapWarningPercent
        {
            return .warning
        }
        return .healthy
    }
}

public enum AIProviderKind: String, Codable, Sendable, CaseIterable {
    case claude
    case codex
    case gemini
    case other

    public var displayName: String {
        switch self {
        case .claude: "Claude"
        case .codex: "Codex"
        case .gemini: "Gemini"
        case .other: "Agent"
        }
    }
}

public struct QuotaAccount: Identifiable, Codable, Sendable, Hashable {
    public let id: String
    public let provider: AIProviderKind
    public let accountLabel: String
    public let planName: String
    public let windowLabel: String
    public let usedPercent: Double
    public let resetsAt: Date
    public let burnRatePerHour: Double
    public let activeLanes: Int

    public init(
        id: String,
        provider: AIProviderKind,
        accountLabel: String,
        planName: String,
        windowLabel: String,
        usedPercent: Double,
        resetsAt: Date,
        burnRatePerHour: Double,
        activeLanes: Int
    ) {
        self.id = id
        self.provider = provider
        self.accountLabel = accountLabel
        self.planName = planName
        self.windowLabel = windowLabel
        self.usedPercent = safePercent(usedPercent)
        self.resetsAt = resetsAt
        self.burnRatePerHour = burnRatePerHour
        self.activeLanes = activeLanes
    }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            id: try c.decode(String.self, forKey: .id),
            provider: try c.decode(AIProviderKind.self, forKey: .provider),
            accountLabel: try c.decode(String.self, forKey: .accountLabel),
            planName: try c.decode(String.self, forKey: .planName),
            windowLabel: try c.decode(String.self, forKey: .windowLabel),
            usedPercent: try c.decode(Double.self, forKey: .usedPercent),
            resetsAt: try c.decode(Date.self, forKey: .resetsAt),
            burnRatePerHour: try c.decode(Double.self, forKey: .burnRatePerHour),
            activeLanes: try c.decode(Int.self, forKey: .activeLanes)
        )
    }

    public var remainingPercent: Double {
        max(0, 100 - usedPercent)
    }

    public var severity: FleetHealthSeverity {
        severity(rules: .default)
    }

    public func severity(rules: AlertRuleSet) -> FleetHealthSeverity {
        if usedPercent >= rules.quotaCriticalPercent { return .critical }
        if usedPercent >= rules.quotaWarningPercent { return .warning }
        return .healthy
    }

    public func resetCountdown(from referenceDate: Date = .now) -> String {
        let delta = Int(resetsAt.timeIntervalSince(referenceDate))
        if delta <= 0 { return "Resetting now" }
        let days = delta / 86_400
        let hours = (delta % 86_400) / 3600
        let minutes = (delta % 3600) / 60
        if days > 0 { return "\(days)d \(hours)h" }
        if hours > 0 { return "\(hours)h \(minutes)m" }
        return "\(max(1, minutes))m"
    }

    public var estimatedRunwayHours: Double? {
        guard burnRatePerHour > 0.1 else { return nil }
        return remainingPercent / burnRatePerHour
    }
}

public enum LaneState: String, Codable, Sendable {
    case running
    case waitingReview
    case blocked
    case idle

    public var label: String {
        switch self {
        case .running: "Running"
        case .waitingReview: "Review"
        case .blocked: "Blocked"
        case .idle: "Idle"
        }
    }
}

public enum PRCheckState: String, Codable, Sendable {
    case passing
    case running
    case failing
    case none

    public var label: String {
        switch self {
        case .passing: "Checks green"
        case .running: "CI running"
        case .failing: "CI failed"
        case .none: "No PR"
        }
    }
}

public struct AgentLane: Identifiable, Codable, Sendable, Hashable {
    public let id: String
    public let title: String
    public let hostId: String
    public let hostName: String
    public let agentName: String
    public let provider: AIProviderKind
    public let repo: String
    public let branch: String
    public let state: LaneState
    public let prNumber: Int?
    public let prCheckState: PRCheckState
    public let updatedAt: Date
    public let t3ThreadId: String

    public init(
        id: String,
        title: String,
        hostId: String,
        hostName: String,
        agentName: String,
        provider: AIProviderKind,
        repo: String,
        branch: String,
        state: LaneState,
        prNumber: Int?,
        prCheckState: PRCheckState,
        updatedAt: Date,
        t3ThreadId: String
    ) {
        self.id = id
        self.title = title
        self.hostId = hostId
        self.hostName = hostName
        self.agentName = agentName
        self.provider = provider
        self.repo = repo
        self.branch = branch
        self.state = state
        self.prNumber = prNumber
        self.prCheckState = prCheckState
        self.updatedAt = updatedAt
        self.t3ThreadId = t3ThreadId
    }

    /// Host, agent and branch, leaving out whatever the collector could not read.
    public var contextLine: String {
        let place = [repo, branch].filter { !$0.isEmpty }.joined(separator: "/")
        return [hostName, agentName, place].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    public var t3DeepLink: URL? {
        DeepLinkBuilder.t3ThreadURL(threadId: t3ThreadId, hostId: hostId)
    }

    public var severity: FleetHealthSeverity {
        if state == .blocked || prCheckState == .failing { return .critical }
        return .healthy
    }
}

public struct FleetAlert: Identifiable, Sendable, Hashable {
    public let id: String
    public let severity: FleetHealthSeverity
    public let title: String
    public let detail: String
    public let sourceId: String

    public init(id: String, severity: FleetHealthSeverity, title: String, detail: String, sourceId: String) {
        self.id = id
        self.severity = severity
        self.title = title
        self.detail = detail
        self.sourceId = sourceId
    }
}

public struct FleetSnapshot: Codable, Sendable, Hashable {
    public let schemaVersion: Int
    public let generatedAt: Date
    public let sourceName: String
    public let hosts: [HostTelemetry]
    public let quotas: [QuotaAccount]
    public let lanes: [AgentLane]
    public let alertRules: [CloudAlertRule]?

    public init(
        schemaVersion: Int = 1,
        generatedAt: Date = .now,
        sourceName: String,
        hosts: [HostTelemetry],
        quotas: [QuotaAccount],
        lanes: [AgentLane],
        alertRules: [CloudAlertRule]? = nil
    ) {
        self.schemaVersion = schemaVersion
        self.generatedAt = generatedAt
        self.sourceName = sourceName
        self.hosts = hosts
        self.quotas = quotas
        self.lanes = lanes
        self.alertRules = alertRules
    }

    public var onlineHostCount: Int {
        hosts.filter { $0.reachability != .offline }.count
    }

    public var runningLaneCount: Int {
        lanes.filter { $0.state == .running }.count
    }

    public var failedUnitCount: Int {
        hosts.reduce(0) { $0 + $1.failedUnits.count }
    }

    public func overallSeverity(referenceDate: Date = .now, rules: AlertRuleSet = .default) -> FleetHealthSeverity {
        let hostMax = hosts.map { $0.severity(referenceDate: referenceDate, rules: rules) }.max() ?? .healthy
        let quotaMax = quotas.map { $0.severity(rules: rules) }.max() ?? .healthy
        let laneMax = lanes.map(\.severity).max() ?? .healthy
        return max(hostMax, max(quotaMax, laneMax))
    }

    public func alerts(referenceDate: Date = .now, rules: AlertRuleSet = .default) -> [FleetAlert] {
        var result: [FleetAlert] = []
        for host in hosts {
            if host.reachability == .offline {
                result.append(FleetAlert(
                    id: "host-offline-\(host.id)",
                    severity: .critical,
                    title: "\(host.name) unreachable",
                    detail: host.errorMessage ?? "No heartbeat since \(host.lastSeenAt.formatted(date: .omitted, time: .shortened))",
                    sourceId: host.id
                ))
            } else {
                if host.memoryPercent >= rules.ramCriticalPercent {
                    result.append(FleetAlert(
                        id: "ram-crit-\(host.id)",
                        severity: .critical,
                        title: "\(host.name) RAM at \(Int(host.memoryPercent.rounded()))%",
                        detail: String(format: "%.1f / %.0f GB used — OOM risk for active agent lanes", host.memoryUsedGB, host.memoryTotalGB),
                        sourceId: host.id
                    ))
                } else if host.memoryPercent >= rules.ramWarningPercent {
                    result.append(FleetAlert(
                        id: "ram-warn-\(host.id)",
                        severity: .warning,
                        title: "\(host.name) RAM pressure (\(Int(host.memoryPercent.rounded()))%)",
                        detail: String(format: "%.1f / %.0f GB used", host.memoryUsedGB, host.memoryTotalGB),
                        sourceId: host.id
                    ))
                }
                if host.diskPercent >= rules.diskCriticalPercent {
                    result.append(FleetAlert(
                        id: "disk-crit-\(host.id)",
                        severity: .critical,
                        title: "\(host.name) disk at \(Int(host.diskPercent.rounded()))%",
                        detail: String(format: "%.0f / %.0f GB used — prune build caches", host.diskUsedGB, host.diskTotalGB),
                        sourceId: host.id
                    ))
                } else if host.diskPercent >= rules.diskWarningPercent {
                    result.append(FleetAlert(
                        id: "disk-warn-\(host.id)",
                        severity: .warning,
                        title: "\(host.name) disk pressure (\(Int(host.diskPercent.rounded()))%)",
                        detail: String(format: "%.0f / %.0f GB used", host.diskUsedGB, host.diskTotalGB),
                        sourceId: host.id
                    ))
                }
                if host.swapPercent >= rules.swapWarningPercent {
                    result.append(FleetAlert(
                        id: "swap-warn-\(host.id)",
                        severity: .warning,
                        title: "\(host.name) swap elevated (\(Int(host.swapPercent.rounded()))%)",
                        detail: String(format: "%.1f / %.0f GB swap used", host.swapUsedGB, host.swapTotalGB),
                        sourceId: host.id
                    ))
                }
                if host.cpuPercent >= rules.cpuWarningPercent {
                    result.append(FleetAlert(
                        id: "cpu-warn-\(host.id)",
                        severity: .warning,
                        title: "\(host.name) CPU saturation (\(Int(host.cpuPercent.rounded()))%)",
                        detail: String(format: "Load avg %.2f · %d active lanes", host.loadAverage1m, host.activeLaneCount),
                        sourceId: host.id
                    ))
                }
                if host.isStale(referenceDate: referenceDate, thresholdSeconds: rules.staleHeartbeatSeconds) {
                    result.append(FleetAlert(
                        id: "stale-\(host.id)",
                        severity: .warning,
                        title: "\(host.name) heartbeat stale",
                        detail: "Last reading \(host.lastSeenAt.formatted(.relative(presentation: .numeric)))",
                        sourceId: host.id
                    ))
                }
            }
            for unit in host.failedUnits {
                result.append(FleetAlert(
                    id: "unit-\(host.id)-\(unit.id)",
                    severity: .critical,
                    title: "\(host.name): \(unit.name) failed",
                    detail: unit.detail,
                    sourceId: host.id
                ))
            }
            if host.backup.state == .failed || host.backup.state == .stale {
                result.append(FleetAlert(
                    id: "backup-\(host.id)",
                    severity: host.backup.state == .failed ? .critical : .warning,
                    title: "\(host.name) backup \(host.backup.state.label.lowercased())",
                    detail: "\(host.backup.target) · \(host.backup.ageDescription(referenceDate: referenceDate))",
                    sourceId: host.id
                ))
            }
        }
        for quota in quotas {
            let qSeverity = quota.severity(rules: rules)
            guard qSeverity != .healthy else { continue }
            result.append(FleetAlert(
                id: "quota-\(quota.id)",
                severity: qSeverity,
                title: "\(quota.accountLabel) at \(Int(quota.usedPercent.rounded()))%",
                detail: "Resets in \(quota.resetCountdown(from: referenceDate)) · \(quota.activeLanes) active lanes",
                sourceId: quota.id
            ))
        }
        for lane in lanes where lane.prCheckState == .failing || lane.state == .blocked {
            result.append(FleetAlert(
                id: "lane-\(lane.id)",
                severity: .critical,
                title: "\(lane.title) needs attention",
                detail: "\(lane.hostName) · \(lane.prCheckState.label)",
                sourceId: lane.id
            ))
        }
        return result.sorted { $0.severity > $1.severity }
    }
}

public enum FleetScenario: String, CaseIterable, Identifiable, Sendable {
    case healthy = "All Green"
    case quotaPressure = "Quota Burn"
    case degradedOffline = "Host Offline"

    public var id: String { rawValue }

    public var subtitle: String {
        switch self {
        case .healthy: "4 hosts online · 6 parallel lanes"
        case .quotaPressure: "High token burn · Claude Max at 91%"
        case .degradedOffline: "CI node offline · failed unit + stale backup"
        }
    }
}

public enum TelemetrySourceMode: Hashable, Sendable {
    case demo(FleetScenario)
    case liveLocalMac
    case remoteCollector(URL)

    public var displayTitle: String {
        switch self {
        case .demo(let scenario): "Demo: \(scenario.rawValue)"
        case .liveLocalMac: "Live Local Mac"
        case .remoteCollector(let url): "Collector: \(url.host() ?? url.absoluteString)"
        }
    }
}
