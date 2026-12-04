package main

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

var versionNumber = regexp.MustCompile(`[0-9]+\.[0-9]+\.[0-9]+(?:[-+.][a-zA-Z0-9.-]+)?`)

// Installed commands and their state live with the paired binary by default.
func openClawDir() (string, error) {
	state, err := statePath()
	if err != nil {
		return "", err
	}
	dir := filepath.Dir(state)
	if root := os.Getenv("KENH_TOOLS_DIR"); root != "" {
		if !filepath.IsAbs(root) {
			return "", errors.New("KENH_TOOLS_DIR cần đường dẫn tuyệt đối")
		}
		return filepath.Join(root, "KenhStudio", filepath.Base(dir), "openclaw"), nil
	}
	return filepath.Join(dir, "tools", "openclaw"), nil
}

func installedOpenClaw(ctx context.Context, dir string, args ...string) (*exec.Cmd, error) {
	entry := filepath.Join(dir, "node_modules", "openclaw", "openclaw.mjs")
	if _, err := os.Stat(entry); err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, nil
		}
		return nil, err
	}
	cmd := exec.CommandContext(ctx, "node", append([]string{entry}, args...)...)
	state := filepath.Join(dir, "state")
	cmd.Env = append(os.Environ(), "OPENCLAW_HOME="+dir, "OPENCLAW_STATE_DIR="+state, "OPENCLAW_CONFIG_PATH="+filepath.Join(state, "openclaw.json"), "OPENCLAW_WORKSPACE_DIR="+filepath.Join(dir, "workspace"))
	return cmd, nil
}

// Load the actual executable or Node entry point. Never pass a draft or a job
// field through cmd.exe, PowerShell, or a POSIX shell.
func cli(ctx context.Context, name string, args ...string) (*exec.Cmd, error) {
	if name == "openclaw" {
		dir, err := openClawDir()
		if err != nil {
			return nil, err
		}
		if cmd, err := installedOpenClaw(ctx, dir, args...); cmd != nil || err != nil {
			return cmd, err
		}
	}
	if runtime.GOOS != "windows" {
		p, err := exec.LookPath(name)
		if err != nil {
			return nil, err
		}
		return exec.CommandContext(ctx, p, args...), nil
	}
	if p, err := exec.LookPath(name + ".exe"); err == nil {
		return exec.CommandContext(ctx, p, args...), nil
	}
	shim, err := exec.LookPath(name + ".cmd")
	if err != nil {
		return nil, err
	}
	node, err := exec.LookPath("node.exe")
	if err != nil {
		return nil, err
	}
	sub := map[string]string{"npm": "node_modules/npm/bin/npm-cli.js", "openclaw": "node_modules/openclaw/openclaw.mjs"}[name]
	if sub == "" {
		return nil, errors.New("CLI không được hỗ trợ")
	}
	for _, dir := range []string{filepath.Dir(shim), filepath.Dir(node)} {
		entry := filepath.Join(dir, filepath.FromSlash(sub))
		if s, err := os.Stat(entry); err == nil && s.Mode().IsRegular() {
			return exec.CommandContext(ctx, node, append([]string{entry}, args...)...), nil
		}
	}
	return nil, errors.New("không tìm thấy entry point trong thư mục cài npm")
}

func openClawVersion(parent context.Context) string {
	ctx, cancel := context.WithTimeout(parent, 5*time.Second)
	defer cancel()
	cmd, err := cli(ctx, "openclaw", "--version")
	if err != nil {
		return ""
	}
	data, err := cmd.Output()
	if err != nil {
		return ""
	}
	return versionNumber.FindString(string(data))
}

func confirm(note string) bool {
	fmt.Printf("%s\nNhập YES để tiếp tục: ", note)
	line, _ := bufio.NewReader(os.Stdin).ReadString('\n')
	return strings.TrimSpace(line) == "YES"
}

func nodeCompatible(ctx context.Context) bool {
	path, err := exec.LookPath("node")
	if err != nil {
		return false
	}
	b, err := exec.CommandContext(ctx, path, "--version").Output()
	if err != nil {
		return false
	}
	parts := strings.Split(strings.TrimPrefix(strings.TrimSpace(string(b)), "v"), ".")
	if len(parts) != 3 {
		return false
	}
	major, _ := strconv.Atoi(parts[0])
	minor, _ := strconv.Atoi(parts[1])
	return (major == 24 && minor >= 16) || (major == 26 && minor >= 1) || major > 26
}

func setupOpenClaw(ctx context.Context) error {
	if openClawVersion(ctx) == "" {
		if !nodeCompatible(ctx) {
			return errors.New("OpenClaw cần Node phù hợp. Xem https://docs.openclaw.ai/install/node rồi chạy setup-openclaw. Agent vẫn nhận lịch độc lập")
		}
		dir, err := openClawDir()
		if err != nil {
			return err
		}
		if !confirm("Cài OpenClaw bằng npm vào " + dir + " và mở bước cấu hình?") {
			return errors.New("đã bỏ qua cài OpenClaw")
		}
		if err := os.MkdirAll(dir, 0700); err != nil {
			return err
		}
		cmd, err := cli(ctx, "npm", "install", "--prefix", dir, "--cache", filepath.Join(dir, "npm-cache"), "--no-save", "openclaw@latest", "--allow-scripts=openclaw")
		if err != nil {
			return errors.New("cần npm trong PATH để cài OpenClaw")
		}
		cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
		if err := cmd.Run(); err != nil {
			return errors.New("cài OpenClaw chưa thành công; xem tài liệu cài chính thức")
		}
	} else if !confirm("Đã có OpenClaw. Mở trình cấu hình nhà cung cấp/mô hình trên máy này?") {
		return nil
	}
	cmd, err := cli(ctx, "openclaw", "onboard")
	if err != nil {
		return errors.New("hãy mở lại terminal để OpenClaw nhận PATH rồi chạy setup-openclaw")
	}
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	return cmd.Run()
}

func prepareDraft(parent context.Context, j job) error {
	if !confirm("Gửi nội dung bài này tới mô hình đã cấu hình trong OpenClaw để soạn bản nháp? Nhà cung cấp có thể tính phí.") {
		return nil
	}
	ctx, cancel := context.WithTimeout(parent, 2*time.Minute)
	defer cancel()
	prompt := "Biên tập bản nháp tiếng Việt cho " + j.Platform + ", định dạng " + j.Format +
		". Giữ đúng thông tin nguồn. Trả về nội dung để người dùng xem lại.\n\n" + j.Text
	cmd, err := cli(ctx, "openclaw", "infer", "model", "run", "--prompt", prompt)
	if err != nil {
		return errors.New("chưa tìm thấy OpenClaw. Chạy setup-openclaw trước")
	}
	var out bytes.Buffer
	cmd.Stdout = &out
	if err := cmd.Run(); err != nil {
		return errors.New("OpenClaw chưa tạo được bản nháp; kiểm tra cấu hình mô hình và lệnh openclaw infer model run trên máy")
	}
	fmt.Println("Bản nháp để xem lại:")
	for _, line := range strings.Split(out.String(), "\n") {
		fmt.Println(clean(line))
	}
	return nil
}
