package collector

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestCollectorReadOnlyAndAuth(t *testing.T) {
	c := New(Config{
		HostID:      "worker-01",
		HostName:    "worker-01",
		Role:        "Agent Runner",
		BearerToken: "test-token-123",
	})
	handler := c.Handler()

	// Reject non-GET mutations
	postReq := httptest.NewRequest(http.MethodPost, "/v1/host", nil)
	postReq.Header.Set("Authorization", "Bearer test-token-123")
	postRec := httptest.NewRecorder()
	handler.ServeHTTP(postRec, postReq)
	if postRec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for POST, got %d", postRec.Code)
	}

	// Reject missing token
	unauthReq := httptest.NewRequest(http.MethodGet, "/v1/host", nil)
	unauthRec := httptest.NewRecorder()
	handler.ServeHTTP(unauthRec, unauthReq)
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without token, got %d", unauthRec.Code)
	}

	// Accept valid GET with token
	okReq := httptest.NewRequest(http.MethodGet, "/v1/host", nil)
	okReq.Header.Set("Authorization", "Bearer test-token-123")
	okRec := httptest.NewRecorder()
	handler.ServeHTTP(okRec, okReq)
	if okRec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", okRec.Code)
	}

	var host HostTelemetry
	if err := json.Unmarshal(okRec.Body.Bytes(), &host); err != nil {
		t.Fatalf("failed to decode host json: %v", err)
	}
	if host.ID != "worker-01" || host.Role != "Agent Runner" {
		t.Fatalf("unexpected host identity: %+v", host)
	}
	if host.UnitsState == "" {
		t.Fatalf("expected non-empty unitsState")
	}
	if host.LastSeenAt.Nanosecond() != 0 {
		t.Fatalf("expected whole-second timestamp for iOS 18 compatibility, got %v", host.LastSeenAt)
	}
	if host.DiskTotalGB <= 0 {
		t.Fatalf("expected positive diskTotalGB, got %f", host.DiskTotalGB)
	}
	if len(host.CPUHistory) < 2 {
		t.Fatalf("expected at least 2 sparkline points, got %d", len(host.CPUHistory))
	}
}

func TestBackupStatusClassification(t *testing.T) {
	dir := t.TempDir()
	statusPath := filepath.Join(dir, "backup.json")
	now := time.Date(2026, 12, 21, 14, 0, 0, 0, time.UTC)

	freshTime := now.Add(-2 * time.Hour)
	data, _ := json.Marshal(map[string]any{
		"target":        "restic-s3",
		"lastSuccessAt": freshTime.Format(time.RFC3339),
	})
	if err := os.WriteFile(statusPath, data, 0o600); err != nil {
		t.Fatal(err)
	}

	c := New(Config{
		HostID:           "node-1",
		BackupStatusFile: statusPath,
		StaleBackupAfter: 24 * time.Hour,
	})
	sample := c.Sample(now)
	if sample.Backup.State != "fresh" {
		t.Fatalf("expected fresh backup, got %s", sample.Backup.State)
	}

	// Stale backup (>24h)
	staleTime := now.Add(-36 * time.Hour)
	data, _ = json.Marshal(map[string]any{
		"target":        "restic-s3",
		"lastSuccessAt": staleTime.Format(time.RFC3339),
	})
	_ = os.WriteFile(statusPath, data, 0o600)

	sample = c.Sample(now)
	if sample.Backup.State != "stale" {
		t.Fatalf("expected stale backup, got %s", sample.Backup.State)
	}

	// Future timestamp (>5m ahead) must classify as unknown, not fresh
	futureTime := now.Add(2 * time.Hour)
	data, _ = json.Marshal(map[string]any{
		"target":        "restic-s3",
		"lastSuccessAt": futureTime.Format(time.RFC3339),
	})
	_ = os.WriteFile(statusPath, data, 0o600)

	sample = c.Sample(now)
	if sample.Backup.State != "unknown" {
		t.Fatalf("expected unknown backup for future timestamp, got %s", sample.Backup.State)
	}
}
