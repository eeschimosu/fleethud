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

@MainActor
@Observable
public final class FleetStore {
    public static let collectorTokenAccount = "fleethud.collector.bearer"

    public var snapshot: FleetSnapshot
    public var sourceMode: TelemetrySourceMode
    public var alertRules: AlertRuleSet
    public var selectedTab: FleetTab = .fleet
    public var selectedHostId: String?
    public var collectorURLText: String = "https://fleethud.iglustar.io/api/fleet/snapshot"
    public var hasStoredToken: Bool = false
    public var isRefreshing: Bool = false
    public var lastErrorMessage: String?
    public var toastMessage: String?
    public var refreshIntervalSeconds: Int = 15

    private let localProvider = LocalMacTelemetryProvider()
    private let tokenStore: any TokenStore
    private var pollingTask: Task<Void, Never>?
    private var refreshTask: Task<Void, Never>?

    public init(
        initialSource: TelemetrySourceMode = .demo(.healthy),
        alertRules: AlertRuleSet = .default,
        tokenStore: any TokenStore = KeychainTokenStore()
    ) {
        self.sourceMode = initialSource
        self.alertRules = alertRules
        self.tokenStore = tokenStore
        self.hasStoredToken = tokenStore.loadToken(account: Self.collectorTokenAccount) != nil
        switch initialSource {
        case .demo(let scenario):
            self.snapshot = MockFleetProvider.snapshot(for: scenario)
        case .liveLocalMac, .remoteCollector:
            self.snapshot = MockFleetProvider.snapshot(for: .healthy)
        }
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
        do {
            try tokenStore.saveToken(token, account: Self.collectorTokenAccount)
            hasStoredToken = tokenStore.loadToken(account: Self.collectorTokenAccount) != nil
            showToast(hasStoredToken ? "Token saved to Keychain" : "Token cleared from Keychain")
        } catch {
            lastErrorMessage = error.localizedDescription
        }
    }

    public func clearBearerToken() {
        do {
            try tokenStore.deleteToken(account: Self.collectorTokenAccount)
            hasStoredToken = false
            showToast("Token removed from Keychain")
        } catch {
            lastErrorMessage = error.localizedDescription
        }
    }

    public func currentBearerToken() -> String? {
        tokenStore.loadToken(account: Self.collectorTokenAccount)
    }

    public func startPolling() {
        pollingTask?.cancel()
        pollingTask = Task { [weak self] in
            while !Task.isCancelled {
                guard let self else { return }
                if case .demo = self.sourceMode {
                    // Demo scenarios are deterministic; avoid clobbering relative timestamps every poll tick
                } else {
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
        lastErrorMessage = nil
        snapshot = MockFleetProvider.snapshot(for: scenario)
    }

    public func useLiveLocalMac() {
        refreshTask?.cancel()
        sourceMode = .liveLocalMac
        lastErrorMessage = nil
        refreshTask = Task { await refresh() }
    }

    public func connectCollector(urlString: String) {
        let trimmed = urlString.trimmingCharacters(in: .whitespacesAndNewlines)
        collectorURLText = trimmed
        guard let url = URL(string: trimmed) else {
            lastErrorMessage = "Enter a valid https:// collector endpoint."
            return
        }
        do {
            try HTTPJSONTelemetryProvider.validateTransport(url: url, hasBearerToken: hasStoredToken)
        } catch {
            lastErrorMessage = error.localizedDescription
            return
        }
        refreshTask?.cancel()
        sourceMode = .remoteCollector(url)
        lastErrorMessage = nil
        refreshTask = Task { await refresh() }
    }

    public func refresh() async {
        isRefreshing = true
        let modeAtStart = sourceMode
        let token = tokenStore.loadToken(account: Self.collectorTokenAccount)
        defer { isRefreshing = false }

        do {
            let next: FleetSnapshot
            switch modeAtStart {
            case .demo(let scenario):
                next = try await MockFleetProvider(scenario: scenario).fetchSnapshot()
            case .liveLocalMac:
                next = try await localProvider.fetchSnapshot()
            case .remoteCollector(let url):
                next = try await HTTPJSONTelemetryProvider(endpoint: url, bearerToken: token).fetchSnapshot()
            }
            guard !Task.isCancelled, sourceMode == modeAtStart else { return }
            snapshot = next
            lastErrorMessage = nil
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
}
