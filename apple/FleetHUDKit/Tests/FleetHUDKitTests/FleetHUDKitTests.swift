import Foundation
import Testing
@testable import FleetHUDKit

@Suite("FleetHUDKit Core Telemetry")
struct FleetHUDKitTests {
    @Test("Healthy demo scenario reports 4 online hosts and zero critical alerts")
    func healthyScenarioMetrics() {
        let now = Date(timeIntervalSince1970: 1_766_300_000)
        let snapshot = MockFleetProvider.snapshot(for: .healthy, now: now)

        #expect(snapshot.hosts.count == 4)
        #expect(snapshot.onlineHostCount == 4)
        #expect(snapshot.failedUnitCount == 0)
        #expect(snapshot.lanes.count == 6)
        #expect(snapshot.alerts(referenceDate: now).isEmpty)
        #expect(snapshot.overallSeverity(referenceDate: now) == .healthy)
    }

    @Test("Quota pressure scenario flags critical quota burn above 90 percent")
    func quotaPressureAlerts() {
        let now = Date(timeIntervalSince1970: 1_766_300_000)
        let snapshot = MockFleetProvider.snapshot(for: .quotaPressure, now: now)

        #expect(snapshot.overallSeverity(referenceDate: now) == .critical)
        let alerts = snapshot.alerts(referenceDate: now)
        #expect(alerts.contains { $0.id == "quota-claude-a" && $0.severity == .critical })
        #expect(alerts.contains { $0.id == "lane-lane-q3" && $0.severity == .critical })
    }

    @Test("Degraded offline scenario captures offline host, failed units, and stale backups")
    func degradedOfflineAlerts() {
        let now = Date(timeIntervalSince1970: 1_766_300_000)
        let snapshot = MockFleetProvider.snapshot(for: .degradedOffline, now: now)

        #expect(snapshot.onlineHostCount == 2)
        #expect(snapshot.failedUnitCount == 2)
        let alerts = snapshot.alerts(referenceDate: now)
        #expect(alerts.contains { $0.id == "host-offline-ci-node" && $0.severity == .critical })
        #expect(alerts.contains { $0.id == "unit-worker-01-restic-backup.service" && $0.severity == .critical })
        #expect(alerts.contains { $0.id == "backup-worker-01" && $0.severity == .warning })
    }

    @Test("DeepLinkBuilder builds valid t3code links and rejects unsafe schemes or characters")
    func deepLinkValidation() {
        let valid = DeepLinkBuilder.t3ThreadURL(threadId: "thr_01fh_widget", hostId: "macbook-primary")
        #expect(valid?.absoluteString == "t3code://thread/thr_01fh_widget?host=macbook-primary")
        if let valid {
            #expect(DeepLinkBuilder.isAllowedScheme(valid))
        }

        let invalidChars = DeepLinkBuilder.t3ThreadURL(threadId: "thr/../../evil")
        #expect(invalidChars == nil)

        let unsafeURL = URL(string: "javascript:alert(1)")!
        #expect(!DeepLinkBuilder.isAllowedScheme(unsafeURL))
    }

    @Test("Quota reset countdown formats hours, minutes, and expired windows cleanly")
    func quotaCountdownFormatting() {
        let now = Date(timeIntervalSince1970: 1_766_300_000)
        let q1 = QuotaAccount(
            id: "q1",
            provider: .claude,
            accountLabel: "Claude Max A",
            planName: "5h window",
            windowLabel: "5h",
            usedPercent: 72,
            resetsAt: now.addingTimeInterval(5_400),
            burnRatePerHour: 14,
            activeLanes: 2
        )
        #expect(q1.resetCountdown(from: now) == "1h 30m")
        #expect(q1.severity == .healthy)

        let expired = QuotaAccount(
            id: "q2",
            provider: .codex,
            accountLabel: "Codex",
            planName: "24h",
            windowLabel: "24h",
            usedPercent: 95,
            resetsAt: now.addingTimeInterval(-10),
            burnRatePerHour: 10,
            activeLanes: 1
        )
        #expect(expired.resetCountdown(from: now) == "Resetting now")
        #expect(expired.severity == .critical)
    }

