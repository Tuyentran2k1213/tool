package main

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestOpenClawLocalStorage(t *testing.T) {
	root := filepath.Join(t.TempDir(), "Công cụ")
	t.Setenv("KENH_TOOLS_DIR", root)
	dir, err := openClawDir()
	if err != nil || !strings.HasPrefix(dir, root+string(os.PathSeparator)) {
		t.Fatalf("storage %q: %v", dir, err)
	}
	cmd, err := installedOpenClaw(context.Background(), dir, "--version")
	if cmd != nil || err != nil {
		t.Fatal("unexpected local install")
	}
	entry := filepath.Join(dir, "node_modules", "openclaw", "openclaw.mjs")
	if err = os.MkdirAll(filepath.Dir(entry), 0700); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(entry, []byte("console.log(process.env.OPENCLAW_STATE_DIR)"), 0600); err != nil {
		t.Fatal(err)
	}
	cmd, err = cli(context.Background(), "openclaw", "--version")
	if err != nil {
		t.Fatal(err)
	}
	out, err := cmd.Output()
	if err != nil || strings.TrimSpace(string(out)) != filepath.Join(dir, "state") {
		t.Fatalf("unexpected local invocation %q: %v", out, err)
	}
	t.Setenv("KENH_TOOLS_DIR", "relative")
	if _, err := openClawDir(); err == nil {
		t.Fatal("accepted relative tool folder")
	}
}
