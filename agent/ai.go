package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type aiTask struct {
	ID     string
	System string
	Data   json.RawMessage
}

const maxAIBytes = 96 * 1024
const agentPoll = 4 * time.Second

var modelName = regexp.MustCompile("^[a-zA-Z0-9_./:-]{1,128}$")
var modelHTTP = &http.Client{Transport: &http.Transport{Proxy: nil}, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}

const hermesEngine = "hermes"
const hermesPort = "8642"

func configureHermes(req *http.Request) error {
	key := strings.TrimSpace(os.Getenv("API_SERVER_KEY"))
	if key == "" || strings.ContainsAny(key, "\r\n") {
		return errors.New("Hermes cần API_SERVER_KEY trong môi trường của worker")
	}
	port := strings.TrimSpace(os.Getenv("API_SERVER_PORT"))
	if port == "" {
		port = hermesPort
	}
	number, err := strconv.ParseUint(port, 10, 16)
	if err != nil || number == 0 {
		return errors.New("API_SERVER_PORT của Hermes không hợp lệ")
	}
	req.URL.Host = "127.0.0.1:" + strconv.FormatUint(number, 10)
	req.Host = req.URL.Host
	req.Header.Set("Authorization", "Bearer "+key)
	return nil
}

// The editorial gateway receives untrusted posts and comments. Check its advertised
// toolsets before sending source text, even if readiness was cached between polls.
func verifyHermesEditorialProfile(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://127.0.0.1/v1/toolsets", nil)
	if err != nil {
		return err
	}
	if err = configureHermes(req); err != nil {
		return err
	}
	res, err := modelHTTP.Do(req)
	if err != nil {
		return errors.New("không kết nối được Hermes Gateway")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("Hermes /v1/toolsets trả HTTP %d; kiểm tra khóa và phiên bản gateway", res.StatusCode)
	}
	var profile struct {
		Platform string
		Data     []struct{ Enabled *bool }
	}
	if err = json.NewDecoder(io.LimitReader(res.Body, maxAIBytes)).Decode(&profile); err != nil || profile.Platform != "api_server" || profile.Data == nil {
		return errors.New("Hermes chưa cung cấp danh sách toolset hợp lệ")
	}
	for _, tool := range profile.Data {
		if tool.Enabled == nil || *tool.Enabled {
			return errors.New("chọn profile Hermes biên tập và tắt toolset của API server")
		}
	}
	return nil
}

func localCompletion(ctx context.Context, engine, model string, job aiTask) (string, error) {
	messages := []map[string]string{{"role": "system", "content": job.System}, {"role": "user", "content": string(job.Data)}}
	body := map[string]any{"model": model, "messages": messages, "stream": false}
	endpoint := "http://127.0.0.1:11434/api/chat"
	switch engine {
	case "ollama":
		body["format"] = "json"
		body["options"] = map[string]int{"num_predict": 4096}
	case "lmstudio", hermesEngine:
		endpoint = "http://127.0.0.1:1234/v1/chat/completions"
		body["max_tokens"] = 4096
	default:
		return "", errors.New("chế độ không hợp lệ")
	}
	encoded, err := json.Marshal(body)
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, "POST", endpoint, bytes.NewReader(encoded))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	if engine == hermesEngine {
		if err := verifyHermesEditorialProfile(ctx); err != nil {
			return "", err
		}
		if err := configureHermes(req); err != nil {
			return "", err
		}
		if job.ID != "" {
			req.Header.Set("Idempotency-Key", job.ID)
		}
	}
	res, err := modelHTTP.Do(req)
	if err != nil {
		return "", errors.New("không kết nối được model trên loopback")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return "", fmt.Errorf("dịch vụ model trả HTTP %d", res.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, maxAIBytes+1))
	if err != nil || len(raw) > maxAIBytes {
		return "", errors.New("phản hồi model quá lớn hoặc không đọc được")
	}
	var out struct {
		Message struct{ Content string }
		Choices []struct {
			Message      struct{ Content string }
			FinishReason string `json:"finish_reason"`
		}
	}
	if json.Unmarshal(raw, &out) != nil {
		return "", errors.New("model trả sai định dạng")
	}
	text := out.Message.Content
	if engine == "lmstudio" || engine == hermesEngine {
		if len(out.Choices) == 0 {
			return "", errors.New("model trả nội dung rỗng")
		}
		if engine == hermesEngine && out.Choices[0].FinishReason != "" && out.Choices[0].FinishReason != "stop" {
			return "", errors.New("Hermes chưa trả bản biên tập hoàn chỉnh")
		}
		text = out.Choices[0].Message.Content
	}
	if strings.TrimSpace(text) == "" {
		return "", errors.New("model trả nội dung rỗng")
	}
	return text, nil
}