    @Test("Single-host JSON payload from fleethud-agent decodes cleanly")
    func decodeAgentHostPayload() throws {
        let json = """
        {
          "id": "worker-01",
          "name": "worker-01",
          "role": "Agent Runner",
          "os": "Ubuntu 24.04",
          "arch": "x86_64",
          "reachability": "online",
          "lastSeenAt": "2026-12-21T13:30:00Z",
          "uptimeSeconds": 86400,
          "cpuPercent": 42.5,
          "loadAverage1m": 1.75,
          "memoryUsedGB": 24.0,
          "memoryTotalGB": 64.0,
          "swapUsedGB": 0.5,
          "swapTotalGB": 16.0,
          "diskUsedGB": 250.0,
          "diskTotalGB": 1000.0,
          "failedUnits": [],
          "backup": {
            "state": "fresh",
            "lastSuccessAt": "2026-12-21T12:00:00Z",
            "target": "restic-s3"
          },
          "activeLaneCount": 3,
          "cpuHistory": [30, 35, 42.5]
        }
        """
        let host = try HTTPJSONTelemetryProvider.makeDecoder().decode(HostTelemetry.self, from: Data(json.utf8))
        #expect(host.id == "worker-01")
        #expect(Int(host.memoryPercent.rounded()) == 38)
        #expect(host.formattedUptime == "1d 0h")

        // Also decode fractional-second ISO-8601 timestamps cleanly on iOS 18+ / macOS 15+
        let fractionalJSON = json.replacingOccurrences(of: "2026-12-21T13:30:00Z", with: "2026-12-21T13:30:00.456Z")
        let fractionalHost = try HTTPJSONTelemetryProvider.makeDecoder().decode(HostTelemetry.self, from: Data(fractionalJSON.utf8))
        #expect(fractionalHost.id == "worker-01")
    }

    @Test("LocalMacTelemetryProvider reads real local host telemetry without throwing")
    func localMacTelemetrySanity() async throws {
        let provider = LocalMacTelemetryProvider()
        let snapshot = try await provider.fetchSnapshot()

        #expect(snapshot.hosts.count == 1)
        let host = try #require(snapshot.hosts.first)
        #expect(!host.name.isEmpty)
        #expect(host.memoryTotalGB > 0)
        #expect(host.diskTotalGB > 0)
        #expect(host.cpuPercent >= 0 && host.cpuPercent <= 100)
        #expect(host.unitsState == .unsupported)
    }

    @Test("FleetStore rejects invalid collector URLs without crashing")
    @MainActor
    func fleetStoreInvalidCollector() {
        let store = FleetStore(initialSource: .demo(.healthy), tokenStore: InMemoryTokenStore(), defaults: nil)
        store.connectCollector(urlString: "ftp://not-allowed.local")
        #expect(store.lastErrorMessage != nil)
        #expect(store.sourceMode == .demo(.healthy))

        store.connectCollector(urlString: "https://")
        #expect(store.lastErrorMessage != nil)

        // Plain HTTP to non-loopback remote hosts must be rejected to protect Bearer tokens
        store.connectCollector(urlString: "http://remote-host.example/v1/host")
        #expect(store.lastErrorMessage != nil)
        #expect(store.sourceMode == .demo(.healthy))
    }

    @Test("FleetStore persists and scopes bearer tokens per collector origin")
    @MainActor
    func fleetStoreTokenLifecycle() {
        let memStore = InMemoryTokenStore()
        let store = FleetStore(initialSource: .demo(.healthy), tokenStore: memStore, defaults: nil)
        store.collectorURLText = "https://fleethud.iglustar.io/api/fleet/snapshot"
        #expect(!store.hasStoredToken)
        #expect(store.currentBearerToken() == nil)

        store.saveBearerToken("fh_live_test_token_123")
        #expect(store.hasStoredToken)
        #expect(store.currentBearerToken() == "fh_live_test_token_123")

        // Switching to a different origin must NOT expose the previous host's token
        store.collectorURLText = "https://other-host.example/v1/host"
        #expect(!store.hasStoredToken)
        #expect(store.currentBearerToken() == nil)

        store.collectorURLText = "https://fleethud.iglustar.io/api/fleet/snapshot"
        #expect(store.hasStoredToken)
        store.clearBearerToken()
        #expect(!store.hasStoredToken)
        #expect(store.currentBearerToken() == nil)
    }

    @Test("FleetStore persists source mode, collector URL, and alert thresholds across relaunches")
    @MainActor
    func fleetStorePersistsSettingsAcrossRelaunch() throws {
        let suiteName = "com.fleethud.tests.\(UUID().uuidString)"
        let suite = try #require(UserDefaults(suiteName: suiteName))
        defer { suite.removePersistentDomain(forName: suiteName) }

        let first = FleetStore(tokenStore: InMemoryTokenStore(), defaults: suite)
        first.selectScenario(.quotaPressure)
        first.collectorURLText = "https://collector.example.com/v1/host"
        first.alertRules.ramCriticalPercent = 88
        first.alertRules.cpuWarningPercent = 72

        let relaunched = FleetStore(tokenStore: InMemoryTokenStore(), defaults: suite)
        #expect(relaunched.sourceMode == .demo(.quotaPressure))
        #expect(relaunched.collectorURLText == "https://collector.example.com/v1/host")
        #expect(relaunched.alertRules.ramCriticalPercent == 88)
        #expect(relaunched.alertRules.cpuWarningPercent == 72)
    }

    @Test("AlertRuleSet applies synced cloud rules cleanly")
    func cloudAlertRuleSync() {
        let rules = AlertRuleSet.default.applying(cloudRules: [
            CloudAlertRule(id: "r1", name: "Tight RAM", metric: "ram", thresholdPercent: 86, severity: "critical"),
            CloudAlertRule(id: "r2", name: "Tight CPU", metric: "cpu", thresholdPercent: 75, severity: "warning"),
        ])
        #expect(rules.ramCriticalPercent == 86)
        #expect(rules.cpuWarningPercent == 75)
    }

