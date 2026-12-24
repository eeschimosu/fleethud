//go:build darwin

package collector

import (
	"context"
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
	darwinStaticOnce   sync.Once
	darwinOSLabel      = "macOS"
	darwinMemTotalGB   float64
	darwinBootEpochSec int64
)

func initDarwinStatic() {
	darwinStaticOnce.Do(func() {
		if out, err := runProbe("sw_vers", "-productVersion"); err == nil {
			ver := strings.TrimSpace(string(out))
			if ver != "" {
				darwinOSLabel = "macOS " + ver
			}
		}
		if out, err := runProbe("sysctl", "-n", "hw.memsize"); err == nil {
			if totalBytes, err := strconv.ParseFloat(strings.TrimSpace(string(out)), 64); err == nil {
				darwinMemTotalGB = totalBytes / 1_073_741_824
			}
		}
		if out, err := runProbe("sysctl", "-n", "kern.boottime"); err == nil {
			s := string(out)
			if idx := strings.Index(s, "sec = "); idx >= 0 {
				rest := s[idx+6:]
				if comma := strings.Index(rest, ","); comma > 0 {
					if sec, err := strconv.ParseInt(strings.TrimSpace(rest[:comma]), 10, 64); err == nil {
						darwinBootEpochSec = sec
					}
				}
			}
		}
	})
}

func runProbe(name string, args ...string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	return exec.CommandContext(ctx, name, args...).Output()
}

func collectPlatformMetrics() platformMetrics {
	initDarwinStatic()

	m := platformMetrics{
		OSLabel:       darwinOSLabel,
		MemoryTotalGB: darwinMemTotalGB,
		UnitsState:    "unsupported",
		FailedUnits:   []SystemUnitStatus{},
	}

	if darwinBootEpochSec > 0 {
		up := int(time.Now().Unix() - darwinBootEpochSec)
		if up > 0 {
			m.UptimeSeconds = up
		}
	}

	// Disk usage via statfs("/")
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

	// Load average via sysctl vm.loadavg
	if out, err := runProbe("sysctl", "-n", "vm.loadavg"); err == nil {
		fields := strings.Fields(strings.Trim(strings.TrimSpace(string(out)), "{}"))
		if len(fields) >= 1 {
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

	// Swap usage via sysctl vm.swapusage
	if out, err := runProbe("sysctl", "-n", "vm.swapusage"); err == nil {
		m.SwapTotalGB, m.SwapUsedGB = parseDarwinSwap(string(out))
	}

	// Used memory approximation from vm_stat
	if out, err := runProbe("vm_stat"); err == nil {
		m.MemoryUsedGB = parseDarwinVMStatUsedGB(string(out), m.MemoryTotalGB)
	}

	return m
}

func parseSwapSizeGB(token string) (float64, bool) {
	cleaned := strings.TrimSpace(strings.TrimRight(token, ","))
	if cleaned == "" {
		return 0, false
	}
	unit := cleaned[len(cleaned)-1]
	switch unit {
	case 'G', 'g':
		v, err := strconv.ParseFloat(cleaned[:len(cleaned)-1], 64)
		return v, err == nil
	case 'M', 'm':
		v, err := strconv.ParseFloat(cleaned[:len(cleaned)-1], 64)
		return v / 1024.0, err == nil
	case 'K', 'k':
		v, err := strconv.ParseFloat(cleaned[:len(cleaned)-1], 64)
		return v / 1_048_576.0, err == nil
	default:
		v, err := strconv.ParseFloat(cleaned, 64)
		return v / 1024.0, err == nil
	}
}

func parseDarwinSwap(raw string) (totalGB, usedGB float64) {
	fields := strings.Fields(raw)
	for i := 0; i < len(fields); i++ {
		f := fields[i]
		if f == "total" && i+2 < len(fields) && fields[i+1] == "=" {
			if v, ok := parseSwapSizeGB(fields[i+2]); ok {
				totalGB = v
			}
		} else if strings.HasPrefix(f, "total=") {
			if v, ok := parseSwapSizeGB(strings.TrimPrefix(f, "total=")); ok {
				totalGB = v
			}
		} else if f == "used" && i+2 < len(fields) && fields[i+1] == "=" {
			if v, ok := parseSwapSizeGB(fields[i+2]); ok {
				usedGB = v
			}
		} else if strings.HasPrefix(f, "used=") {
			if v, ok := parseSwapSizeGB(strings.TrimPrefix(f, "used=")); ok {
				usedGB = v
			}
		}
	}
	return totalGB, usedGB
}

func parseDarwinVMStatUsedGB(raw string, totalGB float64) float64 {
	var pageSize float64 = 16384
	var active, wired, compressed float64
	for _, line := range strings.Split(raw, "\n") {
		if strings.Contains(line, "page size of") {
			for _, f := range strings.Fields(line) {
				if v, err := strconv.ParseFloat(f, 64); err == nil && v >= 4096 {
					pageSize = v
					break
				}
			}
			continue
		}
		parts := strings.SplitN(line, ":", 2)
		if len(parts) != 2 {
			continue
		}
		key := strings.TrimSpace(parts[0])
		valStr := strings.TrimSuffix(strings.TrimSpace(parts[1]), ".")
		val, err := strconv.ParseFloat(valStr, 64)
		if err != nil {
			continue
		}
		switch key {
		case "Pages active":
			active = val
		case "Pages wired down":
			wired = val
		case "Pages occupied by compressor":
			compressed = val
		}
	}
	usedGB := ((active + wired + compressed) * pageSize) / 1_073_741_824
	if totalGB > 0 && usedGB > totalGB {
		return totalGB
	}
	return usedGB
}
