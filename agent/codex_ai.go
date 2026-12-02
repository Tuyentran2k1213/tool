package main

import (
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// The operator selects the executable mode and model on this machine. Job content is stdin only.
func codexCompletion(ctx context.Context, model string, job aiTask) (string, error) {
	dir, err := os.MkdirTemp("", "kenh-codex-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(dir)
	output := filepath.Join(dir, "answer.txt")
	args := []string{"exec", "--strict-config", "--ephemeral", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check",
		"-c", "approval_policy=\"never\"", "-c", "default_permissions=\"kenh_text\"", "-c", "forced_login_method=\"chatgpt\"",
		"-c", "permissions.kenh_text.filesystem={ \":root\" = \"deny\" }", "-c", "permissions.kenh_text.network.enabled=false",
		"-c", "web_search=\"disabled\"", "-c", "mcp_servers={}", "-c", "project_doc_max_bytes=0",
	}
	for _, feature := range []string{"shell_tool", "unified_exec", "hooks", "apps", "plugins", "browser_use", "computer_use", "image_generation", "multi_agent", "multi_agent_v2", "memories"} {
		args = append(args, "--disable", feature)
	}
	if model != "default" {
		args = append(args, "--model", model)
	}
	args = append(args, "--output-last-message", output, "-")
	cmd := exec.CommandContext(ctx, "codex", args...)
	cmd.Dir = dir
	cmd.Stdin = strings.NewReader(job.System + "\n\n" + string(job.Data))
	cmd.Stdout = io.Discard
	cmd.Stderr = io.Discard
	for _, entry := range os.Environ() {
		key, _, _ := strings.Cut(entry, "=")
		if !strings.EqualFold(key, "OPENAI_API_KEY") && !strings.EqualFold(key, "CODEX_API_KEY") {
			cmd.Env = append(cmd.Env, entry)
		}
	}
	if err = cmd.Run(); err != nil {
		return "", errors.New("Codex CLI không hoàn tất. Kiểm tra codex login status, phiên bản CLI, model và hạn mức trên máy này")
	}
	f, err := os.Open(output)
	if err != nil {
		return "", errors.New("Codex không trả lời")
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxAIBytes+1))
	if err != nil || len(data) > maxAIBytes || len(data) == 0 {
		return "", errors.New("kết quả Codex không hợp lệ")
	}
	return string(data), nil
}
