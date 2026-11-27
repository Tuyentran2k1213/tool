package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestServerOriginPolicy(t *testing.T) {
	for _, raw := range []string{"http://localhost:3000", "http://127.0.0.1:9000/", "https://studio.example", "http://[::1]:80"} {
		if _, err := serverOrigin(raw); err != nil {
			t.Errorf("valid %q: %v", raw, err)
		}
	}
	for _, raw := range []string{"http://example.com", "http://127.0.0.1.evil.test", "https://user:pass@x", "https://x/path", "https://x?token=x", "https://x#fragment", "file:///tmp"} {
		if _, err := serverOrigin(raw); err == nil {
			t.Errorf("accepted %q", raw)
		}
	}
}

func TestClaimSaveAndReadOnlyRequests(t *testing.T) {
	code := strings.Repeat("a", 32)
	token := strings.Repeat("b", 43)
	claims := 0
	var server *httptest.Server
	server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/device-agent/claim":
			claims++
			if r.Header.Get("Authorization") != "" {
				t.Error("token sent before claim")
			}
			var input map[string]string
			if err := json.NewDecoder(r.Body).Decode(&input); err != nil || input["code"] != code {
				t.Error("invalid claim")
			}
			json.NewEncoder(w).Encode(device{ID: "a", Name: "Workstation", Token: token})
		case "/api/device-agent/jobs":
			if r.Header.Get("Authorization") != "Bearer "+token {
				t.Error("missing device authorization")
			}
			json.NewEncoder(w).Encode(map[string]any{"jobs": []map[string]string{{"id": "j1", "accountName": "account"}}})
		default:
			w.WriteHeader(http.StatusUnauthorized)
		}
	}))
	defer server.Close()
	path := filepath.Join(t.TempDir(), "device.json")
	if _, err := pair(context.Background(), path, server.URL, code); err != nil {
		t.Fatal(err)
	}
	if _, err := pair(context.Background(), path, server.URL, code); err == nil || claims != 1 {
		t.Error("pairing overwritten")
	}
	d, err := loadState(path)
	if err != nil || d.Token != token || d.Server != server.URL {
		t.Fatalf("saved identity: %v", err)
	}
	api := newTransport(d.Server, d.Token)
	jobs, err := listJobs(context.Background(), api)
	if err != nil || len(jobs) != 1 || jobs[0].AccountName != "account" {
		t.Errorf("read jobs: %v", err)
	}
	if err := api.call(context.Background(), "POST", "heartbeat", nil, nil); !errors.Is(err, revoked) {
		t.Errorf("revocation %v", err)
	}
}

func TestRedirectAndFailedClaim(t *testing.T) {
	contacted := false
	foreign := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { contacted = true }))
	defer foreign.Close()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, foreign.URL, http.StatusTemporaryRedirect)
	}))
	defer server.Close()
	path := filepath.Join(t.TempDir(), "device.json")
	if _, err := pair(context.Background(), path, server.URL, strings.Repeat("a", 32)); err == nil {
		t.Error("followed redirect")
	}
	if contacted {
		t.Error("foreign origin received a request")
	}
	if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
		t.Error("wrote invalid state")
	}
}

func TestCleanTerminal(t *testing.T) {
	text := clean("Tiếng Việt\x1b[31m\r\u202E")
	if !strings.HasPrefix(text, "Tiếng Việt") || strings.ContainsAny(text, "\x1b\r\u202E") {
		t.Fatal("control bytes survived")
	}
}
