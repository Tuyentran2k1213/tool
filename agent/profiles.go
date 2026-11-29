package main

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
)

type browserAccount struct{ ID, Name, Platform, URL, Key string }
type profileBinding struct {
	Account browserAccount
	Profile string
	Tag     string
}
type profileConfig map[string]profileBinding

var profileDir = regexp.MustCompile(`^(Default|Profile [1-9][0-9]*)$`)
var browserID = regexp.MustCompile(`^[a-zA-Z0-9-]{1,128}$`)
var accountPath = regexp.MustCompile(`^/[A-Za-z0-9_.@-]+/?$`)
var groupPath = regexp.MustCompile(`^/groups/[a-zA-Z0-9_.-]+/?$`)

func allowedDestination(a browserAccount) bool {
	u, err := url.Parse(a.URL)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Host != u.Hostname() || u.Fragment != "" || u.RawPath != "" || strings.Contains(u.Path, "..") || strings.Contains(u.Path, "\\") {
		return false
	}
	host := strings.TrimPrefix(strings.ToLower(u.Host), "www.")
	if host == "facebook.com" && (a.Platform == "facebook_page" || a.Platform == "facebook_profile") && u.Path == "/profile.php" {
		return regexp.MustCompile(`^id=[0-9]+$`).MatchString(u.RawQuery)
	}
	if u.RawQuery != "" || u.ForceQuery {
		return false
	}
	switch a.Platform {
	case "facebook_group":
		return host == "facebook.com" && groupPath.MatchString(u.Path)
	case "facebook_page", "facebook_profile":
		return host == "facebook.com" && accountPath.MatchString(u.Path) && !reservedPath(u.Path)
	case "x":
		return (host == "x.com" || host == "twitter.com") && accountPath.MatchString(u.Path) && !reservedPath(u.Path)
	case "threads":
		return (host == "threads.com" || host == "threads.net") && strings.HasPrefix(u.Path, "/@") && accountPath.MatchString(u.Path)
	case "tiktok":
		return host == "tiktok.com" && strings.HasPrefix(u.Path, "/@") && accountPath.MatchString(u.Path)
	case "youtube":
		return host == "youtube.com" && (regexp.MustCompile(`^/channel/[A-Za-z0-9_-]+/?$`).MatchString(u.Path) || (strings.HasPrefix(u.Path, "/@") && accountPath.MatchString(u.Path)))
	case "instagram":
		return host == "instagram.com" && accountPath.MatchString(u.Path) && !reservedPath(u.Path)
	case "reddit":
		return host == "reddit.com" && regexp.MustCompile(`^/r/[A-Za-z0-9_]+/?$`).MatchString(u.Path)
	case "bluesky":
		return host == "bsky.app" && regexp.MustCompile(`^/profile/[A-Za-z0-9.-]+/?$`).MatchString(u.Path)
	case "linkedin":
		return host == "linkedin.com" && regexp.MustCompile(`^/(company|in)/[A-Za-z0-9_-]+/?$`).MatchString(u.Path)
	}
	return false
}
func reservedPath(path string) bool {
	switch strings.ToLower(strings.Trim(path, "/")) {
	case "home", "feed", "groups", "me", "login", "signup", "settings", "messages", "search", "explore", "share", "sharer", "intent", "i", "pages", "notifications", "reels", "create", "accounts":
		return true
	}
	return false
}
func chromeRoot() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	switch runtime.GOOS {
	case "windows":
		base := os.Getenv("LOCALAPPDATA")
		if !filepath.IsAbs(base) {
			return "", errors.New("thiếu LocalAppData")
		}
		return filepath.Join(base, "Google", "Chrome", "User Data"), nil
	case "darwin":
		return filepath.Join(home, "Library", "Application Support", "Google", "Chrome"), nil
	default:
		base := os.Getenv("XDG_CONFIG_HOME")
		if !filepath.IsAbs(base) {
			base = filepath.Join(home, ".config")
		}
		return filepath.Join(base, "google-chrome"), nil
	}
}
func installedProfile(root, name string) bool {
	if !profileDir.MatchString(name) {
		return false
	}
	dir, err := os.Lstat(filepath.Join(root, name))
	if err != nil || !dir.IsDir() || dir.Mode()&os.ModeSymlink != 0 {
		return false
	}
	pref, err := os.Lstat(filepath.Join(root, name, "Preferences"))
	return err == nil && pref.Mode().IsRegular()
}

const profileMarker = ".kenh-studio-profile"

