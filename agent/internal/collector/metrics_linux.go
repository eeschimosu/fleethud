//go:build linux

package collector

import (
	"context"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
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
	FailedUnits   []SystemUnitStatus
}

func collectPlatformMetrics() platformMetrics {
	m := platformMetrics{
		OSLabel:     readLinuxPrettyName(),
		FailedUnits: readFailedSystemdUnits(),
	}

	var fs syscall.Statfs_t
	if err := syscall.Statfs("/", &fs); err == nil && fs.Blocks > 0 {
		total := float64(fs.Blocks) * float64(fs.Bsize)
		avail := float64(fs.Bavail) * float64(fs.Bsize)
		used := total - avail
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
				cpus := float64(max(1, runtime.NumCPU()))
				pct := (load1 / cpus) * 100
				if pct > 100 {
					pct = 100
				}
				m.CPUPercent = pct
			}
		}
	}

	if raw, err := os.ReadFile("/proc/meminfo"); err == nil {
		var memTotalKB, memAvailKB, swapTotalKB, swapFreeKB float64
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
			case "SwapTotal:":
				swapTotalKB = val
			case "SwapFree:":
				swapFreeKB = val
			}
		}
		m.MemoryTotalGB = memTotalKB / 1_048_576
		m.MemoryUsedGB = max(0, memTotalKB-memAvailKB) / 1_048_576
		m.SwapTotalGB = swapTotalKB / 1_048_576
		m.SwapUsedGB = max(0, swapTotalKB-swapFreeKB) / 1_048_576
	}

	return m
}

func readLinuxPrettyName() string {
	raw, err := os.ReadFile("/etc/os-release")
	if err != nil {
		return "Linux"
	}
	for _, line := range strings.Split(string(raw), "\n") {
		if strings.HasPrefix(line, "PRETTY_NAME=") {
			return strings.Trim(strings.TrimPrefix(line, "PRETTY_NAME="), `"`)
		}
	}
	return "Linux"
}

func readFailedSystemdUnits() []SystemUnitStatus {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "systemctl", "--failed", "--no-legend", "--plain").Output()
	if err != nil {
		return []SystemUnitStatus{}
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
	return units
}
