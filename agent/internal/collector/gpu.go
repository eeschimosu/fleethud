package collector

import (
	"strconv"
	"strings"
)

// parseNvidiaSMI reads name, utilisation, used and total memory in MiB, and temperature from
// nvidia-smi's csv,noheader,nounits output. Fields the driver cannot read are "[N/A]".
func parseNvidiaSMI(raw string) []GPUTelemetry {
	var gpus []GPUTelemetry
	for _, line := range strings.Split(strings.TrimSpace(raw), "\n") {
		f := strings.Split(line, ",")
		if len(f) != 5 {
			continue
		}
		num := func(i int) (float64, bool) {
			v, err := strconv.ParseFloat(strings.TrimSpace(f[i]), 64)
			return v, err == nil
		}
		util, ok := num(1)
		if !ok {
			continue // no utilisation reading: say nothing instead of 0%
		}
		used, _ := num(2)
		total, _ := num(3)
		temp, _ := num(4)
		gpus = append(gpus, GPUTelemetry{
			Name:          strings.TrimSpace(f[0]),
			UtilPercent:   util,
			MemoryUsedGB:  round2(used / 1024),
			MemoryTotalGB: round2(total / 1024),
			TemperatureC:  temp,
		})
	}
	return gpus
}

// parseIORegGPU reads `ioreg -r -d 1 -c IOAccelerator`. Apple silicon shares memory with the CPU,
// so only utilisation is reported.
func parseIORegGPU(raw string) []GPUTelemetry {
	between := func(s, start, end string) string {
		_, rest, ok := strings.Cut(s, start)
		if !ok {
			return ""
		}
		value, _, _ := strings.Cut(rest, end)
		return value
	}
	stats := between(raw, `"PerformanceStatistics" = {`, "}")
	util, err := strconv.ParseFloat(between(stats, `"Device Utilization %"=`, ","), 64)
	if err != nil {
		return nil
	}
	name := between(raw, `"model" = "`, `"`)
	if name == "" {
		name = "GPU"
	}
	return []GPUTelemetry{{Name: name, UtilPercent: util}}
}
