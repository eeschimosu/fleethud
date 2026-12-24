#!/usr/bin/env bash
# Install the FleetHUD collector on machines you reach over SSH. The binary is built here and
# copied over, so the other machine needs no Go, no root and no open port.
#
#   scripts/ssh-install.sh gpu-01 build-02 you@192.0.2.7
#
# Each machine keeps listening on 127.0.0.1:9420 only. Read it through a tunnel:
#   ssh -fN -L 9421:127.0.0.1:9420 gpu-01
set -euo pipefail

if [ $# -eq 0 ] || [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then
  sed -n '2,9s/^# \{0,1\}//p' "$0"
  exit 0
fi
command -v go >/dev/null || { echo "Go 1.24 or later is needed on this machine: https://go.dev/dl" >&2; exit 1; }

agent_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../agent" && pwd)"
build_dir="$(mktemp -d)"
trap 'rm -r "$build_dir"' EXIT

for target in "$@"; do
  case "$target" in -*) echo "Not a host name: $target" >&2; exit 1 ;; esac
  read -r os arch < <(ssh "$target" 'uname -sm')
  case "$os" in Linux) goos=linux ;; Darwin) goos=darwin ;; *) echo "$target: $os is not supported" >&2; exit 1 ;; esac
  case "$arch" in x86_64 | amd64) goarch=amd64 ;; aarch64 | arm64) goarch=arm64 ;; *) echo "$target: $arch is not supported" >&2; exit 1 ;; esac

  binary="$build_dir/fleethud-agent-$goos-$goarch"
  if [ ! -f "$binary" ]; then
    (cd "$agent_dir" && CGO_ENABLED=0 GOOS=$goos GOARCH=$goarch go build -trimpath -ldflags "-s -w" -o "$binary" ./cmd/fleethud-agent)
  fi
  # Written next to the old binary and moved over it, so an update works while the old one runs.
  ssh "$target" 'mkdir -p ~/.local/bin && cat > ~/.local/bin/.fleethud-agent.new && chmod 755 ~/.local/bin/.fleethud-agent.new && mv ~/.local/bin/.fleethud-agent.new ~/.local/bin/fleethud-agent' < "$binary"

  ssh "$target" 'sh -s' <<'REMOTE'
set -eu
bin="$HOME/.local/bin/fleethud-agent"
if [ "$(uname -s)" = Darwin ]; then
  label=io.iglustar.fleethud-agent
  plist="$HOME/Library/LaunchAgents/$label.plist"
  mkdir -p "$HOME/Library/LaunchAgents"
  cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array><string>$bin</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict></plist>
PLIST
  launchctl bootout "user/$(id -u)/$label" 2>/dev/null || true
  launchctl bootstrap "user/$(id -u)" "$plist"
elif systemctl --user show-environment >/dev/null 2>&1; then
  mkdir -p "$HOME/.config/systemd/user"
  cat > "$HOME/.config/systemd/user/fleethud-agent.service" <<UNIT
[Unit]
Description=FleetHUD read-only collector

[Service]
ExecStart=%h/.local/bin/fleethud-agent
Restart=on-failure
NoNewPrivileges=true

[Install]
WantedBy=default.target
UNIT
  systemctl --user daemon-reload
  systemctl --user enable fleethud-agent.service
  systemctl --user restart fleethud-agent.service
  loginctl enable-linger "$(id -un)" 2>/dev/null ||
    echo "Note: ask an admin to run 'loginctl enable-linger $(id -un)' so it keeps running after you log out."
else
  echo "No user service manager here. Start it yourself: $bin"
  exit 0
fi
i=0
until curl -fsS http://127.0.0.1:9420/v1/health >/dev/null 2>&1; do
  i=$((i + 1))
  [ "$i" -lt 20 ] || { echo "The collector did not start." >&2; exit 1; }
  sleep 0.5
done
REMOTE
  echo "$target: collector installed ($goos/$goarch)"
done
