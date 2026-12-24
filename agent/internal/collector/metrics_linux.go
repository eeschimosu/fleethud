//go:build linux

package collector

import (
	"context"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

type platformMetrics struct {
	OSLabel       string
	UptimeSeconds int
	CPUPercent    float64
	LoadAverage1m float64
	MemoryUsedGB  float64
	MemoryTotalGB float64
	SwapUsedGB    float64
	SwapTotalGB   float64
	DiskUsedGB    float64
	DiskTotalGB   float64
	UnitsState    string
	FailedUnits   []SystemUnitStatus
}

var (
	linuxOSOnce  sync.Once
	linuxOSLabel = "Linux"

	linuxCPUMu   sync.Mutex
	prevCPUTotal uint64
	prevCPUIdle  uint64
	hasPrevCPU   bool
)

func collectPlatformMetrics() platformMetrics {
	failedUnits, unitsState := readFailedSystemdUnits()
	m := platformMetrics{
		OSLabel:     readLinuxPrettyName(),
		UnitsState:  unitsState,
		FailedUnits: failedUnits,
	}

	var fs syscall.Statfs_t
	if err := syscall.Statfs("/", &fs); err == nil && fs.Blocks > 0 {
		total := float64(fs.Blocks) * float64(fs.Bsize)
		free := float64(fs.Bfree) * float64(fs.Bsize)
		used := total - free
		if used < 0 {
			used = 0
		}
		m.DiskTotalGB = total / 1_000_000_000
		m.DiskUsedGB = used / 1_000_000_000
	}

	if raw, err := os.ReadFile("/proc/uptime"); err == nil {
		fields := strings.Fields(string(raw))
		if len(fields) > 0 {
			if sec, err := strconv.ParseFloat(fields[0], 64); err == nil {
				m.UptimeSeconds = int(sec)
			}
		}
	}

	if raw, err := os.ReadFile("/proc/loadavg"); err == nil {
		fields := strings.Fields(string(raw))
		if len(fields) > 0 {
			if load1, err := strconv.ParseFloat(fields[0], 64); err == nil {
				m.LoadAverage1m = load1
			}
		}
	}

	if pct, ok := sampleLinuxCPUPercent(); ok {
		m.CPUPercent = pct
	} else {
		cpus := float64(max(1, runtime.NumCPU()))
		pct := (m.LoadAverage1m / cpus) * 100
		if pct > 100 {
			pct = 100
		}
		m.CPUPercent = pct
	}

	if raw, err := os.ReadFile("/proc/meminfo"); err == nil {
		var memTotalKB, memAvailKB, memFreeKB, buffersKB, cachedKB, swapTotalKB, swapFreeKB float64
		var hasAvail bool
		for _, line := range strings.Split(string(raw), "\n") {
			fields := strings.Fields(line)
			if len(fields) < 2 {
				continue
			}
			val, err := strconv.ParseFloat(fields[1], 64)
			if err != nil {
				continue
			}
			switch fields[0] {
			case "MemTotal:":
				memTotalKB = val
			case "MemAvailable:":
				memAvailKB = val
				hasAvail = true
			case "MemFree:":
				memFreeKB = val
			case "Buffers:":
				buffersKB = val
			case "Cached:":
				cachedKB = val
			case "SwapTotal:":
				swapTotalKB = val
			case "SwapFree:":
				swapFreeKB = val
			}
		}
		if !hasAvail {
			memAvailKB = memFreeKB + buffersKB + cachedKB
		}
		m.MemoryTotalGB = memTotalKB / 1_048_576
		m.MemoryUsedGB = max(0, memTotalKB-memAvailKB) / 1_048_576
		m.SwapTotalGB = swapTotalKB / 1_048_576
		m.SwapUsedGB = max(0, swapTotalKB-swapFreeKB) / 1_048_576
	}

	return m
}

func sampleLinuxCPUPercent() (float64, bool) {
	raw, err := os.ReadFile("/proc/stat")
	if err != nil {
		return 0, false
	}
	firstLine, _, _ := strings.Cut(string(raw), "\n")
	fields := strings.Fields(firstLine)
	if len(fields) < 5 || fields[0] != "cpu" {
		return 0, false
	}
	var total, idle uint64
	for i := 1; i < len(fields); i++ {
		v, err := strconv.ParseUint(fields[i], 10, 64)
		if err != nil {
			continue
		}
		total += v
		if i == 4 || i == 5 { // idle + iowait
			idle += v
		}
	}

	linuxCPUMu.Lock()
	defer linuxCPUMu.Unlock()
	if !hasPrevCPU {
		prevCPUTotal = total
		prevCPUIdle = idle
		hasPrevCPU = true
		return 0, false
	}
	dTotal := total - prevCPUTotal
	dIdle := idle - prevCPUIdle
	prevCPUTotal = total
	prevCPUIdle = idle
	if dTotal == 0 {
		return 0, false
	}
	busy := float64(dTotal-dIdle) / float64(dTotal) * 100.0
	if busy < 0 {
		busy = 0
	}
	if busy > 100 {
		busy = 100
	}
	return busy, true
}

func readLinuxPrettyName() string {
	linuxOSOnce.Do(func() {
		raw, err := os.ReadFile("/etc/os-release")
		if err != nil {
			return
		}
		for _, line := range strings.Split(string(raw), "\n") {
			if strings.HasPrefix(line, "PRETTY_NAME=") {
				name := strings.Trim(strings.TrimPrefix(line, "PRETTY_NAME="), `"`)
				if name != "" {
					linuxOSLabel = name
				}
				return
			}
		}
	})
	return linuxOSLabel
}

func readFailedSystemdUnits() ([]SystemUnitStatus, string) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "systemctl", "--failed", "--no-legend", "--plain").Output()
	if err != nil {
		return []SystemUnitStatus{}, "unavailable"
	}
	units := []SystemUnitStatus{}
	for _, line := range strings.Split(strings.TrimSpace(string(out)), "\n") {
		fields := strings.Fields(line)
		if len(fields) < 4 {
			continue
		}
		name := fields[0]
		detail := strings.Join(fields[3:], " ")
		units = append(units, SystemUnitStatus{
			ID:      name,
			Name:    name,
			Manager: "systemd",
			State:   "failed",
			Detail:  detail,
		})
	}
	return units, "verified"
}
