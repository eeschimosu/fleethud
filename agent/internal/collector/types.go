package collector

import "time"

type SystemUnitStatus struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Manager string `json:"manager"`
	State   string `json:"state"`
	Detail  string `json:"detail"`
}

type BackupTelemetry struct {
	State         string     `json:"state"`
	LastSuccessAt *time.Time `json:"lastSuccessAt,omitempty"`
	Target        string     `json:"target"`
}

type HostTelemetry struct {
	ID              string             `json:"id"`
	Name            string             `json:"name"`
	Role            string             `json:"role"`
	OS              string             `json:"os"`
	Arch            string             `json:"arch"`
	Reachability    string             `json:"reachability"`
	LastSeenAt      time.Time          `json:"lastSeenAt"`
	UptimeSeconds   int                `json:"uptimeSeconds"`
	CPUPercent      float64            `json:"cpuPercent"`
	LoadAverage1m   float64            `json:"loadAverage1m"`
	MemoryUsedGB    float64            `json:"memoryUsedGB"`
	MemoryTotalGB   float64            `json:"memoryTotalGB"`
	SwapUsedGB      float64            `json:"swapUsedGB"`
	SwapTotalGB     float64            `json:"swapTotalGB"`
	DiskUsedGB      float64            `json:"diskUsedGB"`
	DiskTotalGB     float64            `json:"diskTotalGB"`
	UnitsState      string             `json:"unitsState"`
	FailedUnits     []SystemUnitStatus `json:"failedUnits"`
	Backup          BackupTelemetry    `json:"backup"`
	ActiveLaneCount int                `json:"activeLaneCount"`
	CPUHistory      []float64          `json:"cpuHistory"`
	ErrorMessage    *string            `json:"errorMessage,omitempty"`
	GPUs            []GPUTelemetry     `json:"gpus,omitempty"`
}

type HealthResponse struct {
	Status    string    `json:"status"`
	HostID    string    `json:"hostId"`
	ReadOnly  bool      `json:"readOnly"`
	Timestamp time.Time `json:"timestamp"`
}
