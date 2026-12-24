package collector

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func writeFile(t *testing.T, path, body string) string {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

const claudeInput = `{"session_id":"s-1","session_name":"Fix the webhook","transcript_path":"/secret/path.jsonl",
"cwd":"/secret/dir","model":{"display_name":"Opus"},"workspace":{"current_dir":"/secret/dir","repo":{"name":"core-api"}},
"worktree":{"branch":"fix/webhook"},"pr":{"number":42,"review_state":"pending"},
"rate_limits":{"five_hour":{"used_percentage":63.5,"resets_at":%RESET%},"seven_day":{"used_percentage":21,"resets_at":%WEEK%}}}`

func claudeJSON(now time.Time) []byte {
	r := strings.NewReplacer(
		"%RESET%", jsonInt(now.Add(2*time.Hour)), "%WEEK%", jsonInt(now.Add(72*time.Hour)))
	return []byte(r.Replace(claudeInput))
}

func jsonInt(t time.Time) string { b, _ := json.Marshal(t.Unix()); return string(b) }

func TestClaudeStatusBecomesQuotasAndLane(t *testing.T) {
	dir, now := t.TempDir(), time.Now()
	line, err := RecordClaudeStatus(claudeJSON(now), dir, "Claude Max A", now)
	if err != nil {
		t.Fatal(err)
	}
	if line != "Opus · 5h 64% · 7d 21%" {
		t.Fatalf("status line: %q", line)
	}
	a := New(Config{HostID: "mac", DataDir: dir}).readActivity(now)
	if len(a.Quotas) != 2 || a.Quotas[0].ID != "claude-max-a-5h" || a.Quotas[0].UsedPercent != 63.5 {
		t.Fatalf("quotas: %+v", a.Quotas)
	}
	// Three of five hours have passed: 63.5 / 3.
	if a.Quotas[0].BurnRatePerHr != 21.2 {
		t.Fatalf("burn: %v", a.Quotas[0].BurnRatePerHr)
	}
	if len(a.Lanes) != 1 || a.Lanes[0].State != "running" || a.Lanes[0].HostID != "mac" || *a.Lanes[0].PRNumber != 42 {
		t.Fatalf("lanes: %+v", a.Lanes)
	}
	// Nothing on disk may reveal a path.
	_ = filepath.WalkDir(dir, func(p string, d os.DirEntry, _ error) error {
		if raw, err := os.ReadFile(p); err == nil && strings.Contains(string(raw), "secret") {
			t.Fatalf("%s leaks a path: %s", p, raw)
		}
		return nil
	})
}

func TestQuotaDisappearsAfterItsWindowResets(t *testing.T) {
	dir, now := t.TempDir(), time.Now()
	if _, err := RecordClaudeStatus(claudeJSON(now), dir, "Claude", now); err != nil {
		t.Fatal(err)
	}
	later := New(Config{DataDir: dir}).readActivity(now.Add(3 * time.Hour))
	if len(later.Quotas) != 1 || later.Quotas[0].WindowLabel != "7d" {
		t.Fatalf("the 5h reading should be gone: %+v", later.Quotas)
	}
	if later.Lanes[0].State != "idle" {
		t.Fatalf("a session silent for 3h is idle, got %q", later.Lanes[0].State)
	}
}

func TestQuotaWithAnImpossibleDateStillEncodes(t *testing.T) {
	now := time.Now()
	yearZero := time.Date(0, 1, 1, 0, 0, 0, 0, time.FixedZone("", 14*3600))
	q := usableQuotas([]QuotaAccount{{ID: "a", AccountLabel: "A", ObservedAt: yearZero, ResetsAt: now.Add(time.Hour)}}, now)
	if _, err := json.Marshal(q); err != nil || len(q) != 1 {
		t.Fatalf("%v %+v", err, q)
	}
}

func TestCodexQuotaComesFromNewestLogLine(t *testing.T) {
	home, now := t.TempDir(), time.Now()
	event := func(at time.Time, limit string, used string) string {
		return `{"timestamp":"` + at.UTC().Format(time.RFC3339Nano) + `","type":"event_msg","payload":{"type":"token_count","info":null,"rate_limits":{"limit_id":"` +
			limit + `","primary":{"used_percent":` + used + `,"window_minutes":300,"resets_at":` + jsonInt(now.Add(time.Hour)) +
			`},"secondary":{"used_percent":12.5,"window_minutes":10080,"resets_at":` + jsonInt(now.Add(48*time.Hour)) + `}}}}` + "\n"
	}
	writeFile(t, filepath.Join(home, "sessions/2026/12/23/rollout-a.jsonl"), event(now.Add(-time.Hour), "codex", "30.0"))
	writeFile(t, filepath.Join(home, "sessions/2026/12/24/rollout-b.jsonl"),
		event(now.Add(-3*time.Minute), "codex", "46.0")+event(now.Add(-time.Minute), "codex_side_model", "99.0")+`{"type":"response_item","payload":{"text":"hi"}}`+"\n")
	q := readCodexQuotas(home, "Codex", now)
	if len(q) != 2 || q[0].UsedPercent != 46 || q[0].ID != "codex-5h" || q[1].WindowLabel != "7d" {
		t.Fatalf("codex: %+v", q)
	}
}

func TestHubMergesPeersAndStaysHonestWhenOneDies(t *testing.T) {
	now := time.Now()
	peerDir := t.TempDir()
	if _, err := RecordClaudeStatus(claudeJSON(now), peerDir, "Claude", now); err != nil {
		t.Fatal(err)
	}
	peer := httptest.NewServer(New(Config{HostID: "whatever", BearerToken: "peer-secret", DataDir: peerDir}).Handler())
	defer peer.Close()
	t.Setenv("PEER_TOKEN", "peer-secret")
	file := writeFile(t, filepath.Join(t.TempDir(), "fleet.json"),
		`{"name":"Home","peers":[{"id":"gpu-01","role":"GPU","url":"`+peer.URL+`","tokenEnv":"PEER_TOKEN"},{"id":"gone","url":"http://127.0.0.1:1"}]}`)
	cfg, err := LoadFleetConfig(file)
	if err != nil {
		t.Fatal(err)
	}
	hub := New(Config{HostID: "mac", Fleet: cfg})
	s := hub.Fleet(context.Background(), now)
	if len(s.Hosts) != 3 || s.Hosts[0].ID != "mac" || s.Hosts[1].ID != "gpu-01" || s.Hosts[1].Role != "GPU" {
		t.Fatalf("hosts: %+v", s.Hosts)
	}
	if s.Hosts[1].Reachability == "offline" || s.Hosts[1].ActiveLaneCount != 1 || len(s.Quotas) != 2 || s.Quotas[0].ActiveLanes != 1 {
		t.Fatalf("peer reading: %+v %+v", s.Hosts[1], s.Quotas)
	}
	if s.Hosts[2].Reachability != "offline" || s.Hosts[2].ErrorMessage == nil {
		t.Fatalf("dead peer: %+v", s.Hosts[2])
	}

	peer.Close()
	later := now.Add(time.Minute)
	h := hub.Fleet(context.Background(), later).Hosts[1]
	if h.Reachability != "offline" || h.UnitsState != "unavailable" || h.MemoryUsedGB != 0 || h.Backup.State != "unknown" {
		t.Fatalf("a lost peer must not keep old readings: %+v", h)
	}
	if h.OS == "Unknown OS" || !h.LastSeenAt.Equal(now.UTC().Truncate(time.Second)) {
		t.Fatalf("a lost peer keeps its name and last-seen time: %+v", h)
	}
	if raw, _ := json.Marshal(h); strings.Contains(string(raw), "peer-secret") {
		t.Fatal("token leaked into the snapshot")
	}
}

func TestHubDoesNotFollowRedirectsOrHang(t *testing.T) {
	leaked := false
	sink := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { leaked = true }))
	defer sink.Close()
	redirect := httptest.NewServer(http.RedirectHandler(sink.URL, http.StatusFound))
	defer redirect.Close()
	release := make(chan struct{})
	slow := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { <-release }))
	defer slow.Close()
	defer close(release)
	hub := New(Config{HostID: "mac", Fleet: FleetConfig{Peers: []Peer{
		{ID: "redirects", base: redirect.URL, token: "x"}, {ID: "slow", base: slow.URL}}}})
	start := time.Now()
	s := hub.Fleet(context.Background(), start)
	if took := time.Since(start); took > 3500*time.Millisecond {
		t.Fatalf("one slow peer held the fleet for %v", took)
	}
	if leaked || s.Hosts[1].Reachability != "offline" || !strings.Contains(*s.Hosts[2].ErrorMessage, "timed out") {
		t.Fatalf("leaked=%v hosts=%+v", leaked, s.Hosts)
	}
}

