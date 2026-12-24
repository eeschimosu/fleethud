package main

import (
	"bytes"
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"time"

	"github.com/eeschimosu/fleethud/agent/internal/collector"
)

// runClaudeStatusline is the command for Claude Code's "statusLine" setting. It must never break
// the user's prompt, so problems go to stderr and the exit code stays 0.
func runClaudeStatusline(args []string) {
	fs := flag.NewFlagSet("claude-statusline", flag.ExitOnError)
	dataDir := fs.String("data-dir", defaultDataDir(), "Where to write quotas/ and lanes/")
	account := fs.String("account", "Claude", "Label for this subscription, e.g. \"Claude Max A\"")
	fs.Usage = func() {
		fmt.Fprintln(fs.Output(), "Usage: fleethud-agent claude-statusline [flags] [-- your-existing-statusline-command args...]")
		fs.PrintDefaults()
	}
	_ = fs.Parse(args)

	raw, err := io.ReadAll(io.LimitReader(os.Stdin, 1<<20))
	if err != nil {
		fmt.Fprintln(os.Stderr, "fleethud:", err)
		return
	}
	line, err := collector.RecordClaudeStatus(raw, *dataDir, *account, time.Now())
	if err != nil {
		fmt.Fprintln(os.Stderr, "fleethud:", err)
	}
	if next := fs.Args(); len(next) > 0 {
		cmd := exec.Command(next[0], next[1:]...)
		cmd.Stdin, cmd.Stdout, cmd.Stderr = bytes.NewReader(raw), os.Stdout, os.Stderr
		if err := cmd.Run(); err != nil {
			fmt.Fprintln(os.Stderr, "fleethud:", err)
		}
		return
	}
	fmt.Println(line)
}
