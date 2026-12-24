package main

import (
	"context"
	"flag"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/eeschimosu/fleethud/agent/internal/collector"
)

func isLoopbackListenAddr(addr string) bool {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return false
	}
	h := strings.ToLower(strings.Trim(host, "[]"))
	if h == "localhost" {
		return true
	}
	ip := net.ParseIP(h)
	return ip != nil && ip.IsLoopback()
}

func main() {
	listenAddr := flag.String("listen", "127.0.0.1:9420", "Address to bind read-only HTTP telemetry server (use Tailscale serve or --tls-cert/--tls-key for HTTPS)")
	hostID := flag.String("host-id", "", "Stable host identifier (defaults to hostname)")
	role := flag.String("role", "Agent Runner", "Display role label (e.g. Primary Mac, Agent Runner, CI Runner)")
	backupFile := flag.String("backup-status-file", "", "Optional path to read-only JSON file reporting last backup status")
	tlsCert := flag.String("tls-cert", "", "Optional path to TLS certificate PEM file to serve HTTPS")
	tlsKey := flag.String("tls-key", "", "Optional path to TLS private key PEM file to serve HTTPS")
	allowUnauth := flag.Bool("allow-unauthenticated", false, "Explicitly permit binding a non-loopback address without FLEETHUD_AGENT_TOKEN")
	flag.Parse()

	token := strings.TrimSpace(os.Getenv("FLEETHUD_AGENT_TOKEN"))
	if token == "" && !isLoopbackListenAddr(*listenAddr) && !*allowUnauth {
		log.Fatalf("refusing to bind non-loopback address %q without FLEETHUD_AGENT_TOKEN (set FLEETHUD_AGENT_TOKEN or pass --allow-unauthenticated)", *listenAddr)
	}
	if (*tlsCert == "") != (*tlsKey == "") {
		log.Fatalf("both --tls-cert and --tls-key must be specified together")
	}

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
		ReadTimeout:       3 * time.Second,
		WriteTimeout:      5 * time.Second,
		IdleTimeout:       30 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	go func() {
		scheme := "http"
		if *tlsCert != "" {
			scheme = "https"
		}
		log.Printf("fleethud-agent (read-only) listening on %s://%s (GET /v1/health, GET /v1/host)", scheme, *listenAddr)
		var err error
		if *tlsCert != "" {
			err = srv.ListenAndServeTLS(*tlsCert, *tlsKey)
		} else {
			err = srv.ListenAndServe()
		}
		if err != nil && err != http.ErrServerClosed {
			log.Fatalf("server error: %v", err)
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
}
