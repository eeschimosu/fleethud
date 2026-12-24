package collector

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"io"
	"math"
	"net"
	"net/http"
	"os"
	"runtime"
	"strings"
	"sync"
	"time"
)

const (
	maxBackupStatusBytes = 64 * 1024
	sampleCacheTTL       = 2 * time.Second
)

type Config struct {
	HostID           string
	HostName         string
	Role             string
	BackupStatusFile string
	BearerToken      string
	StaleBackupAfter time.Duration
	// DataDir holds quotas/*.json and lanes/*.json, written by `fleethud-agent claude-statusline`
	// or by any script of your own.
	DataDir string
	Fleet   FleetConfig
}

type Collector struct {
	cfg          Config
	expectedHash [32]byte
	hasAuthToken bool
	mu           sync.Mutex
	cpuHistory   []float64
	cachedSample *HostTelemetry
	cachedAt     time.Time
	startedAt    time.Time

	activityMu sync.Mutex
	activity   *Activity
	activityAt time.Time

	fleetMu sync.Mutex // held for the whole fan-out, so there is only ever one
	fleet   *FleetSnapshot
	fleetAt time.Time

	lastGoodMu sync.Mutex
	lastGood   map[string]HostTelemetry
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
	c := &Collector{
		cfg:       cfg,
		startedAt: time.Now().UTC().Truncate(time.Second),
		lastGood:  map[string]HostTelemetry{},
	}
	if cfg.BearerToken != "" {
		c.hasAuthToken = true
		c.expectedHash = sha256.Sum256([]byte("Bearer " + cfg.BearerToken))
	}
	return c
}

// HostID is the id this machine reports, after defaults are applied.
func (c *Collector) HostID() string { return c.cfg.HostID }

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
	unitsState := metrics.UnitsState
	if unitsState == "" {
		unitsState = "unsupported"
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
		LastSeenAt:      now.UTC().Truncate(time.Second),
		UptimeSeconds:   metrics.UptimeSeconds,
		CPUPercent:      round1(metrics.CPUPercent),
		LoadAverage1m:   round2(metrics.LoadAverage1m),
		MemoryUsedGB:    round2(metrics.MemoryUsedGB),
		MemoryTotalGB:   round2(metrics.MemoryTotalGB),
		SwapUsedGB:      round2(metrics.SwapUsedGB),
		SwapTotalGB:     round2(metrics.SwapTotalGB),
		DiskUsedGB:      round1(metrics.DiskUsedGB),
		DiskTotalGB:     round1(metrics.DiskTotalGB),
		UnitsState:      unitsState,
		FailedUnits:     failed,
		Backup:          backup,
		ActiveLaneCount: 0,
		CPUHistory:      history,
		GPUs:            collectGPUs(),
	}
}

