#!/usr/bin/env sh
# Build and install the FleetHUD collector from source. It only answers GET requests.
# https://github.com/eeschimosu/fleethud
set -eu

BIN_DIR="${FLEETHUD_BIN_DIR:-$HOME/.local/bin}"

if ! command -v go >/dev/null 2>&1; then
  echo "This script builds from source and needs Go 1.24 or later: https://go.dev/dl" >&2
  echo "No Go on this machine? Install over SSH from one that has it:" >&2
  echo "  https://github.com/eeschimosu/fleethud/blob/main/scripts/ssh-install.sh" >&2
  exit 1
fi

mkdir -p "$BIN_DIR"
echo "Building fleethud-agent into $BIN_DIR ..."
GOBIN="$BIN_DIR" CGO_ENABLED=0 go install github.com/eeschimosu/fleethud/agent/cmd/fleethud-agent@latest

case ":$PATH:" in
  *":$BIN_DIR:"*) echo "Done. Start it with: fleethud-agent" ;;
  *) echo "Done. $BIN_DIR is not on your PATH, so start it with: $BIN_DIR/fleethud-agent" ;;
esac
echo "Then read it at http://127.0.0.1:9420/v1/fleet"
