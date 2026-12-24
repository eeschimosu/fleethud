package collector

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
	"sync"
	"time"
)

const (
	maxPeers          = 64
	maxPeerBodyBytes  = 1 << 20
	maxFleetFileBytes = 256 * 1024
	peerTimeout       = 2500 * time.Millisecond
	fleetCacheTTL     = 3 * time.Second
)

// FleetConfig is the JSON given to --fleet-file. Peers turn this collector into a hub.
type FleetConfig struct {
	Name       string   `json:"name"`
	ID         string   `json:"id,omitempty"`   // this machine, when --host-id is not given
	Role       string   `json:"role,omitempty"` // this machine, when --role is not given
	Peers      []Peer   `json:"peers"`
	CodexHomes []string `json:"codexHomes,omitempty"`
}

// Peer is another fleethud-agent the hub reads. Secrets stay out of the file: name an
// environment variable or a private file that holds the token instead.
type Peer struct {
	ID        string `json:"id"`
	Role      string `json:"role,omitempty"`
	URL       string `json:"url"`
	TokenEnv  string `json:"tokenEnv,omitempty"`
	TokenFile string `json:"tokenFile,omitempty"`

	base  string
	token string
}

var (
	tailnetRange  = net.IPNet{IP: net.IPv4(100, 64, 0, 0).To4(), Mask: net.CIDRMask(10, 32)}
	tailnetRange6 = net.IPNet{IP: net.ParseIP("fd7a:115c:a1e0::"), Mask: net.CIDRMask(48, 128)}
)

func isTailnetIP(ip net.IP) bool { return tailnetRange.Contains(ip) || tailnetRange6.Contains(ip) }

// plainHTTPAllowed keeps readings and tokens off open networks. Loopback (an SSH tunnel ends
// there) and Tailscale addresses are already encrypted underneath.
func plainHTTPAllowed(host string) bool {
	if isLoopbackHost(host) || strings.HasSuffix(strings.ToLower(host), ".ts.net") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && isTailnetIP(ip)
}

// UsesTokens reports whether any peer is protected by a token.
func (f FleetConfig) UsesTokens() bool {
	return slices.ContainsFunc(f.Peers, func(p Peer) bool { return p.token != "" })
}

// LoadFleetConfig reads and validates a fleet file, resolving token references.
func LoadFleetConfig(path string) (FleetConfig, error) {
	var cfg FleetConfig
	f, err := os.Open(path)
	if err != nil {
		return cfg, err
	}
	defer f.Close()
	dec := json.NewDecoder(io.LimitReader(f, maxFleetFileBytes))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&cfg); err != nil {
		return cfg, fmt.Errorf("%s: %w", path, err)
	}
	if len(cfg.Peers) > maxPeers {
		return cfg, fmt.Errorf("%s: %d peers, the limit is %d", path, len(cfg.Peers), maxPeers)
	}
	seen := map[string]bool{}
	for i := range cfg.Peers {
		p := &cfg.Peers[i]
		if p.ID == "" || p.ID != Slug(p.ID) {
			return cfg, fmt.Errorf("%s: peer %d needs an id of lower case letters, digits and dashes, got %q", path, i+1, p.ID)
		}
		if seen[p.ID] {
			return cfg, fmt.Errorf("%s: peer id %q is used twice", path, p.ID)
		}
		seen[p.ID] = true
		u, err := url.Parse(p.URL)
		if err != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil {
			return cfg, fmt.Errorf("%s: peer %q needs an http(s) url without credentials", path, p.ID)
		}
		if u.Scheme == "http" && !plainHTTPAllowed(u.Hostname()) {
			return cfg, fmt.Errorf("%s: peer %q uses plain http over an open network; use https, an SSH tunnel to 127.0.0.1, or a Tailscale address", path, p.ID)
		}
		p.base = u.Scheme + "://" + u.Host + strings.TrimSuffix(u.Path, "/")
		switch {
		case p.TokenEnv != "":
			if p.token = strings.TrimSpace(os.Getenv(p.TokenEnv)); p.token == "" {
				return cfg, fmt.Errorf("%s: peer %q names tokenEnv %s, which is not set", path, p.ID, p.TokenEnv)
			}
		case p.TokenFile != "":
			raw, err := os.ReadFile(expandHome(p.TokenFile))
			if err != nil {
				return cfg, fmt.Errorf("%s: peer %q token file: %w", path, p.ID, err)
			}
			if p.token = strings.TrimSpace(string(raw)); p.token == "" {
				return cfg, fmt.Errorf("%s: peer %q token file is empty", path, p.ID)
			}
		}
	}
	return cfg, nil
}

// A redirect could carry the token somewhere the fleet file never named, so none is followed.
func refuseRedirect(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }

var (
	peerClient      = &http.Client{CheckRedirect: refuseRedirect}
	plainPeerClient = &http.Client{CheckRedirect: refuseRedirect, Transport: &http.Transport{
		DialContext:     dialEncryptedOnly,
		MaxIdleConns:    maxPeers,
		IdleConnTimeout: 90 * time.Second,
	}}
)

