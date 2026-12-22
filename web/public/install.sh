#!/usr/bin/env sh
# FleetHUD read-only host telemetry agent quick build/run helper.
# Read-only HTTP JSON only (GET /v1/health, GET /v1/host).
set -eu

echo "Building fleethud-agent from source (requires Go 1.24+)..."
go install github.com/eeschimosu/fleethud/agent/cmd/fleethud-agent@latest
echo "Run on localhost or your private Tailscale interface:"
echo "  fleethud-agent --listen 127.0.0.1:9420 --role \"Agent Runner\""
