package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"time"
	"unicode"
)

type device struct {
	Server string `json:"server"`
	Token  string `json:"token"`
	ID     string `json:"id"`
	Name   string `json:"name"`
}

type job struct {
	ID, AccountName, Platform, Format, Title, Text, MediaURL, ScheduledAt string
}

type transport struct {
	server, token string
	client        *http.Client
}

var revoked = errors.New("máy không còn quyền kết nối. Hãy ghép lại bằng mã mới")
var pairPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{32}$`)
var tokenPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

func serverOrigin(raw string) (string, error) {
	u, err := url.Parse(raw)
	if err != nil || u == nil || u.Hostname() == "" || u.User != nil || (u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.Fragment != "" || u.ForceQuery {
		return "", errors.New("URL máy chủ không hợp lệ")
	}
	host := strings.ToLower(u.Hostname())
	loopback := host == "localhost" || host == "127.0.0.1" || host == "::1"
	if u.Scheme != "https" && !(u.Scheme == "http" && loopback) {
		return "", errors.New("máy chủ từ xa cần HTTPS")
	}
	return u.Scheme + "://" + u.Host, nil
}

func newTransport(server, token string) transport {
	return transport{server, token, &http.Client{
		Timeout:       15 * time.Second,
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

func (api transport) call(ctx context.Context, method, route string, input, output any) error {
	var payload []byte
	var err error
	if input != nil {
		payload, err = json.Marshal(input)
		if err != nil {
			return err
		}
	}
	req, err := http.NewRequestWithContext(ctx, method, api.server+"/api/device-agent/"+route, bytes.NewReader(payload))
	if err != nil {
		return errors.New("địa chỉ máy chủ không hợp lệ")
	}
	req.Header.Set("Accept", "application/json")
	if input != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if api.token != "" {
		req.Header.Set("Authorization", "Bearer "+api.token)
	}
	res, err := api.client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return errors.New("không kết nối được máy chủ; kiểm tra mạng, URL và chứng chỉ TLS")
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusUnauthorized {
		if route == "claim" {
			return errors.New("mã ghép máy đã hết hạn, đã dùng hoặc không hợp lệ")
		}
		return revoked
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return fmt.Errorf("máy chủ trả về HTTP %d", res.StatusCode)
	}
	if output == nil {
		return nil
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 12<<20)).Decode(output); err != nil {
		return errors.New("phản hồi máy chủ không hợp lệ")
	}
	return nil
}

func clean(text string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) {
			return ' '
		}
		return r
	}, text)
}

func statePath() (string, error) {
	p, err := os.Executable()
	if err != nil {
		return "", err
	}
	return filepath.Join(filepath.Dir(p), "device.json"), nil
}

func loadState(path string) (device, error) {
	var d device
	b, err := os.ReadFile(path)
	if err != nil {
		return d, errors.New("chưa ghép máy. Hãy dùng lệnh ở mục Máy trạm")
	}
	if json.Unmarshal(b, &d) != nil || !tokenPattern.MatchString(d.Token) {
		return d, errors.New("thông tin ghép máy không hợp lệ")
	}
	d.Server, err = serverOrigin(d.Server)
	return d, err
}

// Reserve the local destination before redeeming a one-use code. Only publish
// the completed identity after the API response has been written and synced.
func pair(ctx context.Context, path, rawURL, code string) (device, error) {
	var d device
	server, err := serverOrigin(rawURL)
	if err != nil {
		return d, err
	}
	if !pairPattern.MatchString(code) {
		return d, errors.New("mã ghép máy không hợp lệ")
	}
	if _, err := os.Lstat(path); !errors.Is(err, os.ErrNotExist) {
		return d, errors.New("thư mục đã có thông tin ghép. Dùng lệnh run hoặc tạo lệnh ghép mới")
	}
	temp := path + ".pairing"
	file, err := os.OpenFile(temp, os.O_WRONLY|os.O_EXCL|os.O_CREATE, 0600)
	if err != nil {
		return d, errors.New("thư mục agent không ghi được hoặc đang được ghép")
	}
	defer os.Remove(temp)
	defer file.Close()
	if err := newTransport(server, "").call(ctx, "POST", "claim", map[string]string{"code": code}, &d); err != nil {
		return d, err
	}
	if !tokenPattern.MatchString(d.Token) || d.ID == "" {
		return d, errors.New("thông tin máy chủ trả về không hợp lệ")
	}
	d.Server = server
	if err = json.NewEncoder(file).Encode(d); err != nil {
		return d, err
	}
	if err = file.Sync(); err != nil {
		return d, err
	}
	if err = file.Close(); err != nil {
		return d, err
	}
	return d, os.Rename(temp, path)
}

func listJobs(ctx context.Context, api transport) ([]job, error) {
	var res struct{ Jobs []job }
	err := api.call(ctx, "GET", "jobs", nil, &res)
	return res.Jobs, err
}

func notice(j job) {
	fmt.Printf("• %s  %s · %s · %s · %s  [%s]\n", clean(j.ScheduledAt), clean(j.AccountName), clean(j.Platform), clean(j.Format), clean(j.Title), clean(j.ID))
}

func monitor(ctx context.Context, d device, dir string) error {
	fmt.Printf("Đang theo dõi %s · %s\nNhấn Ctrl+C để dừng. Gõ lệnh run để kết nối lại.\n", clean(d.Name), d.Server)
	api := newTransport(d.Server, d.Token)
	worker, stopWorker := context.WithCancel(ctx)
	ready := make(chan struct{}, 1)
	finished := make(chan struct{})
	go func() {
		defer close(finished)
		for {
			select {
			case <-worker.Done():
				return
			case <-ready:
				if err := pollBrowser(worker, api, dir); err != nil && worker.Err() == nil {
					fmt.Fprintln(os.Stderr, err)
				}
			}
		}
	}()
	defer func() { stopWorker(); <-finished }()
	seen := make(map[string]bool)
	var lastProbe time.Time
	var version string
	delay := 25 * time.Second
	for {
		if time.Since(lastProbe) > 10*time.Minute {
			version = openClawVersion(ctx)
			lastProbe = time.Now()
		}
		err := api.call(ctx, "POST", "heartbeat", map[string]string{"platform": runtime.GOOS, "openClawVersion": version}, nil)
		var jobs []job
		if err == nil {
			jobs, err = listJobs(ctx, api)
		}
		if ctx.Err() != nil {
			return nil
		}
		if errors.Is(err, revoked) {
			return err
		}
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			delay = min(2*delay, 5*time.Minute)
		} else {
			next := make(map[string]bool, len(jobs))
			for _, j := range jobs {
				if !seen[j.ID] {
					notice(j)
				}
				next[j.ID] = true
			}
			seen = next
			select {
			case ready <- struct{}{}:
			default:
			}
			delay = 25 * time.Second
		}
		timer := time.NewTimer(delay)
		select {
		case <-ctx.Done():
			timer.Stop()
			return nil
		case <-timer.C:
		}
	}
}

func run(ctx context.Context, argv []string) error {
	if len(argv) == 0 {
		return errors.New("lệnh: connect | run | jobs | show ID | prepare ID | configure-browser | setup-openclaw | ai ENGINE MODEL")
	}
	path, err := statePath()
	if err != nil {
		return err
	}
	switch argv[0] {
	case "connect":
		flags := flag.NewFlagSet("connect", flag.ContinueOnError)
		server := flags.String("server", "", "URL hệ thống")
		code := flags.String("code", "", "mã dùng một lần")
		setup := flags.Bool("setup-openclaw", false, "cài đặt OpenClaw có xác nhận")
		browser := flags.Bool("configure-browser", false, "gắn tài khoản với Chrome profile")
		if err := flags.Parse(argv[1:]); err != nil {
			return err
		}
		d, err := pair(ctx, path, *server, *code)
		if err != nil {
			return err
		}
		if *setup {
			if err := setupOpenClaw(ctx); err != nil {
				fmt.Fprintln(os.Stderr, err)
			}
		}
		if *browser {
			if err := configureBrowser(ctx, newTransport(d.Server, d.Token), filepath.Dir(path)); err != nil {
				fmt.Fprintln(os.Stderr, err)
			}
		}
		return monitor(ctx, d, filepath.Dir(path))
	case "setup-openclaw":
		return setupOpenClaw(ctx)
	}
	d, err := loadState(path)
	if err != nil {
		return err
	}
	if argv[0] == "configure-browser" {
		return configureBrowser(ctx, newTransport(d.Server, d.Token), filepath.Dir(path))
	}
	if argv[0] == "ai" {
		return aiWorker(ctx, newTransport(d.Server, d.Token), argv[1:])
	}
	if argv[0] == "run" {
		return monitor(ctx, d, filepath.Dir(path))
	}
	if argv[0] != "jobs" && argv[0] != "show" && argv[0] != "prepare" {
		return errors.New("lệnh không hợp lệ")
	}
	if argv[0] != "jobs" && len(argv) != 2 {
		return errors.New("cần chỉ định ID bài")
	}
	api := newTransport(d.Server, d.Token)
	if argv[0] == "jobs" {
		jobs, err := listJobs(ctx, api)
		if err != nil {
			return err
		}
		for _, j := range jobs {
			notice(j)
		}
		fmt.Printf("%d bài cần đăng thủ công.\n", len(jobs))
		return nil
	}
	if valid, _ := regexp.MatchString(`^[a-zA-Z0-9-]{1,128}$`, argv[1]); !valid {
		return errors.New("ID bài không hợp lệ")
	}
	var j job
	if err := api.call(ctx, "GET", "jobs/"+argv[1], nil, &j); err != nil {
		return err
	}
	notice(j)
	if argv[0] == "prepare" {
		return prepareDraft(ctx, j)
	}
	fmt.Printf("%s\n%s\n", clean(j.Text), clean(j.MediaURL))
	return nil
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	if err := run(ctx, os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
