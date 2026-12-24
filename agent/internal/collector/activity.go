package collector

import (
	"bytes"
	"encoding/json"
	"io"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

const (
	maxActivityFileBytes = 64 * 1024
	maxActivityFiles     = 128
	codexTailBytes       = 512 * 1024
	codexFilesToScan     = 6
	codexMaxAge          = 31 * 24 * time.Hour
	activityCacheTTL     = 15 * time.Second
	laneRunningWindow    = 10 * time.Minute
	laneForgetAfter      = 6 * time.Hour
	longestQuotaWindow   = 32 * 24 * time.Hour
)

var knownProviders = map[string]bool{"claude": true, "codex": true, "gemini": true, "other": true}

// Slug turns a label into a stable id: lower case letters, digits and single dashes.
func Slug(s string) string {
	var b strings.Builder
	dash := false
	for _, r := range strings.ToLower(s) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			dash = false
		} else if !dash && b.Len() > 0 {
			b.WriteByte('-')
			dash = true
		}
	}
	out := b.String()
	if len(out) > 64 {
		out = out[:64]
	}
	return strings.TrimSuffix(out, "-")
}

func clip(s string, max int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) > max {
		r = r[:max]
	}
	return string(r)
}

func windowLabel(minutes int) string {
	switch {
	case minutes%1440 == 0:
		return strconv.Itoa(minutes/1440) + "d"
	case minutes%60 == 0:
		return strconv.Itoa(minutes/60) + "h"
	default:
		return strconv.Itoa(minutes) + "m"
	}
}

// averageBurn is the mean use per hour since the window opened, not a forecast.
func averageBurn(used float64, resetsAt, at time.Time, windowMinutes int) float64 {
	opened := resetsAt.Add(-time.Duration(windowMinutes) * time.Minute)
	return round1(used / math.Max(0.25, at.Sub(opened).Hours()))
}

// newQuota builds one reading. Percentages above 100 (allowed upstream) are clamped for the meter.
func newQuota(provider, account, plan string, used float64, resetsAt time.Time, windowMinutes int, at time.Time) QuotaAccount {
	label := windowLabel(windowMinutes)
	used = math.Min(100, math.Max(0, used))
	return QuotaAccount{
		ID:            Slug(account + " " + label),
		Provider:      provider,
		AccountLabel:  account + " " + label, // both windows of one plan show side by side
		PlanName:      plan,
		WindowLabel:   label,
		UsedPercent:   round1(used),
		ResetsAt:      resetsAt.UTC().Truncate(time.Second),
		BurnRatePerHr: averageBurn(used, resetsAt, at, windowMinutes),
		ObservedAt:    at.UTC().Truncate(time.Second),
	}
}

// readJSONDir decodes every small *.json file in dir. A file may hold one object or an array.
func readJSONDir[T any](dir string) []T {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	var out []T
	seen := 0
	for _, e := range entries {
		if !e.Type().IsRegular() || !strings.HasSuffix(e.Name(), ".json") {
			continue
		}
		if seen++; seen > maxActivityFiles {
			break
		}
		f, err := os.Open(filepath.Join(dir, e.Name()))
		if err != nil {
			continue
		}
		raw, err := io.ReadAll(io.LimitReader(f, maxActivityFileBytes+1))
		f.Close()
		if err != nil || len(raw) > maxActivityFileBytes {
			continue
		}
		if raw = bytes.TrimSpace(raw); len(raw) > 0 && raw[0] == '[' {
			var many []T
			if json.Unmarshal(raw, &many) == nil {
				out = append(out, many...)
			}
			continue
		}
		var one T
		if json.Unmarshal(raw, &one) == nil {
			out = append(out, one)
		}
	}
	return out
}

