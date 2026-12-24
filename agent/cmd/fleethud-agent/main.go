package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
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

// version is set at build time: -ldflags "-X main.version=0.3.0"
var version = "dev"

func defaultDataDir() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".fleethud")
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "claude-statusline" {
		runClaudeStatusline(os.Args[2:])
		return
	}
	listenAddr := flag.String("listen", "127.0.0.1:9420", "Address to bind read-only HTTP telemetry server (use Tailscale serve or --tls-cert/--tls-key for HTTPS)")
	hostID := flag.String("host-id", "", "Stable host identifier (defaults to hostname)")
	role := flag.String("role", "", "Display role label (e.g. Primary Mac, Agent Runner, CI Runner)")
	backupFile := flag.String("backup-status-file", "", "Optional path to read-only JSON file reporting last backup status")
	tlsCert := flag.String("tls-cert", "", "Optional path to TLS certificate PEM file to serve HTTPS")
	tlsKey := flag.String("tls-key", "", "Optional path to TLS private key PEM file to serve HTTPS")
	allowUnauth := flag.Bool("allow-unauthenticated", false, "Run without FLEETHUD_AGENT_TOKEN on a non-loopback address, or as a hub whose peers use tokens")
	fleetFile := flag.String("fleet-file", "", "Optional JSON file listing other fleethud-agents; GET /v1/fleet then returns the whole fleet")
	dataDir := flag.String("data-dir", defaultDataDir(), "Directory with quotas/*.json and lanes/*.json (written by the claude-statusline command or your own scripts)")
	pushURL := flag.String("push-url", "", "Optional FleetHUD Console ingest URL. Off by default; needs --push-host-id and FLEETHUD_PUSH_TOKEN")
	pushHostID := flag.String("push-host-id", "", "Host id shown in the Console, used with --push-url")
	checkConfig := flag.Bool("check", false, "Validate the flags and the fleet file, then exit")
	showVersion := flag.Bool("version", false, "Print the version and exit")
	flag.Parse()

	if *showVersion {
		fmt.Println(version)
		return
	}
	if flag.NArg() > 0 {
		log.Fatalf("unknown argument %q", flag.Arg(0))
	}

	token := strings.TrimSpace(os.Getenv("FLEETHUD_AGENT_TOKEN"))
	if token == "" && !isLoopbackListenAddr(*listenAddr) && !*allowUnauth {
		log.Fatalf("refusing to bind non-loopback address %q without FLEETHUD_AGENT_TOKEN (set FLEETHUD_AGENT_TOKEN or pass --allow-unauthenticated)", *listenAddr)
	}
	if (*tlsCert == "") != (*tlsKey == "") {
		log.Fatalf("both --tls-cert and --tls-key must be specified together")
	}

	var fleet collector.FleetConfig
	if *fleetFile != "" {
		var err error
		if fleet, err = collector.LoadFleetConfig(*fleetFile); err != nil {
			log.Fatalf("fleet file: %v", err)
		}
	}
	if token == "" && fleet.UsesTokens() && !*allowUnauth {
		log.Fatal("a peer in the fleet file needs a token, but this hub would hand its readings to anyone who can reach it (set FLEETHUD_AGENT_TOKEN or pass --allow-unauthenticated)")
	}
	if *hostID == "" {
		*hostID = fleet.ID
	}
	if *role == "" {
		*role = fleet.Role
	}
	push := collector.PushConfig{
		URL:      *pushURL,
		HostID:   *pushHostID,
		Token:    strings.TrimSpace(os.Getenv("FLEETHUD_PUSH_TOKEN")),
		Interval: time.Minute,
	}
	if push.URL != "" {
		if err := push.Validate(); err != nil {
			log.Fatal(err)
		}
	}

	c := collector.New(collector.Config{
		HostID:           *hostID,
		Role:             *role,
		BackupStatusFile: *backupFile,
		BearerToken:      token,
		DataDir:          *dataDir,
		Fleet:            fleet,
	})
	for _, p := range fleet.Peers {
		if p.ID == c.HostID() {
			log.Fatalf("fleet file: peer %q has the same id as this machine; rename it or pass --host-id", p.ID)
		}
	}
	if *checkConfig {
		fmt.Printf("ok: %s with %d peers\n", c.HostID(), len(fleet.Peers))
		return
	}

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

	if push.URL != "" {
		go c.Push(ctx, push, log.Printf)
	}

	go func() {
		scheme := "http"
		if *tlsCert != "" {
			scheme = "https"
		}
		log.Printf("fleethud-agent (read-only) listening on %s://%s (GET /v1/health, /v1/host, /v1/activity, /v1/fleet; %d peers)", scheme, *listenAddr, len(fleet.Peers))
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
