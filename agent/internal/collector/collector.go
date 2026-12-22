package collector

import (
	"crypto/subtle"
	"encoding/json"
	"math"
	"net/http"
	"os"
	"runtime"
	"strings"
	"sync"
	"time"
)

type Config struct {
	HostID           string
	HostName         string
	Role             string
	BackupStatusFile string
	BearerToken      string
	StaleBackupAfter time.Duration
}

type Collector struct {
	cfg        Config
	mu         sync.Mutex
	cpuHistory []float64
}

func New(cfg Config) *Collector {
	if cfg.HostName == "" {
		if hn, err := os.Hostname(); err == nil && hn != "" {
			cfg.HostName = strings.TrimSuffix(hn, ".local")
		} else {
			cfg.HostName = "unknown-host"
		}
	}
	if cfg.HostID == "" {
		cfg.HostID = strings.ToLower(strings.ReplaceAll(cfg.HostName, " ", "-"))
	}
	if cfg.Role == "" {
		cfg.Role = "Host"
	}
	if cfg.StaleBackupAfter <= 0 {
		cfg.StaleBackupAfter = 24 * time.Hour
	}
	return &Collector{cfg: cfg}
}

func (c *Collector) Sample(now time.Time) HostTelemetry {
	metrics := collectPlatformMetrics()

	c.mu.Lock()
	c.cpuHistory = append(c.cpuHistory, round1(metrics.CPUPercent))
	if len(c.cpuHistory) > 12 {
		c.cpuHistory = c.cpuHistory[len(c.cpuHistory)-12:]
	}
	history := make([]float64, len(c.cpuHistory))
	copy(history, c.cpuHistory)
	c.mu.Unlock()

	if len(history) == 1 {
		history = append(history, history[0])
	}

	failed := metrics.FailedUnits
	if failed == nil {
		failed = []SystemUnitStatus{}
	}

	backup := c.readBackupStatus(now)
	reachability := "online"
	if len(failed) > 0 || backup.State == "failed" {
		reachability = "degraded"
	}

	return HostTelemetry{
		ID:              c.cfg.HostID,
		Name:            c.cfg.HostName,
		Role:            c.cfg.Role,
		OS:              metrics.OSLabel,
		Arch:            runtime.GOARCH,
		Reachability:    reachability,
		LastSeenAt:      now.UTC(),
		UptimeSeconds:   metrics.UptimeSeconds,
		CPUPercent:      round1(metrics.CPUPercent),
		LoadAverage1m:   round2(metrics.LoadAverage1m),
		MemoryUsedGB:    round2(metrics.MemoryUsedGB),
		MemoryTotalGB:   round2(metrics.MemoryTotalGB),
		SwapUsedGB:      round2(metrics.SwapUsedGB),
		SwapTotalGB:     round2(metrics.SwapTotalGB),
		DiskUsedGB:      round1(metrics.DiskUsedGB),
		DiskTotalGB:     round1(metrics.DiskTotalGB),
		FailedUnits:     failed,
		Backup:          backup,
		ActiveLaneCount: 0,
		CPUHistory:      history,
	}
}

type backupStatusPayload struct {
	Target        string     `json:"target"`
	LastSuccessAt *time.Time `json:"lastSuccessAt"`
	Failed        bool       `json:"failed"`
}

func (c *Collector) readBackupStatus(now time.Time) BackupTelemetry {
	if c.cfg.BackupStatusFile == "" {
		return BackupTelemetry{State: "unknown", Target: "unconfigured"}
	}
	raw, err := os.ReadFile(c.cfg.BackupStatusFile)
	if err != nil {
		return BackupTelemetry{State: "unknown", Target: "status file unavailable"}
	}
	var payload backupStatusPayload
	if err := json.Unmarshal(raw, &payload); err != nil {
		return BackupTelemetry{State: "unknown", Target: "invalid status json"}
	}
	target := payload.Target
	if target == "" {
		target = "backup"
	}
	if payload.Failed {
		return BackupTelemetry{State: "failed", LastSuccessAt: payload.LastSuccessAt, Target: target}
	}
	if payload.LastSuccessAt == nil {
		return BackupTelemetry{State: "unknown", Target: target}
	}
	if now.Sub(*payload.LastSuccessAt) > c.cfg.StaleBackupAfter {
		return BackupTelemetry{State: "stale", LastSuccessAt: payload.LastSuccessAt, Target: target}
	}
	return BackupTelemetry{State: "fresh", LastSuccessAt: payload.LastSuccessAt, Target: target}
}

func (c *Collector) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/v1/health", func(w http.ResponseWriter, r *http.Request) {
		if !c.allowReadOnlyRequest(w, r) {
			return
		}
		writeJSON(w, http.StatusOK, HealthResponse{
			Status:    "ok",
			HostID:    c.cfg.HostID,
			ReadOnly:  true,
			Timestamp: time.Now().UTC(),
		})
	})
	mux.HandleFunc("/v1/host", func(w http.ResponseWriter, r *http.Request) {
		if !c.allowReadOnlyRequest(w, r) {
			return
		}
		writeJSON(w, http.StatusOK, c.Sample(time.Now()))
	})
	return mux
}

func (c *Collector) allowReadOnlyRequest(w http.ResponseWriter, r *http.Request) bool {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "read-only telemetry endpoint", http.StatusMethodNotAllowed)
		return false
	}
	if c.cfg.BearerToken != "" {
		expected := "Bearer " + c.cfg.BearerToken
		got := r.Header.Get("Authorization")
		if len(got) != len(expected) || subtle.ConstantTimeCompare([]byte(got), []byte(expected)) != 1 {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return false
		}
	}
	return true
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func round1(v float64) float64 {
	return math.Round(v*10) / 10
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}