func profileTag(root, profile string, create bool) (string, error) {
	if !installedProfile(root, profile) {
		return "", errors.New("Chrome profile không tồn tại")
	}
	path := filepath.Join(root, profile, profileMarker)
	if info, err := os.Lstat(path); err == nil {
		if !info.Mode().IsRegular() || info.Size() != 32 {
			return "", errors.New("dấu nhận diện profile không hợp lệ")
		}
		raw, err := os.ReadFile(path)
		if err != nil {
			return "", err
		}
		if _, err = hex.DecodeString(string(raw)); err != nil {
			return "", err
		}
		return string(raw), nil
	} else if !create || !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", err
	}
	tag := hex.EncodeToString(raw[:])
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return "", err
	}
	_, err = f.WriteString(tag)
	ce := f.Close()
	if err != nil {
		return "", err
	}
	return tag, ce
}
func matchesProfile(root string, b profileBinding) bool {
	tag, err := profileTag(root, b.Profile, false)
	return err == nil && tag != "" && tag == b.Tag
}
func chromeBinary() (string, error) {
	var paths []string
	switch runtime.GOOS {
	case "windows":
		for _, key := range []string{"ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"} {
			if base := os.Getenv(key); filepath.IsAbs(base) {
				paths = append(paths, filepath.Join(base, "Google", "Chrome", "Application", "chrome.exe"))
			}
		}
	case "darwin":
		paths = []string{"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
	default:
		return exec.LookPath("google-chrome")
	}
	for _, p := range paths {
		if stat, err := os.Stat(p); err == nil && stat.Mode().IsRegular() {
			return p, nil
		}
	}
	return "", errors.New("chưa tìm thấy Google Chrome")
}
func readProfiles(dir string) (profileConfig, error) {
	config := profileConfig{}
	raw, err := os.ReadFile(filepath.Join(dir, "profiles.json"))
	if errors.Is(err, os.ErrNotExist) {
		return config, nil
	}
	if err != nil {
		return nil, err
	}
	if json.Unmarshal(raw, &config) != nil || config == nil {
		return nil, errors.New("profiles.json không hợp lệ")
	}
	used := map[string]bool{}
	for id, b := range config {
		if id != b.Account.ID || !browserID.MatchString(id) || !profileDir.MatchString(b.Profile) || used[b.Profile] || !allowedDestination(b.Account) || b.Account.Key == "" {
			return nil, errors.New("cấu hình profile trùng hoặc sai đích")
		}
		used[b.Profile] = true
	}
	return config, nil
}
func configureBrowser(ctx context.Context, api transport, dir string) error {
	var result struct{ Accounts []browserAccount }
	if err := api.call(ctx, "GET", "browser/accounts", nil, &result); err != nil {
		return err
	}
	root, err := chromeRoot()
	if err != nil {
		return err
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		return errors.New("mở Google Chrome, tạo profile rồi chạy lại")
	}
	var profiles []string
	for _, e := range entries {
		if installedProfile(root, e.Name()) {
			profiles = append(profiles, e.Name())
		}
	}
	if len(result.Accounts) == 0 || len(profiles) == 0 {
		return errors.New("cần ít nhất một kênh có URL được giao và một Chrome profile đã sử dụng")
	}
	sort.Strings(profiles)
	// Serialize changes made by two simultaneous setup sessions.
	lock := filepath.Join(dir, "profiles.setup")
	f, err := os.OpenFile(lock, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return errors.New("một phiên đang cấu hình profile; nếu phiên đã tắt hãy xóa profiles.setup")
	}
	f.Close()
	defer os.Remove(lock)
	config, err := readProfiles(dir)
	if err != nil {
		return err
	}
	reader := bufio.NewScanner(os.Stdin)
	choose := func(maximum int) (int, error) {
		if !reader.Scan() {
			return 0, errors.New("đã dừng")
		}
		n, err := strconv.Atoi(strings.TrimSpace(reader.Text()))
		if err != nil || n < 1 || n > maximum {
			return 0, errors.New("lựa chọn không hợp lệ")
		}
		return n - 1, nil
	}
	for i, a := range result.Accounts {
		fmt.Printf("%d. %s [%s] %s   %s\n", i+1, clean(a.Name), clean(a.Platform), clean(a.URL), clean(config[a.ID].Profile))
	}
	fmt.Print("Số tài khoản cần cấu hình: ")
	idx, err := choose(len(result.Accounts))
	if err != nil {
		return err
	}
	account := result.Accounts[idx]
	for i, p := range profiles {
		fmt.Printf("%d. %s\n", i+1, p)
	}
	fmt.Printf("%d. Tắt mở Chrome cho kênh này\n", len(profiles)+1)
	fmt.Print("So sánh thư mục cuối ở chrome://version → Profile Path. Chọn số: ")
	idx, err = choose(len(profiles) + 1)
	if err != nil {
		return err
	}
	if idx == len(profiles) {
		delete(config, account.ID)
	} else {
		if !allowedDestination(account) {
			return errors.New("URL chưa trỏ tới hồ sơ, Page hoặc nhóm của nền tảng được hỗ trợ")
		}
		for id, b := range config {
			if id != account.ID && b.Profile == profiles[idx] {
				return errors.New("profile đã gắn với một tài khoản khác trên thiết bị này")
			}
		}
		fmt.Printf("Xác nhận %s · %s → %s. Nhập YES: ", profiles[idx], clean(account.Name), clean(account.URL))
		if !reader.Scan() || strings.TrimSpace(reader.Text()) != "YES" {
			return errors.New("chưa lưu")
		}
		tag, err := profileTag(root, profiles[idx], true)
		if err != nil {
			return err
		}
		config[account.ID] = profileBinding{account, profiles[idx], tag}
	}
	tmp, err := os.CreateTemp(dir, "profiles-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	err = json.NewEncoder(tmp).Encode(config)
	closeErr := tmp.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if err = os.Rename(tmp.Name(), filepath.Join(dir, "profiles.json")); err == nil {
		fmt.Println("Đã lưu. Tiến trình run đọc cấu hình ở nhịp kế tiếp.")
	}
	return err
}
