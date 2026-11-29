# Kênh Studio

Ứng dụng tự host để nhiều người chuẩn bị nội dung, quản lý nhiều tài khoản trên một nền tảng và xếp lịch theo từng đích đăng. Giao diện tiếng Việt dùng Vue 3/TypeScript. Backend Fastify lưu dữ liệu trong SQLite. Agent Go chạy trên máy trạm khi cần giao bài cho người vận hành.

## Chạy lần đầu

Cài Node.js 22.19 trở lên trong nhánh 22 LTS hoặc Node 24 LTS, npm, và Go 1.22 trở lên để build agent. Mở terminal ở thư mục chứa `package.json` này.

```sh
npm ci
npm ci --prefix frontend
npm run init
npm run build
npm start
```

Mở **http://127.0.0.1:4317** trên cùng máy. Mở tệp `.env` bằng trình soạn thảo, lấy giá trị `APP_SECRET` cho màn hình khởi tạo, rồi đặt tên nhóm, email và mật khẩu cá nhân. Các lần đăng nhập sau dùng email và mật khẩu riêng của từng thành viên. `npm run init` giữ nguyên khóa đã có. Nếu chỉ chạy giao diện và API trên máy phát triển, có thể dùng `npm run build:web`; phần ghép thiết bị cần `npm run build:agent`.

## Tự động lấy nguồn và chuyển ngữ