func TestFleetFileRejectsUnsafePeers(t *testing.T) {
	dir := t.TempDir()
	for name, tc := range map[string]struct{ body, want string }{
		"open http":  {`{"peers":[{"id":"a","url":"http://192.0.2.10:9420"}]}`, "plain http"},
		"bad id":     {`{"peers":[{"id":"A b","url":"https://x.example"}]}`, "needs an id"},
		"twice":      {`{"peers":[{"id":"a","url":"https://x.example"},{"id":"a","url":"https://y.example"}]}`, "used twice"},
		"userinfo":   {`{"peers":[{"id":"a","url":"https://u:p@x.example"}]}`, "without credentials"},
		"no token":   {`{"peers":[{"id":"a","url":"https://x.example","tokenEnv":"FLEETHUD_UNSET"}]}`, "not set"},
		"typo field": {`{"peers":[{"id":"a","url":"https://x.example","token":"abc"}]}`, "unknown field"},
	} {
		_, err := LoadFleetConfig(writeFile(t, filepath.Join(dir, Slug(name)+".json"), tc.body))
		if err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Errorf("%s: got %v, want %q", name, err, tc.want)
		}
	}
	for _, ok := range []string{"http://127.0.0.1:9421", "http://100.64.0.9:9420", "http://box.tail1234.ts.net:9420", "https://x.example"} {
		if _, err := LoadFleetConfig(writeFile(t, filepath.Join(dir, "ok.json"), `{"peers":[{"id":"a","url":"`+ok+`"}]}`)); err != nil {
			t.Errorf("%s: %v", ok, err)
		}
	}
}