    @Test("Custom AlertRuleSet emits RAM, disk, and CPU alerts when thresholds are exceeded")
    func customAlertRulesEvaluation() {
        let now = Date(timeIntervalSince1970: 1_766_300_000)
        let snapshot = MockFleetProvider.snapshot(for: .degradedOffline, now: now)
        let alerts = snapshot.alerts(referenceDate: now, rules: .default)

        #expect(alerts.contains { $0.id == "ram-crit-worker-01" && $0.severity == .critical })
        #expect(alerts.contains { $0.id == "disk-crit-worker-01" && $0.severity == .critical })

        // Lower CPU threshold triggers warning on worker-01 (74%)
        var strictRules = AlertRuleSet.default
        strictRules.cpuWarningPercent = 70
        let strictAlerts = snapshot.alerts(referenceDate: now, rules: strictRules)
        #expect(strictAlerts.contains { $0.id == "cpu-warn-worker-01" && $0.severity == .warning })
    }

    @Test("Decodes the /v1/fleet payload a fleethud-agent hub really sends")
    func decodesHubSnapshot() throws {
        let json = """
        {"schemaVersion":1,"generatedAt":"2026-12-24T06:53:47Z","sourceName":"Home","hosts":[
          {"id":"gpu-01","name":"gpu-01","role":"GPU","os":"Ubuntu 24.04","arch":"amd64","reachability":"online",
           "lastSeenAt":"2026-12-24T06:53:47Z","uptimeSeconds":612152,"cpuPercent":31.5,"loadAverage1m":2.1,
           "memoryUsedGB":29.18,"memoryTotalGB":64,"swapUsedGB":0,"swapTotalGB":0,"diskUsedGB":929.9,"diskTotalGB":1920,
           "unitsState":"verified","failedUnits":[],"backup":{"state":"unknown","target":"unconfigured"},
           "activeLaneCount":1,"cpuHistory":[30,31.5],
           "gpus":[{"name":"NVIDIA RTX 4000","utilPercent":71,"memoryUsedGB":10,"memoryTotalGB":20,"temperatureC":58}]},
          {"id":"gone","name":"gone","role":"Host","os":"Unknown OS","arch":"unknown","reachability":"offline",
           "lastSeenAt":"2026-12-24T06:50:00Z","uptimeSeconds":0,"cpuPercent":0,"loadAverage1m":0,"memoryUsedGB":0,
           "memoryTotalGB":0,"swapUsedGB":0,"swapTotalGB":0,"diskUsedGB":0,"diskTotalGB":0,"unitsState":"unavailable",
           "failedUnits":[],"backup":{"state":"unknown","target":"unverified"},"activeLaneCount":0,"cpuHistory":[],
           "errorMessage":"Collector timed out (no answer since this hub started)"}],
         "quotas":[{"id":"claude-5h","provider":"claude","accountLabel":"Claude 5h","planName":"5h rolling window",
           "windowLabel":"5h","usedPercent":63.5,"resetsAt":"2026-12-24T08:53:47Z","burnRatePerHour":21.2,
           "activeLanes":1,"observedAt":"2026-12-24T06:53:40Z"}],
         "lanes":[{"id":"claude-1a2b","title":"Fix the webhook","hostId":"gpu-01","hostName":"gpu-01","agentName":"Opus",
           "provider":"claude","repo":"core-api","branch":"","state":"running","prNumber":42,"prCheckState":"none",
           "updatedAt":"2026-12-24T06:53:40Z","t3ThreadId":""}]}
        """
        let snapshot = try HTTPJSONTelemetryProvider.makeDecoder().decode(FleetSnapshot.self, from: Data(json.utf8))
        #expect(snapshot.hosts[0].gpus.first?.utilPercent == 71)
        #expect(snapshot.hosts[1].gpus.isEmpty)
        #expect(snapshot.hosts[1].unitsState == .unavailable)
        #expect(snapshot.quotas[0].severity == .healthy)
        #expect(snapshot.lanes[0].t3DeepLink == nil)
        #expect(snapshot.lanes[0].contextLine == "gpu-01 · Opus · core-api")

        // Int(_:) traps on a huge Double, so a broken collector must not be able to send one through
        let absurd = json
            .replacingOccurrences(of: "\"cpuPercent\":31.5", with: "\"cpuPercent\":1e300")
            .replacingOccurrences(of: "\"utilPercent\":71", with: "\"utilPercent\":1e300")
            .replacingOccurrences(of: "\"usedPercent\":63.5", with: "\"usedPercent\":-1e300")
        let clamped = try HTTPJSONTelemetryProvider.makeDecoder().decode(FleetSnapshot.self, from: Data(absurd.utf8))
        #expect(clamped.hosts[0].cpuPercent == 100)
        #expect(clamped.hosts[0].gpus.first?.utilPercent == 100)
        #expect(clamped.quotas[0].usedPercent == 0)
    }
}