Để thiết lập một lần, mở **Hướng dẫn bắt đầu → Từ nguồn đến hàng chờ từng tài khoản** trong Studio. Hướng dẫn có ảnh của năm bước, ví dụ lấy tin mới, ví dụ xếp hạng bài nổi và hai chế độ duyệt. [Hướng dẫn trên Studio](https://tool.allinonecr7.com/#guide) · [Ví dụ cấu hình kèm ảnh](docs/AUTOMATION.md#từ-nguồn-đến-hàng-chờ-từng-tài-khoản)

Mở **Kế hoạch nội dung** để lọc bản nháp theo chủ đề, đề xuất lịch 7 ngày và duyệt dần hoặc duyệt nhiều bài. [Thiết lập kế hoạch và nguồn xu hướng](docs/PLANNER.md)

Mở **Theo dõi** để chọn nhiều nguồn và nhận bài mới vào một hộp tin. [Thiết lập nguồn, webhook và quy trình khi có bài mới](docs/WATCH.md)

Mở **Tự động hóa** để theo dõi nguồn, xếp hạng bài, viết bản tiếng Việt theo từng tài khoản, dựng phụ đề và giọng Hải Đăng, rồi duyệt hoặc tự động lên lịch. [Hai ví dụ cấu hình và chi phí AI](docs/AUTOMATION.md) · [Các nguồn và mẫu feed video](docs/SOURCES.md)

## Một lượt vận hành từ đầu đến cuối

1. Trong **Kênh**, tạo một tài khoản cho từng Page, channel, hồ sơ hoặc nhóm cần quản lý. Ví dụ đặt tên hai đích là “Facebook · Trang A” và “Facebook · Trang B”. Nhập ID đích đúng như cổng nhà phát triển hiển thị. Có thể dùng cùng nền tảng nhiều lần.
2. Trong cấu hình nền tảng của nhóm, nhập khóa ứng dụng. Mỗi tài khoản có trường riêng cho bot token, access token và ID. Với Facebook Page, Threads, X và YouTube, đăng ký callback `https://ten-mien-cua-ban/api/oauth/callback`, lưu `clientId`, `clientSecret`, sau đó kết nối trên chính tài khoản cần cấp quyền. Kiểm tra quyền, gói API, hạn mức và phê duyệt ứng dụng theo hướng dẫn từng kênh. [Các nền tảng](docs/PLATFORMS.md)
3. Tạo **mẫu nội dung**, ví dụ `{body}\n\nTheo dõi {account} để xem phần tiếp theo.` (xuống dòng thực trong ô nhập). Có thể chọn mẫu mặc định cho một nền tảng, hoặc mẫu riêng trên từng kênh. Nội dung ghi riêng cho một đích trong trình soạn có ưu tiên cao nhất. Lịch đã lưu giữ nội dung đã kết xuất tại thời điểm xếp lịch.
4. Soạn bài, nhập nguồn TXT/CSV/JSON hoặc tải tệp. Nhập theo lịch đưa nội dung vào thư viện bản nháp để biên tập. Liên kết nguồn được giữ lại để kiểm tra. Có thể nạp 11 bài một lần hoặc cho nguồn lần lượt đưa từng bài vào thư viện. [Ví dụ tệp và cách nhập](docs/INTAKE.md)
5. Chọn từng tài khoản, định dạng, cách gửi, nội dung, tệp hoặc URL media phù hợp. Gửi YouTube dùng video đã tải lên máy chủ. Các adapter yêu cầu ảnh/video từ URL công khai sẽ chỉ rõ trong danh mục. Mỗi tệp tải lên tối đa 256 MiB, tổng dung lượng media mỗi nhóm tối đa 4 GiB.
6. Lưu nháp hoặc chọn ngày giờ. Giờ nhập theo múi giờ trình duyệt, máy chủ lưu UTC. Lịch lặp tạo một chuỗi hữu hạn gồm các bản nội dung tại những ngày đã chọn, tối đa 52 lần. Mỗi lần tạo là một bài có thể sửa và hủy riêng. Để xếp nhiều bài khác nhau, lưu từng bản nháp với đúng một đích rồi mở **Kho bài viết → Hàng chờ theo tài khoản**. Quản trị viên lưu ngày trong tuần và giờ Việt Nam cho từng tài khoản. Người biên tập đánh dấu tối đa 30 bản nháp theo thứ tự muốn đăng rồi chọn **Xếp các bài đã chọn**. Studio bỏ qua giờ đã có bài trên tài khoản đó. Thay đổi khung giờ áp dụng cho các lần xếp tiếp theo. Chu kỳ theo ngày dùng khoảng cách 24 giờ, phù hợp giờ Việt Nam; với múi giờ có DST hãy kiểm tra giờ địa phương lúc đổi mùa.
7. Chế độ **API** gửi thật khi đến hạn. Chế độ **thủ công** đưa bài vào danh sách cần hoàn tất. Sau khi người dùng tìm thấy bài đã đăng trên nền tảng, xác nhận trên hệ thống. Khi phản hồi từ nền tảng không xác định, hàng đợi yêu cầu kiểm tra trước khi kết luận. Khi danh tính tài khoản thay đổi, hãy kiểm tra đích rồi lưu lại lịch.
8. Ở mục thành viên, tạo lời mời cho đúng email và gửi liên kết riêng cho người nhận. Người đã có tài khoản đăng nhập để nhận lời mời. Người mới đặt mật khẩu riêng. Chủ nhóm/quản trị viên cấu hình tích hợp; biên tập viên soạn, sửa và xếp lịch trên các kênh trong nhóm. Tạo workspace riêng cho khách hàng cần tách dữ liệu.
9. Ghép máy trạm từ màn hình thiết bị, chọn các tài khoản được giao, rồi sao chép lệnh đúng hệ điều hành sang máy đó. Bảng điều khiển hiển thị liên lạc gần nhất. Máy mất mạng, ứng dụng dừng và máy tắt đều có thể hiện ngoại tuyến. [Ghép máy và bật OpenClaw](docs/AGENT.md)
10. Với Telegram, cấu hình chat ID, lệnh kích hoạt, nội dung trả lời, bot token và webhook secret. Trên tên miền HTTPS chọn đăng ký webhook. Mỗi bot Telegram chỉ có một webhook đang hoạt động; đăng ký lại sẽ chuyển webhook của bot sang địa chỉ mới. Bình luận/trả lời trên các nền tảng khác được xếp theo từng mục đích có ID đích và adapter hỗ trợ. [Webhook và quyền](docs/PLATFORMS.md)

## Triển khai lên VPS

Bản production tại [tool.allinonecr7.com](https://tool.allinonecr7.com) dùng image từ GitHub Actions. Xem [đăng nhập lần đầu, CI/CD và vận hành](docs/PRODUCTION.md).

Một instance ứng dụng phục vụ cả file Vue đã build, HTTP API và worker. Hàng đợi, quyền, phiên, cấu hình và lịch sử trạng thái được lưu bền vững. Dùng ổ đĩa cục bộ bền vững cho SQLite và media. Đặt reverse proxy HTTPS trước server và chuyển nguyên header `Host`. URL gốc phải trùng cấu hình từ trình duyệt, OAuth và máy trạm.

**Chạy native sau khi cài dependencies và build** (thay miền mẫu bằng miền thật):

```sh
npm start -- --host 127.0.0.1 --port 4317 --origin https://studio.example.com --data /var/lib/kenh-studio
```

Tài khoản hệ điều hành chạy dịch vụ cần có quyền ghi thư mục dữ liệu và đọc `.env`. Dùng trình quản lý dịch vụ của VPS để khởi động lại ứng dụng. Reverse proxy cần cho phép body lớn đến giới hạn tệp bạn chọn.

**Chạy bằng Docker Compose**: tạo `.env` bằng `npm run init` hoặc tự tạo một `APP_SECRET` ngẫu nhiên có ít nhất 32 ký tự. Sửa tham số `--origin` trong `compose.yaml` thành tên miền HTTPS thật, rồi chạy:

```sh
docker compose up -d --build
docker compose logs -f studio
```

Compose chỉ mở cổng ở loopback của VPS. Trỏ proxy về `127.0.0.1:4317`. Volume `studio-data` giữ database và media qua các lần cập nhật image. Route kiểm tra tiến trình là `/health`.

## Khóa, dữ liệu và sao lưu

Có thể sao lưu khi server đang chạy, kiểm tra từng tệp bằng SHA-256 rồi phục hồi vào thư mục mới. Xem [hướng dẫn sao lưu](docs/BACKUP.md). Để theo dõi từng đích và xác minh bài sau khi mất kết nối, xem [hướng dẫn vận hành hàng đợi](docs/OPERATIONS.md).

- `.env` chứa một biến `APP_SECRET`. Backend dẫn xuất khóa mã hóa với scrypt và salt riêng trong DB. Vault mã hóa bằng AES-256-GCM, ràng buộc bản mã với workspace và tài khoản. API giao diện trả **tên khóa đã lưu**; giá trị mới chỉ đi từ trình duyệt đến server khi người có quyền nhập. Dùng HTTPS khi triển khai.
- Mật khẩu người dùng được băm scrypt với salt riêng. Session cookie HttpOnly, SameSite và có Secure khi origin là HTTPS. DB chỉ giữ hash của mã ghép, mã mời và session token. Chủ máy chủ có cả DB và khóa gốc có khả năng giải mã vault. Bài viết và media là dữ liệu thông thường trên đĩa.
- Sao lưu cả thư mục dữ liệu **và bản riêng của khóa gốc**. Cách đơn giản là dừng dịch vụ sạch, sao lưu toàn bộ thư mục (kể cả các file SQLite phụ nếu còn) và media, rồi khởi động lại. Lưu khóa trong một kho bí mật tách biệt. Khôi phục bằng bản dữ liệu và khóa cùng bộ. Việc thay `APP_SECRET` trực tiếp sẽ khiến ứng dụng từ chối mở DB.
- Khi phục hồi từ bản sao cũ, cần đối chiếu các bài đến hạn với nền tảng trước khi bật worker. Có thể chạy `--paused` để mở UI kiểm tra lịch và kết quả, rồi bật lại bằng cách khởi động bình thường.

## Phát triển và kiểm tra

```sh
npm run check
npm ci --prefix e2e
npm --prefix e2e test
```

`check` chạy ESLint, luật kiến trúc, phát hiện khối lặp, kiểm thử backend, gofmt/go vet/go test, kiểm thử Vue và build production. Bộ E2E sử dụng trình duyệt và DB thử tách biệt. [Hướng dẫn E2E](e2e/README.md)

Để phát triển giao diện, chạy API ở cổng mặc định rồi chạy `npm --prefix frontend run dev` từ terminal khác. Mở URL Vite hiển thị trên **127.0.0.1**. Vite proxy API sang cổng 4317.

## Dựng video đọc hội thoại cho nhiều tài khoản

Tại **Nguồn nội dung**, chọn một nguồn theo liên kết (Facebook Page, X, Reddit, YouTube hoặc TikTok) hoặc bảng bài nổi của nền tảng. YouTube hỗ trợ URL watch, Shorts và youtu.be. Facebook dùng token của Page. X đọc phản hồi trực tiếp trong kết quả Recent Search. Reddit cần token OAuth có quyền read. TikTok đọc tiêu đề qua oEmbed, còn bình luận dùng Business ID và token Organic của chủ video. Có thể nhập nguyên văn với tên tác giả và điểm bằng `42 | @minh | Nội dung`.

Trong **Đọc bài và bình luận**, chọn **Thẻ trắng** hoặc **Thẻ viền cam và nhãn dán**, tải video nền và chọn **Đổi giọng theo từng bình luận**. Thẻ viền cam dùng hình mèo minh họa mặc định hoặc ảnh của bạn. VieNeu-TTS chạy cục bộ với preset riêng cho từng bình luận. Chọn **Dùng nội dung nguồn** để bỏ qua dịch vụ viết bài. Quy trình cũ vẫn dùng thiết lập đã lưu.

Sau khi đã cấu hình một quy trình, bấm **Dựng thử để duyệt**. Dán một liên kết cùng nền tảng hoặc dùng thứ tự của nguồn đã lưu. Mỗi lần dựng thử lấy tối đa một bài mới và giữ bản dựng ở hàng chờ duyệt. Phát video ngay trong **Kết quả chạy** rồi duyệt giờ đăng. Bảng xếp hạng là của nguồn đã chọn, ví dụ hot trong một subreddit hoặc video phổ biến theo vùng YouTube.

[API bình luận YouTube](https://developers.google.com/youtube/v3/docs/commentThreads/list) · [Đọc bình luận Facebook](https://developers.facebook.com/docs/graph-api/reference/object/comments/) · [API Reddit](https://www.reddit.com/dev/api/) · [Bình luận trên video TikTok của chủ tài khoản](https://business-api.tiktok.com/gateway/docs/index?doc_id=1760232109619202)

Mở **Hướng dẫn bắt đầu** trong menu Studio. Trang này dẫn đến các biểu mẫu thực tế và liệt kê định dạng video cùng cách gửi của từng nền tảng đang bật. Có thể thử với một nguồn, một video nền và chế độ duyệt trước.

- **Bài tự chọn** nhận liên kết và nội dung dán vào. Mỗi bình luận một dòng, có thể thêm số tương tác theo dạng `42 | Nội dung`. **Bài theo ID** đọc một bài cụ thể bằng token được cấp quyền. **Threads · tìm kiếm** lấy bài theo từ khóa, với TOP ở chế độ bài nổi.
- Trong quy trình, chọn **Dựng media → Đọc bài và bình luận**. Chọn tối đa 10 hoặc 20 câu trả lời cấp đầu khác nhau. Nguồn Threads đọc tối đa 4 trang, mỗi trang 25 bình luận. Các nguồn khác đọc theo giới hạn từng API. Xếp theo tương tác chỉ dùng những dòng có số liệu. Thời gian thẻ chữ lấy từ thời lượng âm thanh đã tổng hợp cho từng lượt nói. Lời đọc giữ nguyên ngôn ngữ của nguồn.
- Mỗi lần dựng tạo một MP4 dọc và một tệp SRT dùng chung cho các đích của bản nháp. Có thể chọn cách đăng thủ công cho từng tài khoản và API cho từng định dạng được hỗ trợ. Đăng nhập Facebook thủ công ngay trên website Facebook. Để nghe thử, vào **Tự động hóa → Kết quả chạy**. Chi tiết bài trong **Kho bài viết** có nút tải tệp, sao chép nội dung, mở kênh và xác nhận đã đăng.

Tham khảo [bộ API Threads của Meta](https://www.postman.com/meta/threads/documentation/dht3nzz/threads-api), [cách hiển thị bình luận trong Shorts](https://support.google.com/youtube/answer/12816427) và [giọng đọc VieNeu-TTS](https://github.com/pnnbao97/VieNeu-TTS).

[Kế hoạch, kiến trúc và bằng chứng nghiên cứu](docs/ARCHITECTURE.md) · [Quy tắc đóng góp](CONTRIBUTING.md) · [Hệ thống thiết kế](DESIGN.md)
