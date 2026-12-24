package collector

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"
)

// PushConfig sends this machine's own reading to a FleetHUD Cloud Console. It is off by default.
type PushConfig struct {
	URL      string
	HostID   string
	Token    string
	Interval time.Duration
}

func (p PushConfig) Validate() error {
	u, err := url.Parse(p.URL)
	if err != nil || u.Hostname() == "" || (u.Scheme != "https" && !(u.Scheme == "http" && isLoopbackHost(u.Hostname()))) {
		return fmt.Errorf("--push-url must be an https URL, got %q", p.URL)
	}
	if p.HostID == "" || p.Token == "" {
		return errors.New("--push-url also needs --push-host-id and the FLEETHUD_PUSH_TOKEN environment variable")
	}
	return nil
}

func percentOf(used, total float64) float64 {
	if total <= 0 {
		return 0
	}
	return round1(used / total * 100)
}

var pushClient = &http.Client{Timeout: 10 * time.Second, CheckRedirect: refuseRedirect}

// PushOnce posts one reading.
func (c *Collector) PushOnce(ctx context.Context, p PushConfig) error {
	h := c.cachedOrFreshSample(time.Now())
	body, err := json.Marshal(map[string]any{
		"hostId":           p.HostID,
		"reachability":     h.Reachability,
		"cpuPercent":       h.CPUPercent,
		"ramPercent":       percentOf(h.MemoryUsedGB, h.MemoryTotalGB),
		"diskPercent":      percentOf(h.DiskUsedGB, h.DiskTotalGB),
		"failedUnitsCount": len(h.FailedUnits),
		"backupState":      h.Backup.State,
	})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.URL, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+p.Token)
	res, err := pushClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	detail, _ := io.ReadAll(io.LimitReader(res.Body, 300))
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("console answered HTTP %d: %s", res.StatusCode, bytes.TrimSpace(detail))
	}
	return nil
}

// Push repeats PushOnce until ctx ends. It logs when the result changes, not on every tick.
func (c *Collector) Push(ctx context.Context, p PushConfig, logf func(string, ...any)) {
	ticker := time.NewTicker(p.Interval)
	defer ticker.Stop()
	last := ""
	for {
		state := "ok"
		if err := c.PushOnce(ctx, p); err != nil {
			state = err.Error()
		}
		if ctx.Err() != nil {
			return
		}
		if state != last {
			logf("push to console: %s", state)
			last = state
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