func TestEveryEndpointIsReadOnlyAndRejectsRebinding(t *testing.T) {
	h := New(Config{HostID: "mac", HostName: "mac"}).Handler()
	for _, path := range []string{"/v1/health", "/v1/host", "/v1/activity", "/v1/fleet"} {
		for _, tc := range []struct {
			method, host string
			want         int
		}{{"GET", "127.0.0.1:9420", 200}, {"GET", "mac.tail1234.ts.net", 200}, {"GET", "[::1]:9420", 200},
			{"GET", "mac:9420", 200}, {"GET", "mac.local", 200}, {"GET", "other", 421}, {"GET", "other.local", 421}, {"GET", "mac.lan", 421},
			{"GET", "evil.example:9420", 421}, {"POST", "127.0.0.1", 405}, {"DELETE", "127.0.0.1", 405}} {
			req := httptest.NewRequest(tc.method, path, nil)
			req.Host = tc.host
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != tc.want {
				t.Errorf("%s %s Host %s: got %d, want %d", tc.method, path, tc.host, rec.Code, tc.want)
			}
		}
	}
}

func TestOnePeerCannotSpoilTheSnapshot(t *testing.T) {
	now := time.Now()
	reply := map[string]string{
		"/v1/host": `{"id":"x","reachability":"online","unitsState":"??","cpuPercent":1e300,"memoryUsedGB":-4,"cpuHistory":[1e300],
			"gpus":[{"name":"g","utilPercent":1e300}],"backup":{"state":"perfect","lastSuccessAt":"9999-12-31T23:59:59Z"}}`,
		"/v1/activity": `{"quotas":[{"id":"claude-5h","provider":"claude","accountLabel":"Claude","usedPercent":1,"observedAt":"9999-01-01T00:00:00Z","resetsAt":"9999-01-01T00:00:00Z"}]}`,
	}
	peer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte(reply[r.URL.Path])) }))
	defer peer.Close()
	cfg := FleetConfig{Peers: []Peer{{ID: "odd", base: peer.URL}}}
	s := New(Config{HostID: "mac", Fleet: cfg}).Fleet(context.Background(), now)
	h := s.Hosts[1]
	if h.CPUPercent != 100 || h.CPUHistory[0] != 100 || h.GPUs[0].UtilPercent != 100 || h.MemoryUsedGB != 0 ||
		h.UnitsState != "unavailable" || h.Backup.State != "unknown" || h.Backup.LastSuccessAt != nil || len(s.Quotas) != 0 {
		t.Fatalf("not cleaned: %+v %+v", h, s.Quotas)
	}
	if _, err := json.Marshal(s); err != nil {
		t.Fatal(err)
	}

	reply["/v1/host"] = `{"id":"x","reachability":"excellent"}`
	if h := New(Config{HostID: "mac", Fleet: cfg}).Fleet(context.Background(), now).Hosts[1]; h.Reachability != "offline" {
		t.Fatalf("an unknown state must read as offline: %+v", h)
	}
}

