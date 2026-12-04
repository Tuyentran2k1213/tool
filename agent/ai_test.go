package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"
)

type aiTestTransport func(*http.Request) (*http.Response, error)

func (f aiTestTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestLoopbackAI(t *testing.T) {
	old := modelHTTP
	defer func() { modelHTTP = old }()
	for _, engine := range []string{"ollama", "lmstudio"} {
		t.Run(engine, func(t *testing.T) {
			modelHTTP = &http.Client{Transport: aiTestTransport(func(r *http.Request) (*http.Response, error) {
				expected := "http://127.0.0.1:11434/api/chat"
				reply := "{\"message\":{\"content\":\"ok\"}}"
				if engine == "lmstudio" {
					expected = "http://127.0.0.1:1234/v1/chat/completions"
					reply = "{\"choices\":[{\"message\":{\"content\":\"ok\"}}]}"
				}
				if r.URL.String() != expected || r.Header.Get("Authorization") != "" {
					t.Fatal("unexpected outbound request")
				}
				var body struct {
					Model    string
					Messages []struct{ Role, Content string }
				}
				if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Model != "fixture" || len(body.Messages) != 2 || body.Messages[1].Role != "user" {
					t.Fatal("wrong model payload")
				}
				return &http.Response{StatusCode: 200, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(reply))}, nil
			})}
			got, err := localCompletion(context.Background(), engine, "fixture", aiTask{System: "JSON only", Data: json.RawMessage("{}")})
			if err != nil || got != "ok" {
				t.Fatal(got, err)
			}
		})
	}
}

func TestAIAvailability(t *testing.T) {
	old := modelHTTP
	defer func() { modelHTTP = old }()
	for _, item := range []struct {
		engine, reply string
		ready         bool
	}{
		{"lmstudio", `{"data":[{"id":"fixture"}]}`, true}, {"lmstudio", "{}", false},
		{"ollama", `{"remote_model":"fixture","remote_host":"https://example.org"}`, false}, {"ollama", "{}", true},
	} {
		modelHTTP = &http.Client{Transport: aiTestTransport(func(r *http.Request) (*http.Response, error) {
			if r.URL.Hostname() != "127.0.0.1" {
				t.Fatal("nonlocal probe")
			}
			return &http.Response{StatusCode: 200, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(item.reply))}, nil
		})}
		if err := verifyLocalModel(context.Background(), item.engine, "fixture"); (err == nil) != item.ready {
			t.Fatal(item.engine, err)
		}
	}
}

func TestInstalledCodexTextOnly(t *testing.T) {
	if os.Getenv("KENH_TEST_CODEX") != "1" {
		t.Skip("opt-in authenticated CLI smoke")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 120*time.Second)
	defer cancel()
	result, err := codexCompletion(ctx, "default", aiTask{System: "Return exactly one JSON object with ok set to true. Do not use tools.", Data: json.RawMessage("{\"sample\":\"test\"}")})
	if err != nil {
		t.Fatal(err)
	}
	var decoded struct{ Ok bool }
	if json.Unmarshal([]byte(result), &decoded) != nil || !decoded.Ok {
		t.Fatal("wrong result from installed CLI")
	}
}

func TestHermesGateway(t *testing.T) {
	const token = "integration-test-key"
	t.Setenv("API_SERVER_KEY", token)
	tools := `{"platform":"api_server","data":[{"enabled":false}]}`
	result := `{"choices":[{"finish_reason":"stop","message":{"content":"{\"outro\":\"Chào nhé!\"}"}}]}`
	calls := 0
	gateway := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+token {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch r.URL.Path {
		case "/v1/models":
			io.WriteString(w, `{"data":[{"id":"hermes-agent"}]}`)
		case "/v1/toolsets":
			io.WriteString(w, tools)
		case "/v1/chat/completions":
			calls++
			var body struct {
				Model    string
				Messages []struct{ Role, Content string }
				Stream   bool
			}
			if json.NewDecoder(r.Body).Decode(&body) != nil || body.Model != "hermes-agent" || body.Stream || len(body.Messages) != 2 || body.Messages[0].Role != "system" || body.Messages[1].Content != "{}" || r.Header.Get("Idempotency-Key") != "job-1" {
				t.Error("bad Hermes request")
			}
			io.WriteString(w, result)
		default:
			t.Error("unexpected route")
			w.WriteHeader(404)
		}
	}))
	defer gateway.Close()
	address, _ := url.Parse(gateway.URL)
	t.Setenv("API_SERVER_PORT", address.Port())
	ctx := context.Background()
	job := aiTask{ID: "job-1", System: "editor", Data: json.RawMessage("{}")}
	if err := verifyLocalModel(ctx, hermesEngine, "hermes-agent"); err != nil {
		t.Fatal(err)
	}
	if err := verifyLocalModel(ctx, hermesEngine, "missing"); err == nil {
		t.Fatal("unknown alias accepted")
	}
	text, err := localCompletion(ctx, hermesEngine, "hermes-agent", job)
	if err != nil || text != `{"outro":"Chào nhé!"}` {
		t.Fatal(text, err)
	}
	result = `{"choices":[{"finish_reason":"length","message":{"content":"partial"}}]}`
	if _, err = localCompletion(ctx, hermesEngine, "hermes-agent", job); err == nil {
		t.Fatal("truncated answer accepted")
	}
	for _, profile := range []string{`{"platform":"api_server","data":[{"enabled":true}]}`, `{}`, `{"platform":"api_server","data":[{}]}`} {
		tools = profile
		if _, err = localCompletion(ctx, hermesEngine, "hermes-agent", job); err == nil {
			t.Fatal("unverified profile accepted")
		}
	}
	if calls != 2 {
		t.Fatal("source sent to unsafe profile")
	}
	t.Setenv("API_SERVER_KEY", "other-secret")
	if err := verifyLocalModel(ctx, hermesEngine, "hermes-agent"); err == nil || strings.Contains(err.Error(), "other-secret") || !strings.Contains(err.Error(), "401") {
		t.Fatal("bad auth handling", err)
	}
	t.Setenv("API_SERVER_PORT", "8642@example.org")
	if err := verifyLocalModel(ctx, hermesEngine, "hermes-agent"); err == nil {
		t.Fatal("invalid port accepted")
	}
	t.Setenv("API_SERVER_KEY", "")
	if err := verifyLocalModel(ctx, hermesEngine, "hermes-agent"); err == nil {
		t.Fatal("missing key accepted")
	}
}

func TestInstalledHermes(t *testing.T) {
	if os.Getenv("KENH_TEST_HERMES") != "1" {
		t.Skip("opt-in loopback Hermes gateway smoke")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	const model = "hermes-agent"
	if err := verifyLocalModel(ctx, hermesEngine, model); err != nil {
		t.Fatal(err)
	}
	text, err := localCompletion(ctx, hermesEngine, model, aiTask{System: "Biên tập văn bản. Trả một JSON gồm trường title, không gọi công cụ.", Data: json.RawMessage(`{"topic":"Đường đua ven biển"}`)})
	if err != nil {
		t.Fatal(err)
	}
	var result struct{ Title string }
	if json.Unmarshal([]byte(text), &result) != nil || strings.TrimSpace(result.Title) == "" {
		t.Fatal("missing editorial JSON")
	}
}