func (c *Collector) cachedOrFreshSample(now time.Time) HostTelemetry {
	c.mu.Lock()
	if c.cachedSample != nil && now.Sub(c.cachedAt) < sampleCacheTTL {
		s := *c.cachedSample
		c.mu.Unlock()
		return s
	}
	c.mu.Unlock()

	fresh := c.Sample(now)
	c.mu.Lock()
	copySample := fresh
	c.cachedSample = &copySample
	c.cachedAt = now
	c.mu.Unlock()
	return fresh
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
	info, err := os.Stat(c.cfg.BackupStatusFile)
	if err != nil || !info.Mode().IsRegular() {
		return BackupTelemetry{State: "unknown", Target: "status file unavailable"}
	}
	f, err := os.Open(c.cfg.BackupStatusFile)
	if err != nil {
		return BackupTelemetry{State: "unknown", Target: "status file unavailable"}
	}
	defer f.Close()

	raw, err := io.ReadAll(io.LimitReader(f, maxBackupStatusBytes+1))
	if err != nil || len(raw) > maxBackupStatusBytes {
		return BackupTelemetry{State: "unknown", Target: "status file oversized"}
	}
	var payload backupStatusPayload
	if err := json.Unmarshal(raw, &payload); err != nil {
		return BackupTelemetry{State: "unknown", Target: "invalid status json"}
	}
	target := payload.Target
	if target == "" {
		target = "backup"
	}
	var normalizedTime *time.Time
	if payload.LastSuccessAt != nil {
		t := payload.LastSuccessAt.UTC().Truncate(time.Second)
		normalizedTime = &t
	}
	if payload.Failed {
		return BackupTelemetry{State: "failed", LastSuccessAt: normalizedTime, Target: target}
	}
	if normalizedTime == nil {
		return BackupTelemetry{State: "unknown", Target: target}
	}
	// Reject implausible future backup timestamps (>5 minutes ahead of clock)
	if normalizedTime.After(now.Add(5 * time.Minute)) {
		return BackupTelemetry{State: "unknown", LastSuccessAt: normalizedTime, Target: target}
	}
	if now.Sub(*normalizedTime) > c.cfg.StaleBackupAfter {
		return BackupTelemetry{State: "stale", LastSuccessAt: normalizedTime, Target: target}
	}
	return BackupTelemetry{State: "fresh", LastSuccessAt: normalizedTime, Target: target}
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
			Timestamp: time.Now().UTC().Truncate(time.Second),
		})
	})
	mux.HandleFunc("/v1/host", func(w http.ResponseWriter, r *http.Request) {
		if !c.allowReadOnlyRequest(w, r) {
			return
		}
		writeJSON(w, http.StatusOK, c.cachedOrFreshSample(time.Now()))
	})
	mux.HandleFunc("/v1/activity", func(w http.ResponseWriter, r *http.Request) {
		if !c.allowReadOnlyRequest(w, r) {
			return
		}
		writeJSON(w, http.StatusOK, c.readActivity(time.Now()))
	})
	mux.HandleFunc("/v1/fleet", func(w http.ResponseWriter, r *http.Request) {
		if !c.allowReadOnlyRequest(w, r) {
			return
		}
		// Not r.Context(): a client that hangs up must not mark every peer offline in the cache.
		writeJSON(w, http.StatusOK, c.Fleet(context.Background(), time.Now()))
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
	if !c.hasAuthToken && !c.hostHeaderAllowed(r.Host) {
		http.Error(w, "unexpected Host header; set FLEETHUD_AGENT_TOKEN to use other names", http.StatusMisdirectedRequest)
		return false
	}
	if c.hasAuthToken {
		gotHash := sha256.Sum256([]byte(r.Header.Get("Authorization")))
		if subtle.ConstantTimeCompare(gotHash[:], c.expectedHash[:]) != 1 {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return false
		}
	}
	return true
}

func isLoopbackHost(host string) bool {
	ip := net.ParseIP(host)
	return strings.EqualFold(host, "localhost") || (ip != nil && ip.IsLoopback())
}

// hostHeaderAllowed stops DNS rebinding: without a token, a web page that points its own domain
// at 127.0.0.1 could otherwise read this machine through the visitor's browser. An IP address
// needs no DNS, only Tailscale answers for ts.net, and the rest must be this machine's own name.
func (c *Collector) hostHeaderAllowed(hostport string) bool {
	host := hostport
	if h, _, err := net.SplitHostPort(hostport); err == nil {
		host = h
	}
	host = strings.ToLower(strings.TrimSuffix(strings.Trim(host, "[]"), "."))
	own := strings.ToLower(c.cfg.HostName)
	return net.ParseIP(host) != nil || host == "localhost" || strings.HasSuffix(host, ".ts.net") ||
		host == own || host == own+".local"
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	body, err := json.Marshal(value)
	if err != nil {
		http.Error(w, "could not encode the reading", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(append(body, '\n'))
}

func round1(v float64) float64 {
	return math.Round(v*10) / 10
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}
