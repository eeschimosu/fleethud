import Foundation

public protocol TelemetryProvider: Sendable {
    func fetchSnapshot() async throws -> FleetSnapshot
}

public enum TelemetryProviderError: LocalizedError, Sendable {
    case invalidEndpoint(String)
    case insecureTransport(String, hasToken: Bool)
    case responseTooLarge(Int)
    case unexpectedStatusCode(Int)
    case decodingFailed(String)
    case unreachable(String)

    public var errorDescription: String? {
        switch self {
        case .invalidEndpoint(let value): "Invalid collector URL: \(value)"
        case .insecureTransport(let host, let hasToken):
            hasToken
                ? "Refusing to send Bearer credentials over plain HTTP to \(host). Use https:// (or tailscale serve / --tls-cert)."
                : "Refusing plain HTTP to remote host \(host). Use https:// (or tailscale serve / --tls-cert); plain HTTP is allowed on localhost only."
        case .responseTooLarge(let bytes): "Collector response exceeded limit (\(bytes) bytes)."
        case .unexpectedStatusCode(let code): "Collector returned HTTP \(code)"
        case .decodingFailed(let detail): "Telemetry payload could not be decoded: \(detail)"
        case .unreachable(let detail): "Collector unreachable: \(detail)"
        }
    }
}

private final class SafeRedirectDelegate: NSObject, URLSessionTaskDelegate, Sendable {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        // Never forward Authorization headers across redirects to prevent credential leakage
        guard let originalHost = task.originalRequest?.url?.host?.lowercased(),
              let nextHost = request.url?.host?.lowercased(),
              originalHost == nextHost,
              request.url?.scheme?.lowercased() == "https"
        else {
            completionHandler(nil)
            return
        }
        var sanitized = request
        sanitized.setValue(nil, forHTTPHeaderField: "Authorization")
        completionHandler(sanitized)
    }
}

public struct HTTPJSONTelemetryProvider: TelemetryProvider {
    public let endpoint: URL
    public let bearerToken: String?
    public let timeoutSeconds: TimeInterval

    private static let safeSession: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        return URLSession(configuration: config, delegate: SafeRedirectDelegate(), delegateQueue: nil)
    }()

    public init(endpoint: URL, bearerToken: String? = nil, timeoutSeconds: TimeInterval = 4.0) {
        self.endpoint = endpoint
        self.bearerToken = bearerToken
        self.timeoutSeconds = timeoutSeconds
    }

    public static func isLoopbackHost(_ host: String?) -> Bool {
        guard let h = host?.lowercased() else { return false }
        return h == "127.0.0.1" || h == "localhost" || h == "::1" || h == "[::1]"
    }

    public static func validateTransport(url: URL, hasBearerToken: Bool) throws {
        guard let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http",
              let host = url.host(), !host.isEmpty
        else {
            throw TelemetryProviderError.invalidEndpoint(url.absoluteString)
        }
        if scheme == "http" && !isLoopbackHost(host) {
            throw TelemetryProviderError.insecureTransport(host, hasToken: hasBearerToken)
        }
    }

    public static let maxResponseBytes = 4 * 1024 * 1024

    public func fetchSnapshot() async throws -> FleetSnapshot {
        let hasToken = !(bearerToken?.isEmpty ?? true)
        try Self.validateTransport(url: endpoint, hasBearerToken: hasToken)

        var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeoutSeconds)
        request.httpMethod = "GET"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let bearerToken, !bearerToken.isEmpty {
            request.setValue("Bearer \(bearerToken)", forHTTPHeaderField: "Authorization")
        }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await Self.safeSession.data(for: request)
        } catch {
            throw TelemetryProviderError.unreachable(error.localizedDescription)
        }

        if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            throw TelemetryProviderError.unexpectedStatusCode(http.statusCode)
        }
        if data.count > Self.maxResponseBytes {
            throw TelemetryProviderError.responseTooLarge(data.count)
        }

        let decoder = Self.makeDecoder()
        do {
            return try decoder.decode(FleetSnapshot.self, from: data)
        } catch let snapshotError {
            // Also accept a single-host JSON payload directly from `fleethud-agent /v1/host`
            do {
                let host = try decoder.decode(HostTelemetry.self, from: data)
                return FleetSnapshot(
                    schemaVersion: 1,
                    generatedAt: .now,
                    sourceName: "Agent (\(host.name))",
                    hosts: [host],
                    quotas: [],
                    lanes: []
                )
            } catch {
                throw TelemetryProviderError.decodingFailed(snapshotError.localizedDescription)
            }
        }
    }

    public static func makeDecoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { dec in
            let container = try dec.singleValueContainer()
            let raw = try container.decode(String.self)
            if let date = parseISO8601Date(raw) {
                return date
            }
            throw DecodingError.dataCorruptedError(
                in: container,
                debugDescription: "Expected ISO-8601 date string, got \(raw)"
            )
        }
        return decoder
    }

    /// Accepts both fractional-second and whole-second ISO-8601 dates across iOS 18+ and macOS 15+.
    public static func parseISO8601Date(_ raw: String) -> Date? {
        let withFractional = ISO8601DateFormatter()
        withFractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = withFractional.date(from: raw) {
            return date
        }
        let wholeSeconds = ISO8601DateFormatter()
        wholeSeconds.formatOptions = [.withInternetDateTime]
        return wholeSeconds.date(from: raw)
    }
}

