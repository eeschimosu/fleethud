import Foundation
import Observation

public enum FleetTab: String, CaseIterable, Identifiable, Sendable {
    case fleet = "Fleet"
    case quotas = "Quotas"
    case lanes = "Lanes"
    case settings = "Source"

    public var id: String { rawValue }

    public var systemImage: String {
        switch self {
        case .fleet: "server.rack"
        case .quotas: "gauge.with.needle"
        case .lanes: "arrow.triangle.branch"
        case .settings: "slider.horizontal.3"
        }
    }
}

private enum PersistedSourceKind: String, Codable {
    case demo
    case liveLocalMac
    case remoteCollector
}

private struct PersistedSource: Codable {
    let kind: PersistedSourceKind
    let scenario: String?
    let url: String?
}

@MainActor
@Observable
public final class FleetStore {
    public static let defaultCollectorURL = "https://fleethud.iglustar.io/api/fleet/snapshot"
    private static let sourceDefaultsKey = "fleethud.source.v1"
    private static let collectorURLDefaultsKey = "fleethud.collectorURL.v1"
    private static let alertRulesDefaultsKey = "fleethud.alertRules.v1"

    public var snapshot: FleetSnapshot
    public var sourceMode: TelemetrySourceMode {
        didSet { persistSourceMode() }
    }
    public var alertRules: AlertRuleSet {
        didSet { persistAlertRules() }
    }
    public var selectedTab: FleetTab = .fleet
    public var selectedHostId: String?
    public var collectorURLText: String {
        didSet {
            defaults?.set(collectorURLText, forKey: Self.collectorURLDefaultsKey)
            hasStoredToken = currentBearerToken() != nil
        }
    }
    public var hasStoredToken: Bool = false
    public var rulesSyncedFromCloud: Bool = false
    public var isRefreshing: Bool = false
    public var lastErrorMessage: String?
    public var lastSuccessfulRefreshAt: Date?
    public var toastMessage: String?
    public var refreshIntervalSeconds: Int = 15

    private let localProvider = LocalMacTelemetryProvider()
    private let tokenStore: any TokenStore
    private let defaults: UserDefaults?
    private var pollingTask: Task<Void, Never>?
    private var refreshTask: Task<Void, Never>?

    public init(
        initialSource: TelemetrySourceMode? = nil,
        alertRules: AlertRuleSet? = nil,
        tokenStore: any TokenStore = KeychainTokenStore(),
        defaults: UserDefaults? = .standard
    ) {
        self.tokenStore = tokenStore
        self.defaults = defaults

        let savedURL = defaults?.string(forKey: Self.collectorURLDefaultsKey) ?? Self.defaultCollectorURL
        self.collectorURLText = savedURL

        let resolvedSource = initialSource ?? Self.loadPersistedSource(from: defaults) ?? .demo(.healthy)
        let resolvedRules = alertRules ?? Self.loadPersistedRules(from: defaults) ?? .default

        self.sourceMode = resolvedSource
        self.alertRules = resolvedRules
        self.hasStoredToken = tokenStore.loadToken(account: Self.tokenAccount(for: savedURL)) != nil

        switch resolvedSource {
        case .demo(let scenario):
            self.snapshot = MockFleetProvider.snapshot(for: scenario)
        case .liveLocalMac:
            self.snapshot = Self.connectingSnapshot(sourceName: "Local Mac")
        case .remoteCollector(let url):
            self.collectorURLText = url.absoluteString
            self.hasStoredToken = tokenStore.loadToken(account: Self.tokenAccount(for: url.absoluteString)) != nil
            self.snapshot = Self.connectingSnapshot(sourceName: "Collector (\(url.host() ?? url.absoluteString))")
        }
    }

    /// Scopes Keychain tokens by URL origin (`scheme://host[:port]`) so changing endpoints never leaks credentials.
    public static func tokenAccount(for urlString: String) -> String {
        let trimmed = urlString.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              let host = url.host()?.lowercased(),
              !host.isEmpty
        else {
            return "fleethud.collector.bearer.default"
        }
        if let port = url.port {
            return "fleethud.collector.bearer.\(scheme)://\(host):\(port)"
        }
        return "fleethud.collector.bearer.\(scheme)://\(host)"
    }

    public var isDemoMode: Bool {
        if case .demo = sourceMode { return true }
        return false
    }

    public var selectedHost: HostTelemetry? {
        guard let selectedHostId else { return nil }
        return snapshot.hosts.first(where: { $0.id == selectedHostId })
    }

    public var activeAlerts: [FleetAlert] {
        snapshot.alerts(rules: alertRules)
    }

    public var overallSeverity: FleetHealthSeverity {
        if lastErrorMessage != nil { return .critical }
        return snapshot.overallSeverity(rules: alertRules)
    }

    public func saveBearerToken(_ token: String) {
        let account = Self.tokenAccount(for: collectorURLText)
        do {
            try tokenStore.saveToken(token, account: account)
            hasStoredToken = tokenStore.loadToken(account: account) != nil
            showToast(hasStoredToken ? "Token saved to Keychain" : "Token cleared from Keychain")
        } catch {
            lastErrorMessage = error.localizedDescription
        }
    }

    public func clearBearerToken() {
        let account = Self.tokenAccount(for: collectorURLText)
        do {
            try tokenStore.deleteToken(account: account)
            hasStoredToken = false
            showToast("Token removed from Keychain")
        } catch {
            lastErrorMessage = error.localizedDescription
        }
    }

