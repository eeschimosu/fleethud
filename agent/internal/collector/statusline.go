package collector

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type claudeWindow struct {
	UsedPercentage float64 `json:"used_percentage"`
	ResetsAt       int64   `json:"resets_at"`
}

// claudeStatus is the part of Claude Code's documented status line JSON that FleetHUD uses.
// https://code.claude.com/docs/en/statusline
type claudeStatus struct {
	SessionID   string `json:"session_id"`
	SessionName string `json:"session_name"`
	Model       struct {
		DisplayName string `json:"display_name"`
	} `json:"model"`
	Workspace struct {
		GitWorktree string `json:"git_worktree"`
		Repo        struct {
			Name string `json:"name"`
		} `json:"repo"`
	} `json:"workspace"`
	Worktree struct {
		Branch string `json:"branch"`
	} `json:"worktree"`
	PR *struct {
		Number int `json:"number"`
	} `json:"pr"`
	RateLimits struct {
		FiveHour *claudeWindow `json:"five_hour"`
		SevenDay *claudeWindow `json:"seven_day"`
	} `json:"rate_limits"`
}

// RecordClaudeStatus stores the quota windows and the session as a lane, and returns a short
// status line. It never stores the prompt, the transcript, or a file path.
func RecordClaudeStatus(raw []byte, dataDir, account string, now time.Time) (string, error) {
	var s claudeStatus
	if err := json.Unmarshal(raw, &s); err != nil {
		return "", fmt.Errorf("status line input is not JSON: %w", err)
	}
	parts := []string{}
	if s.Model.DisplayName != "" {
		parts = append(parts, s.Model.DisplayName)
	}
	for _, w := range []struct {
		win     *claudeWindow
		minutes int
		plan    string
	}{
		{s.RateLimits.FiveHour, 5 * 60, "5h rolling window"},
		{s.RateLimits.SevenDay, 7 * 24 * 60, "Weekly limit"},
	} {
		if w.win == nil || w.win.ResetsAt <= 0 {
			continue
		}
		q := newQuota("claude", account, w.plan, w.win.UsedPercentage, time.Unix(w.win.ResetsAt, 0), w.minutes, now)
		if err := writeJSONFile(filepath.Join(dataDir, "quotas", q.ID+".json"), q); err != nil {
			return "", err
		}
		parts = append(parts, fmt.Sprintf("%s %.0f%%", q.WindowLabel, q.UsedPercent))
	}

	if s.SessionID != "" {
		sum := sha256.Sum256([]byte(s.SessionID))
		lane := AgentLane{
			ID:           "claude-" + hex.EncodeToString(sum[:8]),
			Title:        s.SessionName,
			AgentName:    s.Model.DisplayName,
			Provider:     "claude",
			Repo:         s.Workspace.Repo.Name,
			Branch:       s.Worktree.Branch,
			PRCheckState: "none",
			UpdatedAt:    now.UTC().Truncate(time.Second),
			T3ThreadID:   os.Getenv("T3CODE_THREAD_ID"), // set when the session runs in T3 Code
		}
		if lane.Title == "" {
			lane.Title = "Claude Code session"
		}
		if lane.AgentName == "" {
			lane.AgentName = "Claude Code"
		}
		if lane.Branch == "" {
			lane.Branch = s.Workspace.GitWorktree
		}
		if s.PR != nil && s.PR.Number > 0 {
			lane.PRNumber = &s.PR.Number
		}
		if err := writeJSONFile(filepath.Join(dataDir, "lanes", lane.ID+".json"), lane); err != nil {
			return "", err
		}
		pruneOldLanes(filepath.Join(dataDir, "lanes"), now.Add(-2*laneForgetAfter))
	}
	return strings.Join(parts, " · "), nil
}

// writeJSONFile replaces the file in one step so the collector never reads half a write.
func writeJSONFile(path string, v any) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	raw, err := json.Marshal(v)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".tmp-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(raw); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

// pruneOldLanes only touches the claude-*.json files this package wrote.
func pruneOldLanes(dir string, before time.Time) {
	matches, _ := filepath.Glob(filepath.Join(dir, "claude-*.json"))
	for _, path := range matches {
		if info, err := os.Lstat(path); err == nil && info.Mode().IsRegular() && info.ModTime().Before(before) {
			_ = os.Remove(path)
		}
	}
}
