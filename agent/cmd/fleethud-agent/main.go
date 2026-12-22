package main

import (
	"context"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/eeschimosu/fleethud/agent/internal/collector"
)

func main() {
	listenAddr := flag.String("listen", "127.0.0.1:9420", "Address to bind read-only HTTP telemetry server (use Tailscale IP for private fleet access)")
	hostID := flag.String("host-id", "", "Stable host identifier (defaults to hostname)")
	role := flag.String("role", "Agent Runner", "Display role label (e.g. Primary Mac, Agent Runner, CI Runner)")
	backupFile := flag.String("backup-status-file", "", "Optional path to read-only JSON file reporting last backup status")
	flag.Parse()

	token := os.Getenv("FLEETHUD_AGENT_TOKEN")

	c := collector.New(collector.Config{
		HostID:           *hostID,
		Role:             *role,
		BackupStatusFile: *backupFile,
		BearerToken:      token,
	})

	srv := &http.Server{
		Addr:              *listenAddr,
		Handler:           c.Handler(),
		ReadHeaderTimeout: 3 * time.Second,
		WriteTimeout:      5 * time.Second,
		IdleTimeout:       30 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	go func() {
		log.Printf("fleethud-agent (read-only) listening on http://%s (GET /v1/health, GET /v1/host)", *listenAddr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("server error: %v", err)
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
}