    public func currentBearerToken(for urlString: String? = nil) -> String? {
        let account = Self.tokenAccount(for: urlString ?? collectorURLText)
        return tokenStore.loadToken(account: account)
    }

    public func startPolling(force: Bool = false) {
        if !force, pollingTask != nil { return }
        pollingTask?.cancel()
        pollingTask = Task { [weak self] in
            while !Task.isCancelled {
                guard let self else { return }
                if !self.isDemoMode {
                    await self.refresh()
                }
                try? await Task.sleep(for: .seconds(max(5, self.refreshIntervalSeconds)))
            }
        }
    }

    public func stopPolling() {
        pollingTask?.cancel()
        pollingTask = nil
        refreshTask?.cancel()
        refreshTask = nil
    }

    public func selectScenario(_ scenario: FleetScenario) {
        refreshTask?.cancel()
        sourceMode = .demo(scenario)
        rulesSyncedFromCloud = false
        lastErrorMessage = nil
        snapshot = MockFleetProvider.snapshot(for: scenario)
    }

    public func useLiveLocalMac() {
        refreshTask?.cancel()
        sourceMode = .liveLocalMac
        rulesSyncedFromCloud = false
        lastErrorMessage = nil
        snapshot = Self.connectingSnapshot(sourceName: "Local Mac")
        refreshTask = Task { await refresh() }
    }

    public func connectCollector(urlString: String) {
        let trimmed = urlString.trimmingCharacters(in: .whitespacesAndNewlines)
        collectorURLText = trimmed
        guard let url = URL(string: trimmed) else {
            lastErrorMessage = "Enter a valid https:// collector endpoint."
            return
        }
        let tokenForOrigin = currentBearerToken(for: trimmed)
        do {
            try HTTPJSONTelemetryProvider.validateTransport(url: url, hasBearerToken: tokenForOrigin != nil)
        } catch {
            lastErrorMessage = error.localizedDescription
            return
        }
        refreshTask?.cancel()
        sourceMode = .remoteCollector(url)
        rulesSyncedFromCloud = false
        lastErrorMessage = nil
        snapshot = Self.connectingSnapshot(sourceName: "Collector (\(url.host() ?? trimmed))")
        refreshTask = Task { await refresh() }
    }

    public func refresh() async {
        isRefreshing = true
        let modeAtStart = sourceMode
        defer { isRefreshing = false }

        do {
            let next: FleetSnapshot
            switch modeAtStart {
            case .demo(let scenario):
                next = try await MockFleetProvider(scenario: scenario).fetchSnapshot()
            case .liveLocalMac:
                next = try await localProvider.fetchSnapshot()
            case .remoteCollector(let url):
                let token = currentBearerToken(for: url.absoluteString)
                next = try await HTTPJSONTelemetryProvider(endpoint: url, bearerToken: token).fetchSnapshot()
            }
            guard !Task.isCancelled, sourceMode == modeAtStart else { return }
            snapshot = next
            if let cloudRules = next.alertRules, !cloudRules.isEmpty {
                alertRules = alertRules.applying(cloudRules: cloudRules)
                rulesSyncedFromCloud = true
            }
            lastErrorMessage = nil
            lastSuccessfulRefreshAt = Date()
        } catch {
            guard !Task.isCancelled, sourceMode == modeAtStart else { return }
            lastErrorMessage = error.localizedDescription
        }
    }

    public func showToast(_ message: String) {
        toastMessage = message
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(2.4))
            if self?.toastMessage == message {
                self?.toastMessage = nil
            }
        }
    }

    private static func connectingSnapshot(sourceName: String) -> FleetSnapshot {
        FleetSnapshot(
            schemaVersion: 1,
            generatedAt: .now,
            sourceName: sourceName,
            hosts: [],
            quotas: [],
            lanes: []
        )
    }

    private func persistSourceMode() {
        guard let defaults else { return }
        let payload: PersistedSource
        switch sourceMode {
        case .demo(let scenario):
            payload = PersistedSource(kind: .demo, scenario: scenario.rawValue, url: nil)
        case .liveLocalMac:
            payload = PersistedSource(kind: .liveLocalMac, scenario: nil, url: nil)
        case .remoteCollector(let url):
            payload = PersistedSource(kind: .remoteCollector, scenario: nil, url: url.absoluteString)
        }
        if let data = try? JSONEncoder().encode(payload) {
            defaults.set(data, forKey: Self.sourceDefaultsKey)
        }
    }

    private func persistAlertRules() {
        guard let defaults, let data = try? JSONEncoder().encode(alertRules) else { return }
        defaults.set(data, forKey: Self.alertRulesDefaultsKey)
    }

    private static func loadPersistedSource(from defaults: UserDefaults?) -> TelemetrySourceMode? {
        guard let data = defaults?.data(forKey: Self.sourceDefaultsKey),
              let saved = try? JSONDecoder().decode(PersistedSource.self, from: data)
        else { return nil }
        switch saved.kind {
        case .demo:
            let scenario = saved.scenario.flatMap(FleetScenario.init(rawValue:)) ?? .healthy
            return .demo(scenario)
        case .liveLocalMac:
            return .liveLocalMac
        case .remoteCollector:
            if let raw = saved.url, let url = URL(string: raw) {
                return .remoteCollector(url)
            }
            return nil
        }
    }

    private static func loadPersistedRules(from defaults: UserDefaults?) -> AlertRuleSet? {
        guard let data = defaults?.data(forKey: Self.alertRulesDefaultsKey) else { return nil }
        return try? JSONDecoder().decode(AlertRuleSet.self, from: data)
    }
}
