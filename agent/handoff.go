package main

import (
	"context"
	"errors"
	"fmt"
	"html/template"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

type handoffJob struct {
	ID, Text, Title, Format, MediaURL, ReplyTo string
	Account                                    browserAccount
}
type deskSheet struct {
	Job                           handoffJob
	Profile, File, External, Text string
}

const maxAsset = 256 << 20

var mediaExtensions = map[string]string{"video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm", "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "audio/mpeg": ".mp3", "audio/ogg": ".ogg", "audio/wav": ".wav", "audio/flac": ".flac", "audio/mp4": ".m4a", "audio/webm": ".webm"}
var sheet = template.Must(template.New("handoff").Parse(`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bài chờ đăng · {{.Job.Account.Name}}</title>
<style>body{max-width:44rem;margin:3rem auto;padding:1rem;font:17px/1.6 system-ui;color:#172d25}textarea,input{box-sizing:border-box;width:100%;padding:.7rem;font:inherit}button{margin:.55rem 0 1rem;padding:.55rem 1rem;cursor:pointer}h1{line-height:1.2}</style>
<h1>{{.Job.Title}}</h1><p><b>{{.Job.Account.Name}}</b> · {{.Profile}} · {{.Job.Format}}</p>
<p>Kiểm tra tên người đăng và đích trong Chrome trước khi bấm Đăng. <a href="{{.Job.Account.URL}}" target="_blank" rel="noreferrer">Mở lại đích đã gắn</a>.</p>
<label for="copy">Nội dung bài</label><textarea readonly rows="7" id="copy">{{.Text}}</textarea><button data-copy="copy">Sao chép nội dung</button>
{{if .File}}<div><label for="file">Tệp đã tải về máy. Chọn Ảnh/video trên nền tảng rồi dán đường dẫn này vào ô tên tệp.</label><input id="file" readonly value="{{.File}}"><button data-copy="file">Sao chép đường dẫn tệp</button></div>{{end}}
{{if .External}}<p><a href="{{.External}}" target="_blank" rel="noreferrer">Mở tệp từ nguồn</a> để tải và đính kèm.</p>{{end}}
{{if .Job.ReplyTo}}<p>ID bài cần trả lời: {{.Job.ReplyTo}}</p>{{end}}
<p role="status" id="status"></p><small>Sau khi nhìn thấy bài trên nền tảng, xác nhận kết quả trong Studio. Nếu bài đang chờ duyệt trong nhóm, kiểm tra trạng thái trước khi gửi lại.</small>
<script>document.querySelectorAll('[data-copy]').forEach(b=>b.onclick=async()=>{const f=document.getElementById(b.dataset.copy);try{await navigator.clipboard.writeText(f.value);document.getElementById('status').textContent='Đã sao chép.'}catch{f.focus();f.select();document.getElementById('status').textContent='Nhấn Ctrl+C hoặc Command+C để sao chép.'}})</script></html>`))

func sameAccount(a, b browserAccount) bool {
	return a.ID == b.ID && a.Platform == b.Platform && a.Key != "" && a.Key == b.Key && a.URL == b.URL
}

func saveAsset(ctx context.Context, api transport, dir, id string) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, api.server+"/api/device-agent/browser/media/"+id, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+api.token)
	client := *api.client
	client.Timeout = 10 * time.Minute
	res, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	ext := mediaExtensions[strings.Split(res.Header.Get("Content-Type"), ";")[0]]
	if res.StatusCode != 200 || ext == "" || res.ContentLength <= 0 || res.ContentLength > maxAsset {
		return "", errors.New("không tải được media đã cấp cho bài")
	}
	name := filepath.Join(dir, "media"+ext)
	f, err := os.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return "", err
	}
	n, err := io.Copy(f, io.LimitReader(res.Body, res.ContentLength+1))
	ce := f.Close()
	if err != nil || ce != nil || n != res.ContentLength {
		return "", errors.New("tệp đính kèm tải chưa đủ")
	}
	return name, nil
}
func webLink(raw string) bool {
	u, e := url.Parse(raw)
	return e == nil && u.Scheme == "https" && u.Hostname() != "" && u.User == nil
}
func editorURL(j handoffJob, body string) string {
	if (j.Format != "text" && j.Format != "link") || j.ReplyTo != "" {
		return j.Account.URL
	}
	var base string
	switch j.Account.Platform {
	case "x":
		base = "https://twitter.com/intent/tweet"
	case "bluesky":
		base = "https://bsky.app/intent/compose"
	default:
		return j.Account.URL
	}
	target := base + "?" + url.Values{"text": {body}}.Encode()
	// Keep Chromium command lines bounded, including on Windows.
	if len(target) > 8000 {
		return j.Account.URL
	}
	return target
}
func fileURL(path string) string {
	p := filepath.ToSlash(path)
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	return (&url.URL{Scheme: "file", Path: p}).String()
}