// usableQuotas drops readings that can no longer be true: once a window has reset, the old
// percentage says nothing, so it disappears instead of lingering.
func usableQuotas(in []QuotaAccount, now time.Time) []QuotaAccount {
	newest := map[string]QuotaAccount{}
	for _, q := range in {
		q.ID = Slug(q.ID)
		q.AccountLabel = clip(q.AccountLabel, 48)
		if q.ID == "" || q.AccountLabel == "" || !q.ResetsAt.After(now) || q.ResetsAt.After(now.Add(longestQuotaWindow)) {
			continue
		}
		// A clock that runs ahead must not win over newer readings for good, and a year outside
		// 0 to 9999 cannot be written as JSON.
		if q.ObservedAt.After(now) {
			q.ObservedAt = now
		} else if q.ObservedAt.Before(now.Add(-longestQuotaWindow)) {
			q.ObservedAt = time.Time{}
		}
		q.BurnRatePerHr = clampTo(q.BurnRatePerHr, 1e4)
		if !knownProviders[q.Provider] {
			q.Provider = "other"
		}
		q.PlanName = clip(q.PlanName, 48)
		q.WindowLabel = clip(q.WindowLabel, 12)
		q.UsedPercent = round1(math.Min(100, math.Max(0, q.UsedPercent)))
		q.ResetsAt = q.ResetsAt.UTC().Truncate(time.Second)
		q.ObservedAt = q.ObservedAt.UTC().Truncate(time.Second)
		if prev, ok := newest[q.ID]; !ok || q.ObservedAt.After(prev.ObservedAt) {
			newest[q.ID] = q
		}
	}
	out := make([]QuotaAccount, 0, len(newest))
	for _, q := range newest {
		out = append(out, q)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

func usableLanes(in []AgentLane, hostID, hostName string, now time.Time) []AgentLane {
	out := []AgentLane{}
	for _, l := range in {
		age := now.Sub(l.UpdatedAt)
		if l.ID == "" || age > laneForgetAfter || age < -5*time.Minute {
			continue
		}
		l.HostID, l.HostName = hostID, hostName
		l.Title, l.Repo, l.Branch = clip(l.Title, 120), clip(l.Repo, 80), clip(l.Branch, 120)
		l.UpdatedAt = l.UpdatedAt.UTC().Truncate(time.Second)
		switch {
		case l.State == "blocked" || l.State == "waitingReview":
		case age <= laneRunningWindow:
			l.State = "running"
		default:
			l.State = "idle"
		}
		switch l.PRCheckState {
		case "passing", "running", "failing":
		default:
			l.PRCheckState = "none"
		}
		if !knownProviders[l.Provider] {
			l.Provider = "other"
		}
		out = append(out, l)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt.After(out[j].UpdatedAt) })
	return out
}

type codexWindow struct {
	UsedPercent   float64 `json:"used_percent"`
	WindowMinutes int     `json:"window_minutes"`
	ResetsAt      int64   `json:"resets_at"`
}

type codexLine struct {
	Timestamp time.Time `json:"timestamp"`
	Payload   struct {
		Type       string `json:"type"`
		RateLimits *struct {
			LimitID   string       `json:"limit_id"`
			Primary   *codexWindow `json:"primary"`
			Secondary *codexWindow `json:"secondary"`
		} `json:"rate_limits"`
	} `json:"payload"`
}

// readCodexQuotas finds the newest rate-limit event Codex CLI wrote to its own session logs.
// Only lines that hold a rate_limits object are parsed, and only the numbers are kept.
func readCodexQuotas(home, account string, now time.Time) []QuotaAccount {
	type candidate struct {
		path string
		mod  time.Time
	}
	var files []candidate
	_ = filepath.WalkDir(filepath.Join(home, "sessions"), func(path string, d fs.DirEntry, err error) error {
		if err != nil || !d.Type().IsRegular() || !strings.HasSuffix(path, ".jsonl") {
			return nil
		}
		if info, err := d.Info(); err == nil && now.Sub(info.ModTime()) < codexMaxAge {
			files = append(files, candidate{path, info.ModTime()})
		}
		return nil
	})
	sort.Slice(files, func(i, j int) bool { return files[i].mod.After(files[j].mod) })
	if len(files) > codexFilesToScan {
		files = files[:codexFilesToScan]
	}

	var best *codexLine
	for _, f := range files {
		if l := lastCodexRateLimit(f.path); l != nil && (best == nil || l.Timestamp.After(best.Timestamp)) {
			best = l
		}
	}
	if best == nil {
		return nil
	}
	var out []QuotaAccount
	for _, w := range []*codexWindow{best.Payload.RateLimits.Primary, best.Payload.RateLimits.Secondary} {
		if w != nil && w.ResetsAt > 0 && w.WindowMinutes > 0 {
			out = append(out, newQuota("codex", account, windowLabel(w.WindowMinutes)+" window",
				w.UsedPercent, time.Unix(w.ResetsAt, 0), w.WindowMinutes, best.Timestamp))
		}
	}
	return out
}

func lastCodexRateLimit(path string) *codexLine {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()
	if info, err := f.Stat(); err == nil && info.Size() > codexTailBytes {
		if _, err := f.Seek(-codexTailBytes, io.SeekEnd); err != nil {
			return nil
		}
	}
	raw, err := io.ReadAll(io.LimitReader(f, codexTailBytes))
	if err != nil {
		return nil
	}
	lines := bytes.Split(raw, []byte("\n"))
	for i := len(lines) - 1; i >= 0; i-- {
		if !bytes.Contains(lines[i], []byte(`"rate_limits":{`)) {
			continue
		}
		var l codexLine
		if json.Unmarshal(lines[i], &l) != nil || l.Payload.Type != "token_count" || l.Payload.RateLimits == nil {
			continue
		}
		if id := l.Payload.RateLimits.LimitID; id != "" && id != "codex" {
			continue // model-specific side limits
		}
		return &l
	}
	return nil
}

func expandHome(path string) string {
	if path == "~" || strings.HasPrefix(path, "~/") {
		if home, err := os.UserHomeDir(); err == nil {
			return filepath.Join(home, strings.TrimPrefix(path, "~"))
		}
	}
	return path
}

func (c *Collector) readActivity(now time.Time) Activity {
	c.activityMu.Lock()
	defer c.activityMu.Unlock()
	if c.activity != nil && now.Sub(c.activityAt) < activityCacheTTL {
		return *c.activity
	}
	var quotas []QuotaAccount
	var lanes []AgentLane
	if c.cfg.DataDir != "" {
		quotas = readJSONDir[QuotaAccount](filepath.Join(c.cfg.DataDir, "quotas"))
		lanes = readJSONDir[AgentLane](filepath.Join(c.cfg.DataDir, "lanes"))
	}
	for i, home := range c.cfg.Fleet.CodexHomes {
		account := "Codex"
		if i > 0 {
			account = "Codex " + strconv.Itoa(i+1)
		}
		quotas = append(quotas, readCodexQuotas(expandHome(home), account, now)...)
	}
	a := Activity{
		Quotas: usableQuotas(quotas, now),
		Lanes:  usableLanes(lanes, c.cfg.HostID, c.cfg.HostName, now),
	}
	c.activity, c.activityAt = &a, now
	return a
}
