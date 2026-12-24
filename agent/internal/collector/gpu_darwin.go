//go:build darwin

package collector

func collectGPUs() []GPUTelemetry {
	out, err := runProbe("ioreg", "-r", "-d", "1", "-c", "IOAccelerator")
	if err != nil {
		return nil
	}
	return parseIORegGPU(string(out))
}
