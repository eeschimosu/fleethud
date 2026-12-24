package collector

import "time"

// GPUTelemetry is one graphics card. Memory is zero when the driver does not report it.
type GPUTelemetry struct {
	Name          string  `json:"name"`
	UtilPercent   float64 `json:"utilPercent"`
	MemoryUsedGB  float64 `json:"memoryUsedGB"`
	MemoryTotalGB float64 `json:"memoryTotalGB"`
	TemperatureC  float64 `json:"temperatureC,omitempty"`
}

// QuotaAccount matches the QuotaAccount model in FleetHUDKit. ObservedAt is extra: a hub uses it
// to keep the newest reading when two machines report the same subscription.
type QuotaAccount struct {
	ID            string    `json:"id"`
	Provider      string    `json:"provider"`
	AccountLabel  string    `json:"accountLabel"`
	PlanName      string    `json:"planName"`
	WindowLabel   string    `json:"windowLabel"`
	UsedPercent   float64   `json:"usedPercent"`
	ResetsAt      time.Time `json:"resetsAt"`
	BurnRatePerHr float64   `json:"burnRatePerHour"`
	ActiveLanes   int       `json:"activeLanes"`
	ObservedAt    time.Time `json:"observedAt"`
}

// AgentLane matches the AgentLane model in FleetHUDKit.
type AgentLane struct {
	ID           string    `json:"id"`
	Title        string    `json:"title"`
	HostID       string    `json:"hostId"`
	HostName     string    `json:"hostName"`
	AgentName    string    `json:"agentName"`
	Provider     string    `json:"provider"`
	Repo         string    `json:"repo"`
	Branch       string    `json:"branch"`
	State        string    `json:"state"`
	PRNumber     *int      `json:"prNumber,omitempty"`
	PRCheckState string    `json:"prCheckState"`
	UpdatedAt    time.Time `json:"updatedAt"`
	T3ThreadID   string    `json:"t3ThreadId"`
}

// Activity is what one machine knows about its AI agents, served on GET /v1/activity.
type Activity struct {
	Quotas []QuotaAccount `json:"quotas"`
	Lanes  []AgentLane    `json:"lanes"`
}

// FleetSnapshot is the FleetSnapshot v1 payload the Mac and iPhone apps decode.
type FleetSnapshot struct {
	SchemaVersion int             `json:"schemaVersion"`
	GeneratedAt   time.Time       `json:"generatedAt"`
	SourceName    string          `json:"sourceName"`
	Hosts         []HostTelemetry `json:"hosts"`
	Quotas        []QuotaAccount  `json:"quotas"`
	Lanes         []AgentLane     `json:"lanes"`
}
