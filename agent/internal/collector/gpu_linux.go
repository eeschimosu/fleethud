//go:build linux

package collector

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

func collectGPUs() []GPUTelemetry {
	return append(nvidiaGPUs(), amdGPUs("/sys/class/drm")...)
}

func nvidiaGPUs() []GPUTelemetry {
	path, err := exec.LookPath("nvidia-smi")
	if err != nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, path,
		"--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu",
		"--format=csv,noheader,nounits").Output()
	if err != nil {
		return nil
	}
	return parseNvidiaSMI(string(out))
}

// amdGPUs reads the counters the amdgpu driver publishes in sysfs.
func amdGPUs(root string) []GPUTelemetry {
	var gpus []GPUTelemetry
	busy, _ := filepath.Glob(filepath.Join(root, "card*", "device", "gpu_busy_percent"))
	for _, path := range busy {
		dir := filepath.Dir(path)
		if strings.Contains(filepath.Base(filepath.Dir(dir)), "-") {
			continue // card0-DP-1 is a connector, not a card
		}
		util, ok := readSysfsNumber(path)
		if !ok {
			continue
		}
		used, _ := readSysfsNumber(filepath.Join(dir, "mem_info_vram_used"))
		total, _ := readSysfsNumber(filepath.Join(dir, "mem_info_vram_total"))
		gpus = append(gpus, GPUTelemetry{
			Name:          "AMD Radeon",
			UtilPercent:   util,
			MemoryUsedGB:  round2(used / 1_073_741_824),
			MemoryTotalGB: round2(total / 1_073_741_824),
		})
	}
	return gpus
}

func readSysfsNumber(path string) (float64, bool) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return 0, false
	}
	v, err := strconv.ParseFloat(strings.TrimSpace(string(raw)), 64)
	return v, err == nil
}