// dialEncryptedOnly is for plain http peers. A name says nothing about the route, so it checks
// that both ends of the open connection are on loopback or on the tailnet before anything is sent.
func dialEncryptedOnly(ctx context.Context, network, addr string) (net.Conn, error) {
	var d net.Dialer
	conn, err := d.DialContext(ctx, network, addr)
	if err != nil {
		return nil, err
	}
	local, _ := conn.LocalAddr().(*net.TCPAddr)
	remote, _ := conn.RemoteAddr().(*net.TCPAddr)
	if local != nil && remote != nil &&
		((local.IP.IsLoopback() && remote.IP.IsLoopback()) || (isTailnetIP(local.IP) && isTailnetIP(remote.IP))) {
		return conn, nil
	}
	conn.Close()
	return nil, errors.New("plain http would leave the tailnet; is Tailscale running?")
}

func fetchPeerJSON(ctx context.Context, p Peer, path string, into any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, p.base+path, nil)
	if err != nil {
		return err
	}
	if p.token != "" {
		req.Header.Set("Authorization", "Bearer "+p.token)
	}
	client := peerClient
	if req.URL.Scheme == "http" {
		client = plainPeerClient
	}
	res, err := client.Do(req)
	if err != nil {
		var ue *url.Error
		if errors.As(err, &ue) {
			if ue.Timeout() {
				return errors.New("timed out")
			}
			err = ue.Err // drop the URL from the message
		}
		return fmt.Errorf("unreachable: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("answered HTTP %d", res.StatusCode)
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, maxPeerBodyBytes)).Decode(into); err != nil {
		return errors.New("answered something that is not FleetHUD JSON")
	}
	return nil
}

func oneOf(v string, allowed ...string) bool { return slices.Contains(allowed, v) }

func clampTo(v, max float64) float64 { return math.Min(max, math.Max(0, v)) }

// cleanPeerHost keeps one odd peer from spoiling the whole snapshot: the apps reject a payload
// with an unknown state in it, and an absurd number or date must not reach them either.
func cleanPeerHost(h *HostTelemetry, now time.Time) error {
	if h.ID == "" || !oneOf(h.Reachability, "online", "degraded") {
		return errors.New("answered without a usable host reading")
	}
	if !oneOf(h.UnitsState, "verified", "unavailable", "unsupported") {
		h.UnitsState = "unavailable"
	}
	if !oneOf(h.Backup.State, "fresh", "stale", "failed", "unknown") {
		h.Backup.State = "unknown"
	}
	if t := h.Backup.LastSuccessAt; t != nil && (t.Year() < 2000 || t.After(now.Add(24*time.Hour))) {
		h.Backup.State, h.Backup.LastSuccessAt = "unknown", nil
	}
	h.Role, h.OS, h.Arch, h.Backup.Target = clip(h.Role, 48), clip(h.OS, 64), clip(h.Arch, 24), clip(h.Backup.Target, 120)
	h.CPUPercent = clampTo(h.CPUPercent, 100)
	h.UptimeSeconds = max(0, min(h.UptimeSeconds, 1<<31-1))
	for _, v := range []*float64{&h.LoadAverage1m, &h.MemoryUsedGB, &h.MemoryTotalGB, &h.SwapUsedGB, &h.SwapTotalGB, &h.DiskUsedGB, &h.DiskTotalGB} {
		*v = clampTo(*v, 1e7)
	}
	h.CPUHistory = append([]float64{}, h.CPUHistory[:min(len(h.CPUHistory), 120)]...)
	for i, v := range h.CPUHistory {
		h.CPUHistory[i] = clampTo(v, 100)
	}
	h.FailedUnits = append([]SystemUnitStatus{}, h.FailedUnits[:min(len(h.FailedUnits), 50)]...)
	for i, u := range h.FailedUnits {
		h.FailedUnits[i] = SystemUnitStatus{ID: clip(u.ID, 120), Name: clip(u.Name, 120), Manager: clip(u.Manager, 24), State: clip(u.State, 24), Detail: clip(u.Detail, 240)}
	}
	h.GPUs = h.GPUs[:min(len(h.GPUs), 16)]
	for i, g := range h.GPUs {
		h.GPUs[i] = GPUTelemetry{Name: clip(g.Name, 64), UtilPercent: clampTo(g.UtilPercent, 100), MemoryUsedGB: clampTo(g.MemoryUsedGB, 1e5), MemoryTotalGB: clampTo(g.MemoryTotalGB, 1e5), TemperatureC: clampTo(g.TemperatureC, 200)}
	}
	h.ErrorMessage = nil
	return nil
}

type peerReading struct {
	host     HostTelemetry
	activity Activity
}

