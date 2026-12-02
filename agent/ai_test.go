package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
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