func launchChrome(bin string, args ...string) error {
	cmd := exec.Command(bin, args...)
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}
func prepareBrowser(ctx context.Context, api transport, dir, root, bin, id string, b profileBinding, launch func(string, ...string) error) error {
	if !browserID.MatchString(id) || !allowedDestination(b.Account) || !matchesProfile(root, b) {
		return errors.New("đích hoặc Chrome profile không còn hợp lệ")
	}
	var j handoffJob
	if err := api.call(ctx, "GET", "browser/item/"+id, nil, &j); err != nil {
		return err
	}
	if j.ID != id || !sameAccount(j.Account, b.Account) {
		return errors.New("dừng vì tài khoản hoặc URL không khớp bản gắn trên máy")
	}
	base := filepath.Join(dir, "handoffs")
	if err := os.MkdirAll(base, 0700); err != nil {
		return err
	}
	stage, err := os.MkdirTemp(base, id+"-")
	if err != nil {
		return err
	}
	keep := false
	defer func() {
		if !keep {
			os.RemoveAll(stage)
		}
	}()
	data := deskSheet{Job: j, Profile: b.Profile, Text: j.Text}
	if strings.HasPrefix(j.MediaURL, "local:") {
		data.File, err = saveAsset(ctx, api, stage, id)
		if err != nil {
			return err
		}
	} else if j.MediaURL != "" {
		if !webLink(j.MediaURL) {
			return errors.New("liên kết tệp không hợp lệ")
		}
		if j.Format == "link" {
			data.Text += "\n" + j.MediaURL
		} else {
			data.External = j.MediaURL
		}
	}
	page := filepath.Join(stage, "bai-dang.html")
	f, err := os.OpenFile(page, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	err = sheet.Execute(f, data)
	ce := f.Close()
	if err != nil {
		return err
	}
	if ce != nil {
		return ce
	}
	current, err := readProfiles(dir)
	if err != nil {
		return err
	}
	chosen := current[b.Account.ID]
	if chosen.Profile != b.Profile || !sameAccount(chosen.Account, b.Account) || !matchesProfile(root, b) {
		return errors.New("liên kết profile vừa thay đổi")
	}
	var receipt struct{ Open bool }
	if err = api.call(ctx, "POST", "browser/open/"+id, map[string]string{"accountId": b.Account.ID, "key": b.Account.Key}, &receipt); err != nil {
		// Preserve the first uncertain handoff for manual inspection after a lost response.
		marker := filepath.Join(base, "verify-"+id+".txt")
		if note, e := os.OpenFile(marker, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600); e == nil {
			_, e = note.WriteString(page)
			closeErr := note.Close()
			keep = e == nil && closeErr == nil
		}
		fmt.Fprintln(os.Stderr, "Kiểm tra lượt bàn giao trong Studio trước khi mở lại:", clean(marker))
		return err
	}
	if !receipt.Open {
		return nil
	}
	keep = true
	fmt.Printf("Bài đã bàn giao cho %s · %s · %s\n", clean(b.Account.Name), b.Profile, clean(page))
	return launch(bin, "--user-data-dir="+root, "--profile-directory="+b.Profile, "--new-window", editorURL(j, data.Text), fileURL(page))
}
func pollBrowser(ctx context.Context, api transport, dir string) error {
	bindings, err := readProfiles(dir)
	if err != nil || len(bindings) == 0 {
		return err
	}
	root, err := chromeRoot()
	if err != nil {
		return err
	}
	bin, err := chromeBinary()
	if err != nil {
		return err
	}
	for _, b := range bindings {
		if !matchesProfile(root, b) {
			fmt.Fprintln(os.Stderr, "Kiểm tra lại Chrome profile", clean(b.Profile))
			continue
		}
		var res struct {
			Account browserAccount
			Jobs    []job
		}
		if err = api.call(ctx, "GET", "browser/jobs/"+b.Account.ID, nil, &res); err != nil {
			if errors.Is(err, revoked) {
				return err
			}
			fmt.Fprintln(os.Stderr, err)
			continue
		}
		if !sameAccount(res.Account, b.Account) {
			fmt.Fprintln(os.Stderr, "Đích thay đổi, chạy configure-browser cho", clean(b.Account.Name))
			continue
		}
		for _, j := range res.Jobs {
			if err = prepareBrowser(ctx, api, dir, root, bin, j.ID, b, launchChrome); err != nil {
				fmt.Fprintln(os.Stderr, err)
			} else {
				break
			}
		}
	}
	return nil
}