func (c *Collector) readPeer(ctx context.Context, p Peer, now time.Time) peerReading {
	// One budget for both requests: the apps give up after four seconds.
	ctx, cancel := context.WithTimeout(ctx, peerTimeout)
	defer cancel()
	var host HostTelemetry
	err := fetchPeerJSON(ctx, p, "/v1/host", &host)
	if err == nil {
		err = cleanPeerHost(&host, now)
	}
	if err != nil {
		return peerReading{host: c.offlineHost(p, err)}
	}
	host.ID, host.Name = p.ID, p.ID
	if p.Role != "" {
		host.Role = p.Role
	}
	// The hub's clock decides freshness, so a peer with a wrong clock is not shown as stale.
	host.LastSeenAt = now.UTC().Truncate(time.Second)
	c.lastGoodMu.Lock()
	c.lastGood[p.ID] = host
	c.lastGoodMu.Unlock()

	var act Activity
	if fetchPeerJSON(ctx, p, "/v1/activity", &act) != nil {
		act = Activity{} // an older collector has no activity endpoint
	}
	act.Lanes = usableLanes(act.Lanes, p.ID, p.ID, now)
	return peerReading{host: host, activity: act}
}

// offlineHost keeps the machine on screen without its old numbers: units become unverified and
// every reading is zeroed, so nothing stale can look healthy.
func (c *Collector) offlineHost(p Peer, cause error) HostTelemetry {
	c.lastGoodMu.Lock()
	last, known := c.lastGood[p.ID]
	c.lastGoodMu.Unlock()
	msg := "Collector " + cause.Error()
	h := HostTelemetry{
		ID: p.ID, Name: p.ID, Role: p.Role, OS: "Unknown OS", Arch: "unknown",
		LastSeenAt: c.startedAt,
		Backup:     BackupTelemetry{State: "unknown", Target: "unverified"},
	}
	if known {
		h.OS, h.Arch, h.LastSeenAt = last.OS, last.Arch, last.LastSeenAt
		h.Backup = BackupTelemetry{State: "unknown", Target: last.Backup.Target, LastSuccessAt: last.Backup.LastSuccessAt}
		if h.Role == "" {
			h.Role = last.Role
		}
	} else {
		msg += " (no answer since this hub started)"
	}
	if h.Role == "" {
		h.Role = "Host"
	}
	h.Reachability, h.UnitsState = "offline", "unavailable"
	h.FailedUnits, h.CPUHistory, h.ErrorMessage = []SystemUnitStatus{}, []float64{}, &msg
	return h
}

// Fleet merges this machine with every configured peer. Peers are read in parallel, and a slow
// or broken peer only affects its own row.
func (c *Collector) Fleet(ctx context.Context, now time.Time) FleetSnapshot {
	c.fleetMu.Lock()
	defer c.fleetMu.Unlock()
	if c.fleet != nil && now.Sub(c.fleetAt) < fleetCacheTTL {
		return *c.fleet
	}

	readings := make([]peerReading, len(c.cfg.Fleet.Peers))
	var wg sync.WaitGroup
	for i, p := range c.cfg.Fleet.Peers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			readings[i] = c.readPeer(ctx, p, now)
		}()
	}
	self := c.cachedOrFreshSample(now)
	own := c.readActivity(now)
	wg.Wait()

	name := c.cfg.Fleet.Name
	if name == "" {
		name = c.cfg.HostName + " hub"
	}
	snap := FleetSnapshot{
		SchemaVersion: 1,
		GeneratedAt:   now.UTC().Truncate(time.Second),
		SourceName:    name,
		Hosts:         []HostTelemetry{self},
		Lanes:         append([]AgentLane{}, own.Lanes...),
	}
	quotas := append([]QuotaAccount{}, own.Quotas...)
	for _, r := range readings {
		snap.Hosts = append(snap.Hosts, r.host)
		snap.Lanes = append(snap.Lanes, r.activity.Lanes...)
		quotas = append(quotas, r.activity.Quotas...)
	}
	snap.Quotas = usableQuotas(quotas, now)

	perHost, perProvider := map[string]int{}, map[string]int{}
	for _, l := range snap.Lanes {
		if l.State == "running" {
			perHost[l.HostID]++
			perProvider[l.Provider]++
		}
	}
	for i := range snap.Hosts {
		snap.Hosts[i].ActiveLaneCount = perHost[snap.Hosts[i].ID]
	}
	accounts := map[string]map[string]bool{}
	for _, q := range snap.Quotas {
		if accounts[q.Provider] == nil {
			accounts[q.Provider] = map[string]bool{}
		}
		accounts[q.Provider][strings.TrimSuffix(q.AccountLabel, " "+q.WindowLabel)] = true
	}
	for i, q := range snap.Quotas {
		// With two accounts of one provider nothing says which one a lane is spending.
		if len(accounts[q.Provider]) == 1 {
			snap.Quotas[i].ActiveLanes = perProvider[q.Provider]
		}
	}
	c.fleet, c.fleetAt = &snap, now
	return snap
}