func verifyLocalModel(ctx context.Context, engine, model string) error {
	if engine != "ollama" && engine != "lmstudio" && engine != hermesEngine {
		return nil
	}
	method, endpoint := "GET", "http://127.0.0.1:1234/v1/models"
	var data io.Reader
	if engine == "ollama" {
		method, endpoint = "POST", "http://127.0.0.1:11434/api/show"
		encoded, _ := json.Marshal(map[string]string{"model": model})
		data = bytes.NewReader(encoded)
	}
	req, err := http.NewRequestWithContext(ctx, method, endpoint, data)
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	if engine == hermesEngine {
		if err := configureHermes(req); err != nil {
			return err
		}
	}
	res, err := modelHTTP.Do(req)
	if err != nil {
		return errors.New("chưa kết nối được dịch vụ model cục bộ")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("dịch vụ model trả HTTP %d khi kiểm tra; kiểm tra khóa và gateway", res.StatusCode)
	}
	var info struct {
		Data        []struct{ ID string }
		RemoteModel string `json:"remote_model"`
		RemoteHost  string `json:"remote_host"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&info); err != nil {
		return errors.New("dịch vụ trả thông tin model không hợp lệ")
	}
	if engine == "lmstudio" || engine == hermesEngine {
		for _, m := range info.Data {
			if m.ID == model {
				if engine == hermesEngine {
					return verifyHermesEditorialProfile(ctx)
				}
				return nil
			}
		}
		return errors.New("tên model chưa có trong danh sách /v1/models")
	}
	if info.RemoteModel != "" || info.RemoteHost != "" {
		return errors.New("model này chạy từ xa; hãy chọn model Ollama cục bộ")
	}
	return nil
}

func assistedCompletion(ctx context.Context, job aiTask) (string, error) {
	dir, err := os.MkdirTemp("", "kenh-ai-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(dir)
	prompt := filepath.Join(dir, "prompt.txt")
	if err := os.WriteFile(prompt, []byte(job.System+"\n\n"+string(job.Data)), 0600); err != nil {
		return "", err
	}
	result := filepath.Join(dir, "answer.json")
	fmt.Printf("Mở %s và dùng ứng dụng AI của bạn. Lưu JSON trả lời vào %s trong 4 phút.\n", prompt, result)
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-tick.C:
			f, err := os.Open(result)
			if os.IsNotExist(err) {
				continue
			}
			if err != nil {
				return "", err
			}
			raw, err := io.ReadAll(io.LimitReader(f, maxAIBytes+1))
			f.Close()
			if err != nil || len(raw) > maxAIBytes {
				return "", errors.New("tệp kết quả quá lớn hoặc không đọc được")
			}
			if json.Valid(raw) {
				return string(raw), nil
			}
		}
	}
}

func aiWorker(ctx context.Context, api transport, args []string) error {
	if len(args) != 2 || !modelName.MatchString(args[1]) {
		return errors.New("cú pháp: ai ollama TÊN_MODEL | ai lmstudio TÊN_MODEL | ai hermes hermes-agent | ai codex default | ai assisted manual")
	}
	engine, model := args[0], args[1]
	if engine != "ollama" && engine != "lmstudio" && engine != hermesEngine && engine != "codex" && engine != "assisted" {
		return errors.New("chế độ AI không hợp lệ")
	}
	if engine == "ollama" && (strings.Contains(strings.ToLower(model), ":cloud") || strings.Contains(strings.ToLower(model), "-cloud")) {
		return errors.New("chọn model chạy cục bộ")
	}
	fmt.Println("Worker AI đang chờ tác vụ:", engine, model)
	tick := time.NewTicker(agentPoll)
	defer tick.Stop()
	var lastCheck time.Time
	for {
		if time.Since(lastCheck) > 30*time.Second {
			probeTimeout := 4 * time.Second
			if engine == hermesEngine {
				probeTimeout = 30 * time.Second
			}
			probe, cancel := context.WithTimeout(ctx, probeTimeout)
			err := verifyLocalModel(probe, engine, model)
			cancel()
			if err != nil {
				fmt.Fprintln(os.Stderr, err)
				select {
				case <-ctx.Done():
					return nil
				case <-tick.C:
					continue
				}
			}
			lastCheck = time.Now()
		}
		var next struct{ Job *aiTask }
		err := api.call(ctx, "POST", "ai/poll", map[string]string{"engine": engine, "model": model}, &next)
		if errors.Is(err, revoked) {
			return err
		}
		if err == nil && next.Job != nil {
			duration := 160 * time.Second
			if engine == "assisted" {
				duration = 4 * time.Minute
			}
			task, cancel := context.WithTimeout(ctx, duration)
			var text string
			if engine == "assisted" {
				text, err = assistedCompletion(task, *next.Job)
			} else if engine == "codex" {
				text, err = codexCompletion(task, model, *next.Job)
			} else {
				text, err = localCompletion(task, engine, model, *next.Job)
			}
			cancel()
			payload := map[string]any{"id": next.Job.ID, "failed": err != nil}
			if err == nil {
				payload["text"] = text
			} else {
				fmt.Fprintln(os.Stderr, err)
			}
			err = api.call(ctx, "POST", "ai/result", payload, nil)
		}
		if err != nil && ctx.Err() == nil {
			fmt.Fprintln(os.Stderr, err)
		}
		select {
		case <-ctx.Done():
			return nil
		case <-tick.C:
		}
	}
}