public struct MockFleetProvider: TelemetryProvider {
    public let scenario: FleetScenario

    public init(scenario: FleetScenario = .healthy) {
        self.scenario = scenario
    }

    public func fetchSnapshot() async throws -> FleetSnapshot {
        Self.snapshot(for: scenario)
    }

    public static func snapshot(for scenario: FleetScenario, now: Date = .now) -> FleetSnapshot {
        switch scenario {
        case .healthy:
            return FleetSnapshot(
                schemaVersion: 1,
                generatedAt: now,
                sourceName: "Demo Fleet · All Green",
                hosts: [
                    HostTelemetry(
                        id: "macbook-primary",
                        name: "macbook-m4",
                        role: "Primary Mac",
                        os: "macOS 26.4",
                        arch: "arm64",
                        reachability: .online,
                        lastSeenAt: now.addingTimeInterval(-6),
                        uptimeSeconds: 412_800,
                        cpuPercent: 34,
                        loadAverage1m: 2.14,
                        memoryUsedGB: 29.8,
                        memoryTotalGB: 48,
                        swapUsedGB: 0.4,
                        swapTotalGB: 8,
                        diskUsedGB: 512,
                        diskTotalGB: 1000,
                        failedUnits: [],
                        backup: BackupTelemetry(state: .fresh, lastSuccessAt: now.addingTimeInterval(-2400), target: "restic-s3"),
                        activeLaneCount: 2,
                        cpuHistory: [24, 28, 36, 31, 40, 35, 34]
                    ),
                    HostTelemetry(
                        id: "worker-01",
                        name: "worker-01",
                        role: "Agent Runner",
                        os: "Ubuntu 24.04",
                        arch: "x86_64",
                        reachability: .online,
                        lastSeenAt: now.addingTimeInterval(-4),
                        uptimeSeconds: 1_904_400,
                        cpuPercent: 68,
                        loadAverage1m: 5.42,
                        memoryUsedGB: 42.6,
                        memoryTotalGB: 64,
                        swapUsedGB: 1.1,
                        swapTotalGB: 16,
                        diskUsedGB: 340,
                        diskTotalGB: 1000,
                        failedUnits: [],
                        backup: BackupTelemetry(state: .fresh, lastSuccessAt: now.addingTimeInterval(-5400), target: "borg-nas"),
                        activeLaneCount: 3,
                        cpuHistory: [52, 60, 65, 71, 66, 70, 68]
                    ),
                    HostTelemetry(
                        id: "ci-node",
                        name: "ci-node",
                        role: "CI Runner",
                        os: "macOS 26.4",
                        arch: "arm64",
                        reachability: .online,
                        lastSeenAt: now.addingTimeInterval(-9),
                        uptimeSeconds: 982_200,
                        cpuPercent: 49,
                        loadAverage1m: 3.10,
                        memoryUsedGB: 17.4,
                        memoryTotalGB: 32,
                        swapUsedGB: 0.2,
                        swapTotalGB: 8,
                        diskUsedGB: 298,
                        diskTotalGB: 512,
                        failedUnits: [],
                        backup: BackupTelemetry(state: .fresh, lastSuccessAt: now.addingTimeInterval(-9200), target: "tm-nas"),
                        activeLaneCount: 1,
                        cpuHistory: [18, 35, 62, 58, 44, 51, 49]
                    ),
                    HostTelemetry(
                        id: "linux-desk",
                        name: "linux-desk",
                        role: "Workstation",
                        os: "Arch Linux",
                        arch: "x86_64",
                        reachability: .online,
                        lastSeenAt: now.addingTimeInterval(-11),
                        uptimeSeconds: 618_900,
                        cpuPercent: 19,
                        loadAverage1m: 0.86,
                        memoryUsedGB: 13.1,
                        memoryTotalGB: 32,
                        swapUsedGB: 0.0,
                        swapTotalGB: 16,
                        diskUsedGB: 412,
                        diskTotalGB: 2000,
                        failedUnits: [],
                        backup: BackupTelemetry(state: .fresh, lastSuccessAt: now.addingTimeInterval(-3600), target: "restic-s3"),
                        activeLaneCount: 0,
                        cpuHistory: [14, 17, 22, 19, 16, 20, 19]
                    ),
                ],
                quotas: [
                    QuotaAccount(
                        id: "claude-a",
                        provider: .claude,
                        accountLabel: "Claude Max A",
                        planName: "5h rolling window",
                        windowLabel: "5h",
                        usedPercent: 64,
                        resetsAt: now.addingTimeInterval(6120),
                        burnRatePerHour: 14.5,
                        activeLanes: 3
                    ),
                    QuotaAccount(
                        id: "claude-b",
                        provider: .claude,
                        accountLabel: "Claude Max B",
                        planName: "5h rolling window",
                        windowLabel: "5h",
                        usedPercent: 28,
                        resetsAt: now.addingTimeInterval(13_200),
                        burnRatePerHour: 6.0,
                        activeLanes: 1
                    ),
                    QuotaAccount(
                        id: "codex-pro",
                        provider: .codex,
                        accountLabel: "Codex Pro",
                        planName: "Daily burst pool",
                        windowLabel: "24h",
                        usedPercent: 46,
                        resetsAt: now.addingTimeInterval(29_400),
                        burnRatePerHour: 4.8,
                        activeLanes: 1
                    ),
                    QuotaAccount(
                        id: "gemini-pro",
                        provider: .gemini,
                        accountLabel: "Gemini Ultra",
                        planName: "Daily agent pool",
                        windowLabel: "24h",
                        usedPercent: 39,
                        resetsAt: now.addingTimeInterval(34_800),
                        burnRatePerHour: 5.2,
                        activeLanes: 1
                    ),
                ],
                lanes: [
                    AgentLane(
                        id: "lane-1",
                        title: "Swift 6 widget timeline refresh",
                        hostId: "macbook-primary",
                        hostName: "macbook-m4",
                        agentName: "Gemini 2.5 Pro",
                        provider: .gemini,
                        repo: "fleethud",
                        branch: "feat/widget-refresh",
                        state: .running,
                        prNumber: 142,
                        prCheckState: .passing,
                        updatedAt: now.addingTimeInterval(-42),
                        t3ThreadId: "thr_01fh_widget"
                    ),
                    AgentLane(
                        id: "lane-2",
                        title: "Go read-only host collector tests",
                        hostId: "worker-01",
                        hostName: "worker-01",
                        agentName: "Claude Opus",
                        provider: .claude,
                        repo: "fleethud",
                        branch: "feat/go-collector",
                        state: .running,
                        prNumber: 143,
                        prCheckState: .running,
                        updatedAt: now.addingTimeInterval(-18),
                        t3ThreadId: "thr_02fh_agent"
                    ),
                    AgentLane(
                        id: "lane-3",
                        title: "Billing webhook idempotency guard",
                        hostId: "worker-01",
                        hostName: "worker-01",
                        agentName: "Claude Opus",
                        provider: .claude,
                        repo: "core-api",
                        branch: "fix/webhook-dedupe",
                        state: .waitingReview,
                        prNumber: 889,
                        prCheckState: .passing,
                        updatedAt: now.addingTimeInterval(-310),
                        t3ThreadId: "thr_03ca_webhook"
                    ),
                    AgentLane(
                        id: "lane-4",
                        title: "Cloudflare Workers cache headers",
                        hostId: "worker-01",
                        hostName: "worker-01",
                        agentName: "Codex",
                        provider: .codex,
                        repo: "edge-site",
                        branch: "perf/cache-headers",
                        state: .running,
                        prNumber: 57,
                        prCheckState: .passing,
                        updatedAt: now.addingTimeInterval(-95),
                        t3ThreadId: "thr_04es_cache"
                    ),
                    AgentLane(
                        id: "lane-5",
                        title: "iOS Snapshot UI regression pass",
                        hostId: "ci-node",
                        hostName: "ci-node",
                        agentName: "Claude Sonnet",
                        provider: .claude,
                        repo: "fleethud",
                        branch: "test/ios-snapshots",
                        state: .running,
                        prNumber: 144,
                        prCheckState: .running,
                        updatedAt: now.addingTimeInterval(-64),
                        t3ThreadId: "thr_05fh_snap"
                    ),
                    AgentLane(
                        id: "lane-6",
                        title: "Zero-downtime SQLite migration check",
                        hostId: "macbook-primary",
                        hostName: "macbook-m4",
                        agentName: "Claude Opus",
                        provider: .claude,
                        repo: "sync-engine",
                        branch: "chore/sqlite-wal",
                        state: .waitingReview,
                        prNumber: 311,
                        prCheckState: .passing,
                        updatedAt: now.addingTimeInterval(-540),
                        t3ThreadId: "thr_06se_wal"
                    ),
                ]
            )

        case .quotaPressure:
            return FleetSnapshot(
                schemaVersion: 1,
                generatedAt: now,
                sourceName: "Demo Fleet · Quota Burn",
                hosts: [
                    HostTelemetry(
                        id: "macbook-primary",
                        name: "macbook-m4",
                        role: "Primary Mac",
                        os: "macOS 26.4",
                        arch: "arm64",
                        reachability: .online,
                        lastSeenAt: now.addingTimeInterval(-5),
                        uptimeSeconds: 412_800,
                        cpuPercent: 79,
                        loadAverage1m: 6.18,
                        memoryUsedGB: 39.2,
                        memoryTotalGB: 48,
                        swapUsedGB: 3.1,
                        swapTotalGB: 8,
                        diskUsedGB: 540,
                        diskTotalGB: 1000,
                        failedUnits: [],
                        backup: BackupTelemetry(state: .fresh, lastSuccessAt: now.addingTimeInterval(-1800), target: "restic-s3"),
                        activeLaneCount: 2,
                        cpuHistory: [58, 66, 72, 81, 77, 83, 79]
                    ),
                    HostTelemetry(
                        id: "worker-01",
                        name: "worker-01",
                        role: "Agent Runner",
                        os: "Ubuntu 24.04",
                        arch: "x86_64",
                        reachability: .degraded,
                        lastSeenAt: now.addingTimeInterval(-12),
                        uptimeSeconds: 1_904_400,
                        cpuPercent: 91,
                        loadAverage1m: 11.4,
                        memoryUsedGB: 55.2,
                        memoryTotalGB: 64,
                        swapUsedGB: 7.4,
                        swapTotalGB: 16,
                        diskUsedGB: 842,
                        diskTotalGB: 1000,
                        failedUnits: [],
                        backup: BackupTelemetry(state: .fresh, lastSuccessAt: now.addingTimeInterval(-4200), target: "borg-nas"),
                        activeLaneCount: 4,
                        cpuHistory: [74, 80, 86, 92, 94, 89, 91]
                    ),
                    HostTelemetry(
                        id: "ci-node",
                        name: "ci-node",
                        role: "CI Runner",
                        os: "macOS 26.4",
                        arch: "arm64",
                        reachability: .online,
                        lastSeenAt: now.addingTimeInterval(-7),
                        uptimeSeconds: 982_200,
                        cpuPercent: 64,
                        loadAverage1m: 4.30,
                        memoryUsedGB: 21.8,
                        memoryTotalGB: 32,
                        swapUsedGB: 0.9,
                        swapTotalGB: 8,
                        diskUsedGB: 315,
                        diskTotalGB: 512,
                        failedUnits: [],
                        backup: BackupTelemetry(state: .fresh, lastSuccessAt: now.addingTimeInterval(-7200), target: "tm-nas"),
                        activeLaneCount: 0,
                        cpuHistory: [41, 55, 68, 61, 67, 63, 64]
                    ),
                ],
                quotas: [
                    QuotaAccount(
                        id: "claude-a",
                        provider: .claude,
                        accountLabel: "Claude Max A",
                        planName: "5h rolling window",
                        windowLabel: "5h",
                        usedPercent: 91,
                        resetsAt: now.addingTimeInterval(4980),
                        burnRatePerHour: 24.0,
                        activeLanes: 4
                    ),
                    QuotaAccount(
                        id: "claude-b",
                        provider: .claude,
                        accountLabel: "Claude Max B",
                        planName: "5h rolling window",
                        windowLabel: "5h",
                        usedPercent: 79,
                        resetsAt: now.addingTimeInterval(7800),
                        burnRatePerHour: 16.5,
                        activeLanes: 2
                    ),
                    QuotaAccount(
                        id: "codex-pro",
                        provider: .codex,
                        accountLabel: "Codex Pro",
                        planName: "Daily burst pool",
                        windowLabel: "24h",
                        usedPercent: 52,
                        resetsAt: now.addingTimeInterval(26_400),
                        burnRatePerHour: 5.0,
                        activeLanes: 1
                    ),
                    QuotaAccount(
                        id: "gemini-pro",
                        provider: .gemini,
                        accountLabel: "Gemini Ultra",
                        planName: "Daily agent pool",
                        windowLabel: "24h",
                        usedPercent: 34,
                        resetsAt: now.addingTimeInterval(32_100),
                        burnRatePerHour: 4.1,
                        activeLanes: 1
                    ),
                ],
                lanes: [
                    AgentLane(
                        id: "lane-q1",
                        title: "Parallel PR rebase wave (6 files)",
                        hostId: "worker-01",
                        hostName: "worker-01",
                        agentName: "Claude Opus",
                        provider: .claude,
                        repo: "core-api",
                        branch: "refactor/auth-v3",
                        state: .running,
                        prNumber: 901,
                        prCheckState: .running,
                        updatedAt: now.addingTimeInterval(-12),
                        t3ThreadId: "thr_q1_auth"
                    ),
                    AgentLane(
                        id: "lane-q2",
                        title: "Menu bar sparkline GPU pass",
                        hostId: "macbook-primary",
                        hostName: "macbook-m4",
                        agentName: "Gemini 2.5 Pro",
                        provider: .gemini,
                        repo: "fleethud",
                        branch: "perf/sparkline",
                        state: .running,
                        prNumber: 148,
                        prCheckState: .passing,
                        updatedAt: now.addingTimeInterval(-25),
                        t3ThreadId: "thr_q2_spark"
                    ),
                    AgentLane(
                        id: "lane-q3",
                        title: "Rate-limit backoff retry queue",
                        hostId: "worker-01",
                        hostName: "worker-01",
                        agentName: "Claude Opus",
                        provider: .claude,
                        repo: "worker-queue",
                        branch: "fix/retry-jitter",
                        state: .blocked,
                        prNumber: 204,
                        prCheckState: .failing,
                        updatedAt: now.addingTimeInterval(-190),
                        t3ThreadId: "thr_q3_retry"
                    ),
                ]
            )

        case .degradedOffline:
            return FleetSnapshot(
                schemaVersion: 1,
                generatedAt: now,
                sourceName: "Demo Fleet · Fault Drill",
                hosts: [
                    HostTelemetry(
                        id: "macbook-primary",
                        name: "macbook-m4",
                        role: "Primary Mac",
                        os: "macOS 26.4",
                        arch: "arm64",
                        reachability: .online,
                        lastSeenAt: now.addingTimeInterval(-4),
                        uptimeSeconds: 412_800,
                        cpuPercent: 27,
                        loadAverage1m: 1.82,
                        memoryUsedGB: 24.4,
                        memoryTotalGB: 48,
                        swapUsedGB: 0.2,
                        swapTotalGB: 8,
                        diskUsedGB: 512,
                        diskTotalGB: 1000,
                        failedUnits: [],
                        backup: BackupTelemetry(state: .fresh, lastSuccessAt: now.addingTimeInterval(-1500), target: "restic-s3"),
                        activeLaneCount: 1,
                        cpuHistory: [29, 25, 31, 28, 26, 27, 27]
                    ),
                    HostTelemetry(
                        id: "worker-01",
                        name: "worker-01",
                        role: "Agent Runner",
                        os: "Ubuntu 24.04",
                        arch: "x86_64",
                        reachability: .degraded,
                        lastSeenAt: now.addingTimeInterval(-21),
                        uptimeSeconds: 1_904_400,
                        cpuPercent: 74,
                        loadAverage1m: 6.95,
                        memoryUsedGB: 59.4,
                        memoryTotalGB: 64,
                        swapUsedGB: 11.2,
                        swapTotalGB: 16,
                        diskUsedGB: 938,
                        diskTotalGB: 1000,
                        failedUnits: [
                            SystemUnitStatus(
                                id: "restic-backup.service",
                                name: "restic-backup.service",
                                manager: "systemd",
                                state: "failed",
                                detail: "Exit code 1 · repository lock stale after OOM kill"
                            ),
                            SystemUnitStatus(
                                id: "docker-prune.timer",
                                name: "docker-prune.timer",
                                manager: "systemd",
                                state: "failed",
                                detail: "Disk usage at 94% — build cache cleanup missed"
                            ),
                        ],
                        backup: BackupTelemetry(state: .stale, lastSuccessAt: now.addingTimeInterval(-172_800), target: "borg-nas"),
                        activeLaneCount: 2,
                        cpuHistory: [60, 65, 78, 82, 71, 76, 74]
                    ),
                    HostTelemetry(
                        id: "ci-node",
                        name: "ci-node",
                        role: "CI Runner",
                        os: "macOS 26.4",
                        arch: "arm64",
                        reachability: .offline,
                        lastSeenAt: now.addingTimeInterval(-1440),
                        uptimeSeconds: 0,
                        cpuPercent: 0,
                        loadAverage1m: 0,
                        memoryUsedGB: 0,
                        memoryTotalGB: 32,
                        swapUsedGB: 0,
                        swapTotalGB: 8,
                        diskUsedGB: 298,
                        diskTotalGB: 512,
                        failedUnits: [],
                        backup: BackupTelemetry(state: .failed, lastSuccessAt: now.addingTimeInterval(-259_200), target: "tm-nas"),
                        activeLaneCount: 0,
                        cpuHistory: [48, 52, 49, 0, 0, 0, 0],
                        errorMessage: "Tailscale peer unreachable · TCP timeout after 4.0s on :9420"
                    ),
                ],
                quotas: [
                    QuotaAccount(
                        id: "claude-a",
                        provider: .claude,
                        accountLabel: "Claude Max A",
                        planName: "5h rolling window",
                        windowLabel: "5h",
                        usedPercent: 83,
                        resetsAt: now.addingTimeInterval(3300),
                        burnRatePerHour: 12.0,
                        activeLanes: 2
                    ),
                    QuotaAccount(
                        id: "codex-pro",
                        provider: .codex,
                        accountLabel: "Codex Pro",
                        planName: "Daily burst pool",
                        windowLabel: "24h",
                        usedPercent: 31,
                        resetsAt: now.addingTimeInterval(21_600),
                        burnRatePerHour: 3.0,
                        activeLanes: 1
                    ),
                ],
                lanes: [
                    AgentLane(
                        id: "lane-d1",
                        title: "Investigate OOM on integration suite",
                        hostId: "worker-01",
                        hostName: "worker-01",
                        agentName: "Claude Opus",
                        provider: .claude,
                        repo: "core-api",
                        branch: "fix/oom-worker",
                        state: .blocked,
                        prNumber: 912,
                        prCheckState: .failing,
                        updatedAt: now.addingTimeInterval(-420),
                        t3ThreadId: "thr_d1_oom"
                    ),
                    AgentLane(
                        id: "lane-d2",
                        title: "Verify offline host reconnect UX",
                        hostId: "macbook-primary",
                        hostName: "macbook-m4",
                        agentName: "Gemini 2.5 Pro",
                        provider: .gemini,
                        repo: "fleethud",
                        branch: "feat/offline-banner",
                        state: .running,
                        prNumber: 151,
                        prCheckState: .passing,
                        updatedAt: now.addingTimeInterval(-30),
                        t3ThreadId: "thr_d2_offline"
                    ),
                ]
            )
        }
    }
}
