import Darwin
import Foundation

/// Safe, read-only local host telemetry collector using Darwin APIs (`sysctl`, `host_statistics64`, `FileManager`).
/// Zero shell invocations, zero privileges, zero credentials.
public actor LocalMacTelemetryProvider: TelemetryProvider {
    private var previousCPUTicks: (user: UInt64, system: UInt64, idle: UInt64, nice: UInt64)?
    private var cpuHistory: [Double] = []

    public init() {}

    public func fetchSnapshot() async throws -> FleetSnapshot {
        let now = Date()
        let hostName = ProcessInfo.processInfo.hostName
            .replacingOccurrences(of: ".local", with: "")
        let cpuPct = sampleCPUPercent()
        cpuHistory.append(cpuPct)
        if cpuHistory.count > 12 {
            cpuHistory.removeFirst(cpuHistory.count - 12)
        }

        let (memUsedGB, memTotalGB) = sampleMemoryGB()
        let (swapUsedGB, swapTotalGB) = sampleSwapGB()
        let (diskUsedGB, diskTotalGB) = sampleDiskGB()
        let load1m = sampleLoadAverage1m()
        let uptime = Int(ProcessInfo.processInfo.systemUptime)

        #if os(macOS)
        let osLabel = "macOS \(ProcessInfo.processInfo.operatingSystemVersionString)"
        let role = "Local Mac"
        #else
        let osLabel = "iOS \(ProcessInfo.processInfo.operatingSystemVersionString)"
        let role = "Local Device"
        #endif

        #if arch(arm64)
        let arch = "arm64"
        #else
        let arch = "x86_64"
        #endif

        let host = HostTelemetry(
            id: "local-host",
            name: hostName.isEmpty ? "local-machine" : hostName,
            role: role,
            os: osLabel,
            arch: arch,
            reachability: .online,
            lastSeenAt: now,
            uptimeSeconds: uptime,
            cpuPercent: cpuPct,
            loadAverage1m: load1m,
            memoryUsedGB: memUsedGB,
            memoryTotalGB: memTotalGB,
            swapUsedGB: swapUsedGB,
            swapTotalGB: swapTotalGB,
            diskUsedGB: diskUsedGB,
            diskTotalGB: diskTotalGB,
            failedUnits: [],
            backup: BackupTelemetry(state: .unknown, lastSuccessAt: nil, target: "Local telemetry"),
            activeLaneCount: 0,
            cpuHistory: cpuHistory.count >= 2 ? cpuHistory : [cpuPct, cpuPct]
        )

        return FleetSnapshot(
            schemaVersion: 1,
            generatedAt: now,
            sourceName: "Live Local Telemetry",
            hosts: [host],
            quotas: [],
            lanes: []
        )
    }

    private func sampleCPUPercent() -> Double {
        var info = host_cpu_load_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<host_cpu_load_info_data_t>.stride / MemoryLayout<integer_t>.stride)
        let kr = withUnsafeMutablePointer(to: &info) { ptr in
            ptr.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { intPtr in
                host_statistics(mach_host_self(), HOST_CPU_LOAD_INFO, intPtr, &count)
            }
        }
        guard kr == KERN_SUCCESS else {
            return min(100, sampleLoadAverage1m() * 12.0)
        }

        let user = UInt64(info.cpu_ticks.0)
        let system = UInt64(info.cpu_ticks.1)
        let idle = UInt64(info.cpu_ticks.2)
        let nice = UInt64(info.cpu_ticks.3)

        defer {
            previousCPUTicks = (user, system, idle, nice)
        }

        if let prev = previousCPUTicks {
            let dUser = user &- prev.user
            let dSys = system &- prev.system
            let dIdle = idle &- prev.idle
            let dNice = nice &- prev.nice
            let total = dUser + dSys + dIdle + dNice
            if total > 0 {
                let busy = Double(dUser + dSys + dNice)
                return min(100, max(0, (busy / Double(total)) * 100))
            }
        }

        // On first sample before a tick delta exists, derive instantaneous utilization from 1m load / logical CPUs
        let cpus = Double(max(1, ProcessInfo.processInfo.activeProcessorCount))
        let loadDerived = (sampleLoadAverage1m() / cpus) * 100.0
        if loadDerived > 0 {
            return min(100, max(0, loadDerived))
        }
        let total = user + system + idle + nice
        guard total > 0 else { return 0 }
        return min(100, max(0, (Double(user + system + nice) / Double(total)) * 100))
    }

    private func sampleMemoryGB() -> (used: Double, total: Double) {
        let totalBytes = Double(ProcessInfo.processInfo.physicalMemory)
        let totalGB = totalBytes / 1_073_741_824.0

        var vmStats = vm_statistics64_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<vm_statistics64_data_t>.stride / MemoryLayout<integer_t>.stride)
        let kr = withUnsafeMutablePointer(to: &vmStats) { ptr in
            ptr.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { intPtr in
                host_statistics64(mach_host_self(), HOST_VM_INFO64, intPtr, &count)
            }
        }
        guard kr == KERN_SUCCESS else {
            return (0, totalGB)
        }

        let rawPageSize = sysconf(_SC_PAGESIZE)
        let pageSize = Double(rawPageSize > 0 ? rawPageSize : 16_384)
        let active = Double(vmStats.active_count) * pageSize
        let wired = Double(vmStats.wire_count) * pageSize
        let compressed = Double(vmStats.compressor_page_count) * pageSize
        let usedGB = min(totalGB, (active + wired + compressed) / 1_073_741_824.0)
        return (usedGB, totalGB)
    }

    private func sampleSwapGB() -> (used: Double, total: Double) {
        var swap = xsw_usage()
        var size = MemoryLayout<xsw_usage>.stride
        let rc = sysctlbyname("vm.swapusage", &swap, &size, nil, 0)
        guard rc == 0 else { return (0, 0) }
        return (
            Double(swap.xsu_used) / 1_073_741_824.0,
            Double(swap.xsu_total) / 1_073_741_824.0
        )
    }

    private func sampleDiskGB() -> (used: Double, total: Double) {
        let rootURL = URL(fileURLWithPath: "/")
        guard let values = try? rootURL.resourceValues(forKeys: [.volumeTotalCapacityKey, .volumeAvailableCapacityForImportantUsageKey, .volumeAvailableCapacityKey]),
              let total = values.volumeTotalCapacity,
              total > 0
        else {
            return (0, 0)
        }

        let avail = values.volumeAvailableCapacityForImportantUsage ?? Int64(values.volumeAvailableCapacity ?? 0)
        let used = max(0, Int64(total) - avail)
        return (Double(used) / 1_000_000_000.0, Double(total) / 1_000_000_000.0)
    }

    private func sampleLoadAverage1m() -> Double {
        var averages = [Double](repeating: 0, count: 3)
        let count = getloadavg(&averages, 3)
        return count >= 1 ? averages[0] : 0
    }
}
