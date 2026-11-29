package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBrowserHandoffChecksProfileDestinationAndSingleLaunch(t *testing.T) {
	dir, root := t.TempDir(), t.TempDir()
	const name = "Profile 2"
	setupProfile := func() {
		if err := os.MkdirAll(filepath.Join(root, name), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(root, name, "Preferences"), []byte("{}"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	setupProfile()
	tag, err := profileTag(root, name, true)
	if err != nil {
		t.Fatal(err)
	}
	account := browserAccount{"accountA", "Nhóm game", "facebook_group", "https://www.facebook.com/groups/gaming", "snapshot"}
	b := profileBinding{account, name, tag}
	config := profileConfig{account.ID: b}
	save := func() {
		data, _ := json.Marshal(config)
		if err := os.WriteFile(filepath.Join(dir, "profiles.json"), data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	save()
	j := handoffJob{ID: "j1", Format: "video", Account: account, Title: "Bài thử", Text: "<script>alert('x')</script>", MediaURL: "local:asset"}
	claims, launches := 0, 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer test" {
			t.Error("missing device token")
		}
		switch r.URL.Path {
		case "/api/device-agent/browser/item/j1":
			json.NewEncoder(w).Encode(j)
		case "/api/device-agent/browser/media/j1":
			w.Header().Set("Content-Type", "video/mp4")
			w.Header().Set("Content-Length", "5")
			w.Write([]byte("media"))
		case "/api/device-agent/browser/open/j1":
			var p map[string]string
			json.NewDecoder(r.Body).Decode(&p)
			if r.Method != "POST" || p["accountId"] != account.ID || p["key"] != account.Key {
				t.Error("incorrect reservation")
			}
			claims++
			json.NewEncoder(w).Encode(map[string]bool{"open": claims == 1})
		default:
			t.Fatal("unexpected path")
		}
	}))
	defer server.Close()
	launch := func(bin string, args ...string) error {
		launches++
		if bin != "chrome" || len(args) != 5 || args[0] != "--user-data-dir="+root || args[1] != "--profile-directory="+name || args[3] != account.URL || !strings.HasPrefix(args[4], "file:///") {
			t.Errorf("unexpected browser args: %v", args)
		}
		files, _ := filepath.Glob(filepath.Join(dir, "handoffs", "*", "bai-dang.html"))
		if len(files) != 1 {
			t.Fatalf("sheets: %v", files)
		}
		buf, err := os.ReadFile(files[0])
		if err != nil || strings.Contains(string(buf), j.Text) || !strings.Contains(string(buf), "Nhóm game") {
			t.Error("sheet missing identity or unescaped draft")
		}
		media, err := os.ReadFile(filepath.Join(filepath.Dir(files[0]), "media.mp4"))
		if err != nil || string(media) != "media" {
			t.Error("missing staged media")
		}
		return nil
	}
	run := func() error {
		return prepareBrowser(context.Background(), newTransport(server.URL, "test"), dir, root, "chrome", "j1", b, launch)
	}
	for i := 0; i < 2; i++ {
		if err := run(); err != nil {
			t.Fatal(err)
		}
	}
	if launches != 1 {
		t.Fatal("duplicate launch")
	}
	j.Account.URL = "https://www.facebook.com/groups/other"
	if run() == nil {
		t.Fatal("opened changed target")
	}
	j.Account = account
	other := b
	other.Account.ID = "other"
	config["other"] = other
	save()
	if run() == nil {
		t.Fatal("accepted reused profile")
	}
	delete(config, "other")
	save()
	if err := os.Remove(filepath.Join(root, name, profileMarker)); err != nil {
		t.Fatal(err)
	}
	if _, err := profileTag(root, name, true); err != nil {
		t.Fatal(err)
	}
	if run() == nil || claims != 2 || launches != 1 {
		t.Fatal("recreated profile was accepted")
	}
}
func TestLostReservationResponseAndRestartDoNotLaunchTwice(t *testing.T) {
	dir, root := t.TempDir(), t.TempDir()
	const profile = "Default"
	if err := os.Mkdir(filepath.Join(root, profile), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, profile, "Preferences"), []byte("{}"), 0600); err != nil {
		t.Fatal(err)
	}
	tag, err := profileTag(root, profile, true)
	if err != nil {
		t.Fatal(err)
	}
	a := browserAccount{"a", "X", "x", "https://x.com/studio", "snapshot"}
	b := profileBinding{a, profile, tag}
	cfg, _ := json.Marshal(profileConfig{a.ID: b})
	if err := os.WriteFile(filepath.Join(dir, "profiles.json"), cfg, 0600); err != nil {
		t.Fatal(err)
	}
	reserved := false
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "/item/") {
			json.NewEncoder(w).Encode(handoffJob{ID: "job", Format: "text", Text: "Bài thử", Account: a})
			return
		}
		if !reserved {
			reserved = true
			w.Write([]byte("{"))
			return
		}
		json.NewEncoder(w).Encode(map[string]bool{"open": false})
	}))
	defer server.Close()
	run := func() error {
		return prepareBrowser(context.Background(), newTransport(server.URL, "token"), dir, root, "chrome", "job", b, func(string, ...string) error { t.Error("ambiguous handoff relaunched"); return nil })
	}
	if run() == nil {
		t.Fatal("lost reply treated as permission to launch")
	}
	if err := run(); err != nil {
		t.Fatal(err)
	}
	note, err := os.ReadFile(filepath.Join(dir, "handoffs", "verify-job.txt"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = os.Stat(string(note)); err != nil {
		t.Fatal("recovery sheet missing")
	}
}
func TestIntentUsesEscapedDraftAndRejectsOtherSites(t *testing.T) {
	a := browserAccount{Platform: "x", URL: "https://x.com/desk"}
	body := "Bài mới &x=1\n🎮"
	u, err := url.Parse(editorURL(handoffJob{Format: "text", Account: a}, body))
	if err != nil || u.Host != "twitter.com" || u.Query().Get("text") != body || u.Query().Has("x") {
		t.Fatal(u)
	}
	for _, bad := range []string{"https://x.com.evil.test/desk", "https://x.com@evil.test/desk", "https://x.com/home", "https://x.com/desk?next=x", "file:///tmp/a", "https://x.com:443/desk"} {
		a.URL = bad
		if allowedDestination(a) {
			t.Errorf("accepted %s", bad)
		}
	}
	a.Platform = "facebook_group"
	a.URL = "https://www.facebook.com/not-a-group"
	if allowedDestination(a) {
		t.Fatal("profile accepted as group")
	}
}
