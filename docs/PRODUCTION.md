# Vận hành bản production

Giao diện và API cùng origin **https://tool.allinonecr7.com**. Trình duyệt gọi đường dẫn tương đối `/api/...`. Nginx chuyển trực tiếp sang cổng loopback 14317 của VPS. API và bộ phục vụ Vue đã build nằm trong cùng tiến trình Fastify. Các worker dùng SQLite và các module nội bộ trực tiếp trên server. `api.allinonecr7.com` chuyển hướng về host chính. Khi đăng ký OAuth, dùng callback `https://tool.allinonecr7.com/api/oauth/callback`. Webhook phải dùng host chính để tránh redirect.

## Lần đầu đăng nhập

1. Quản trị VPS xem **riêng trên terminal SSH của mình** tệp `/opt/kenh-studio/.env` có quyền 0600. Mã khởi tạo là giá trị của `APP_SECRET`. Giữ một bản trong kho mật khẩu riêng. Khóa này cũng bảo vệ vault của ứng dụng.
2. Mở domain chính qua HTTPS, điền mã khởi tạo một lần, đặt email và mật khẩu chủ workspace. Các thành viên tiếp theo dùng lời mời và mật khẩu riêng.
3. Vào **Kênh** để cấp quyền từng tài khoản. Vào **Tự động hóa** để chọn nguồn, model, đích và lịch. Chạy một lượt ở chế độ duyệt trước khi bật gửi API. [Quy trình mẫu](AUTOMATION.md) · [Quyền của từng nền tảng](PLATFORMS.md)

## Khi cập nhật code