func TestPlainHTTPStaysOnLoopbackOrTailnet(t *testing.T) {
	srv := httptest.NewUnstartedServer(http.NotFoundHandler())
	l, err := net.Listen("tcp", "0.0.0.0:0")
	if err != nil {
		t.Fatal(err)
	}
	srv.Listener.Close()
	srv.Listener = l
	srv.Start()
	defer srv.Close()
	port := strconv.Itoa(l.Addr().(*net.TCPAddr).Port)
	if conn, err := dialEncryptedOnly(context.Background(), "tcp", "127.0.0.1:"+port); err != nil {
		t.Fatal(err)
	} else {
		conn.Close()
	}
	addrs, _ := net.InterfaceAddrs()
	for _, a := range addrs {
		ip := a.(*net.IPNet).IP.To4()
		if ip == nil || ip.IsLoopback() || isTailnetIP(ip) {
			continue
		}
		if conn, err := dialEncryptedOnly(context.Background(), "tcp", net.JoinHostPort(ip.String(), port)); err == nil {
			conn.Close()
			t.Fatalf("sent plain http to %s", ip)
		}
	}
}

func TestGPUParsers(t *testing.T) {
	n := parseNvidiaSMI("NVIDIA RTX 4000 SFF Ada Generation, 71, 10240, 20475, 58\nTesla T4, [N/A], 0, 16384, 40\n")
	if len(n) != 1 || n[0].UtilPercent != 71 || n[0].MemoryUsedGB != 10 || n[0].TemperatureC != 58 {
		t.Fatalf("nvidia: %+v", n)
	}
	m := parseIORegGPU("  \"PerformanceStatistics\" = {\"Tiler Utilization %\"=3,\"Device Utilization %\"=45}\n  \"model\" = \"Apple M3 Max\"\n")
	if len(m) != 1 || m[0].UtilPercent != 45 || m[0].Name != "Apple M3 Max" {
		t.Fatalf("ioreg: %+v", m)
	}
	if parseIORegGPU("") != nil || parseNvidiaSMI("") != nil {
		t.Fatal("no GPU must mean no reading")
	}
}

func TestPushSendsPercentagesAndReportsRefusal(t *testing.T) {
	var got map[string]any
	status := http.StatusOK
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer t" || r.Method != http.MethodPost {
			t.Errorf("bad request: %s %v", r.Method, r.Header)
		}
		_ = json.NewDecoder(r.Body).Decode(&got)
		w.WriteHeader(status)
	}))
	defer srv.Close()
	c, p := New(Config{HostID: "mac"}), PushConfig{URL: srv.URL, HostID: "host_1", Token: "t"}
	if err := p.Validate(); err != nil {
		t.Fatal(err)
	}
	if err := c.PushOnce(context.Background(), p); err != nil || got["hostId"] != "host_1" || got["diskPercent"].(float64) <= 0 {
		t.Fatalf("push: %v %v", err, got)
	}
	status = http.StatusUnauthorized
	if err := c.PushOnce(context.Background(), p); err == nil || !strings.Contains(err.Error(), "401") {
		t.Fatalf("a refused push must say so: %v", err)
	}
	if (PushConfig{URL: "http://console.example", HostID: "a", Token: "b"}).Validate() == nil {
		t.Fatal("a token must not travel over plain http")
	}
}