Push thay đổi vào nhánh `main` của repository. GitHub Actions kiểm thử Go, backend, Vue, Chromium, build image Linux amd64 có worker media CPU và đẩy image lên GHCR. Job triển khai chỉ chạy sau khi cả bước kiểm thử và build thành công. VPS kéo image bằng digest SHA-256. Kiểm tra log trong tab **Actions → Build and deploy studio**. Có thể dùng **Run workflow** trên main để chạy lại. [Repository](https://github.com/Tuyentran2k1213/tool) · [Actions](https://github.com/Tuyentran2k1213/tool/actions)

VPS lưu cấu hình vận hành trong `/opt/kenh-studio`, image trong Docker, DB/media và model trong hai volume riêng của project `kenh-studio-prod`. Mỗi lần thay container có thể có khoảng gián đoạn ngắn trên domain của Studio. Giới hạn mặc định 1,75 CPU và 2.304 MiB RAM. Khi render nhiều video, theo dõi RAM và thời gian xử lý trước khi tăng công suất.

Các lệnh sau chạy trên VPS bằng tài khoản quản trị.

```sh
cd /opt/kenh-studio
export STUDIO_IMAGE="$(cat current-image)"
docker compose -p kenh-studio-prod -f compose.yaml ps
docker compose -p kenh-studio-prod -f compose.yaml logs --tail 60 studio
docker compose -p kenh-studio-prod -f compose.yaml exec -T studio node media-worker/cli.mjs status
curl -fsS https://tool.allinonecr7.com/health
```

## Model và dữ liệu

Upload từ trình duyệt chịu cả giới hạn 256 MiB của Studio và giới hạn request của gói Cloudflare. Chẳng hạn, Free/Pro giới hạn 100 MB. Video lớn hơn ngưỡng proxy có thể đưa vào quy trình bằng feed gốc được cấp quyền để server trực tiếp lấy tệp, trong giới hạn của worker. [Giới hạn upload Cloudflare](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/4xx-client-error/error-413/)

Lần đầu tạo volume model, chuẩn bị lần lượt từng model, chờ mỗi lệnh kết thúc. Các lệnh dùng chung volume và giới hạn tài nguyên của Studio. TTS dùng preset Hải Đăng, ASR dùng faster-whisper. Sau khi chuẩn bị, worker có thể xử lý media offline. Xem các bước kiểm tra mẫu và giấy phép trong [hướng dẫn media](MEDIA-WORKER.md).

```sh
cd /opt/kenh-studio
export STUDIO_IMAGE="$(cat current-image)"
for model in tts asr; do
  docker compose -p kenh-studio-prod -f compose.yaml exec -T studio \
    media-worker/.venv/bin/python media-worker/speech.py prepare "$model" || exit 1
done
docker compose -p kenh-studio-prod -f compose.yaml exec -T studio node media-worker/cli.mjs status
```

Sao lưu nhất quán SQLite và các tệp theo [hướng dẫn backup](BACKUP.md). Giữ khóa gốc ở vị trí tách biệt. Model công khai có thể chuẩn bị lại. Docker project này dùng volume riêng với các dịch vụ khác trên VPS.

## Khôi phục release

Trước khi kéo image, script kiểm tra ổ Docker còn ít nhất 6 GiB. Sau lần chuyển phiên bản thành công, script chỉ dọn digest Studio cũ đã vượt quá hai bản cần giữ. Các image của project khác nằm ngoài thao tác này.

Script lưu `current-image` và `previous-image` sau khi health check thành công. Nếu container mới không khỏe, script thử khởi động lại digest vừa chạy tốt. Khi cần quay lại thủ công, kiểm tra tính tương thích dữ liệu của phiên bản trước rồi chạy:

```sh
cd /opt/kenh-studio
test -s previous-image && export STUDIO_IMAGE="$(cat previous-image)" &&
  docker compose -p kenh-studio-prod -f compose.yaml up -d --no-build --pull never --wait studio &&
  printf '%s\n' "$STUDIO_IMAGE" > current-image
```

## Tái lập hạ tầng hoặc thay khóa

- Cài Docker Engine, Compose v2, Nginx, Certbot, curl và OpenSSH. Chọn cổng loopback 14317 khi còn trống. Tạo thư mục `/opt/kenh-studio` chỉ root đọc được. Chỉ chép bốn tệp **deploy/compose.yaml**, **deploy/release.sh**, **deploy/nginx-acme.conf** và **deploy/nginx.conf** vào đây, đặt quyền 0700 cho script. Với máy mới, dùng `umask 077` và tạo `.env` với một dòng `APP_SECRET` sinh từ `openssl rand -hex 48`. Khi phục hồi dữ liệu phải dùng khóa đã sao lưu.
- Trỏ hai bản ghi DNS về VPS. Tạo webroot `/var/www/kenh-studio-acme/.well-known/acme-challenge`. Cài cấu hình HTTP tạm từ `nginx-acme.conf` vào một site mới xếp sau các site hiện hữu. Chạy `nginx -t` rồi graceful reload. Dùng Certbot `certonly --webroot -w /var/www/kenh-studio-acme --cert-name kenh-studio -d tool.allinonecr7.com -d api.allinonecr7.com` với deploy hook `nginx -t && systemctl reload nginx`. Sau khi có chứng chỉ, cài cấu hình HTTPS từ `nginx.conf`, kiểm tra rồi reload. Cấu hình Cloudflare **Full (strict)** phù hợp chứng chỉ origin này. Để Cloudflare dùng chính sách mặc định cho API và phiên đăng nhập.
- Tạo một cặp khóa Ed25519 riêng cho CD. Trong `authorized_keys` của root, dòng public key có tiền tố chính xác `restrict,command="/opt/kenh-studio/release.sh"`. Khóa chỉ được gọi script với digest hợp lệ. Script cố định tên image và project Compose. SSH quản trị viên và khóa CD có mục đích khác nhau.
- Trong GitHub **Settings → Secrets and variables → Actions**, lưu private key vào secret `STUDIO_DEPLOY_KEY`. Secret `STUDIO_KNOWN_HOSTS` chứa IP và SSH host public key đã xác minh của VPS. Variable `STUDIO_HOST` là IP VPS. GitHub cấp token đọc GHCR ngắn hạn cho từng lượt deploy. `APP_SECRET` chỉ nằm trên VPS và trong bản sao riêng của quản trị viên.
- Khi thay file trong thư mục `deploy/`, đồng bộ **đúng file cấu hình** lên VPS bằng SSH quản trị và kiểm tra trước khi kích hoạt. Khóa CD hằng ngày không có quyền cập nhật cấu hình host. Với cài mới, kích hoạt workflow sau khi setup xong các bước trên.
