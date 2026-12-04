# Máy trạm và OpenClaw

Máy trạm là chương trình Go chạy dưới tài khoản hệ điều hành của người vận hành. Nó kết nối ra máy chủ qua HTTPS, báo trạng thái, liệt kê các bài đến lịch cần đăng thủ công và hiển thị bản nháp theo yêu cầu. Chỉ những tài khoản được chọn khi ghép máy mới xuất hiện trên máy đó. Việc đăng tự động qua API nền tảng do máy chủ thực hiện độc lập.

## Chuẩn bị máy chủ

Tại thư mục gốc dự án, dùng Go 1.22 trở lên và Node để tạo các bộ cài.

```sh
node agent/build.mjs
```

Lệnh tạo bản Windows, Linux và macOS, mỗi hệ điều hành có bản amd64 và arm64. Chép toàn bộ thư mục `agent/dist` vào cùng bản phát hành với backend. Giữ các binary và `checksums.json` cùng phiên bản. Lệnh ghép máy tải binary từ chính máy chủ và kiểm tra SHA-256 trước khi chạy. Thiếu bộ cài, màn hình ghép máy trả hướng dẫn build.

Dùng tên miền HTTPS có chứng chỉ được máy trạm tin cậy, đặt nó làm origin công khai của ứng dụng. Cấu hình reverse proxy chuyển cả `/api/device-agent/` lẫn `/agent/download/` về backend. HTTP loopback chỉ dành cho hai tiến trình chạy trên cùng một máy. Khi thử server trên máy A rồi dán lệnh ở máy B, một URL localhost sẽ trỏ vào B.

## Ghép và quản lý một máy

1. Đăng nhập bằng tài khoản có quyền chủ nhóm hoặc quản trị. Vào phần máy trạm, nhập tên dễ nhận biết và chọn các tài khoản sẽ giao cho máy. Để trống danh sách nếu bạn chỉ cần quan sát kết nối.
2. Chọn cài OpenClaw nếu cần tính năng biên tập cục bộ. Sao chép lệnh dành cho Windows PowerShell hoặc terminal Linux/macOS. Lệnh có mã ghép dùng một lần, hết hạn sau 10 phút. Dán ngay vào terminal của người vận hành trên máy muốn kết nối.
3. Agent tải về thư mục riêng dưới hồ sơ người dùng. Máy mới chỉ cần một trong hai kiến trúc hỗ trợ, kết nối mạng và PowerShell trên Windows hoặc curl cùng công cụ SHA-256 trên Unix. Phần agent Go hoạt động độc lập với OpenClaw.
4. Giữ tiến trình chạy để nhận bài mới. Theo dõi tên tài khoản, loại bài và ID in ra trong terminal. Trong bảng điều khiển, mở bài, kiểm tra tài khoản đích, hoàn tất thao tác đăng và xác nhận kết quả. Nếu hai máy cùng nhận một tài khoản, cả hai có thể thấy cùng một lời nhắc. Hãy phân công một người hoàn tất bài đó.
5. Có thể chỉnh các tài khoản được phép trên máy đã ghép. Chọn thu hồi trong bảng điều khiển khi đổi người vận hành hoặc mất máy. Quyền truy cập chấm dứt từ yêu cầu kế tiếp. Việc hạ quyền hoặc xóa thành viên sở hữu máy khỏi nhóm cũng chặn yêu cầu của agent.

Ở **Máy kết nối → Ghép nối máy → Ổ hoặc thư mục cài agent**, nhập ổ như `D:` hoặc thư mục như `E:/Công cụ`, `/Volumes/Data` rồi tạo lệnh ghép. Chạy lệnh trên máy đích bằng tài khoản hệ điều hành của bạn. Hãy chọn thư mục riêng mà chỉ bạn có quyền ghi, vì nơi này chứa thông tin ghép máy. Studio tạo thư mục riêng theo ID máy và dùng cùng đường dẫn khi bạn mở lại lệnh chạy. Khi để trống, Studio dùng vị trí mặc định bên dưới.

OpenClaw do agent cài mới nằm trong `tools/openclaw` bên cạnh agent, gồm gói npm, cache tải, cấu hình và workspace của OpenClaw. Để đặt bộ công cụ này trên một ổ khác, đặt biến môi trường người dùng `KENH_TOOLS_DIR` thành đường dẫn tuyệt đối trước khi chạy agent và giữ cùng giá trị cho những lần chạy sau. Nếu máy đã có OpenClaw trong PATH, agent có thể dùng bản đã cài. Với Qwen4, chọn ổ mô hình và llama.cpp riêng theo [hướng dẫn Qwen4](QWEN4.md).

Mỗi bản ghép nằm ở một thư mục theo ID thiết bị. Trên Windows, xem `%LOCALAPPDATA%\KenhStudio\agents\<device-id>`. Trên Linux/macOS, xem `~/.local/share/kenh-studio/agents/<device-id>`. Trên máy dùng chung, mỗi người nên dùng tài khoản hệ điều hành của mình. Có thể phân công một hoặc nhiều kênh cho một máy. Phần đăng thủ công có thể dùng hồ sơ trình duyệt riêng cho từng chủ kênh để tránh đăng nhầm.

## Đăng bằng phiên Chrome trên máy

Trong Studio, mở **Hướng dẫn bắt đầu → Bắt đầu từ con số 0** để xem từng bước tạo tài khoản, thêm kênh, ghép máy và cài OpenClaw. Khi ghép, chọn **Mở Chrome profile đã chọn** để cấu hình ngay trong terminal. Trên máy đã ghép, mở **Máy kết nối → chỉnh máy → Lệnh chạy trên máy đã ghép** và sao chép lệnh đúng hệ điều hành.

1. Điền địa chỉ HTTPS cụ thể của hồ sơ, Page hoặc nhóm vào **Liên kết kênh hoặc nhóm** trước khi xếp lịch. Lịch mới lưu lại đích và danh tính của tài khoản.
2. Mở Chrome đang đăng nhập, xem `chrome://version` và lấy đoạn cuối của **Profile Path**, chẳng hạn `Profile 2`. Chạy `configure-browser`, chọn số tài khoản và số thư mục profile, kiểm tra tên và URL rồi xác nhận bằng `YES`. Chạy lại cho mỗi kênh. Liên kết nằm trong `profiles.json` cạnh agent. Phiên Chrome vẫn nằm trên máy.
3. Giữ `run` chạy trong phiên desktop. Agent chuẩn bị bài đã đến lịch trong `handoffs` cạnh agent, tải tệp Studio theo quyền của bài, kiểm tra lại cấu hình, xin lượt mở duy nhất trên server rồi mở Chrome và phiếu nội dung. Tệp dùng URL bên ngoài có liên kết trên phiếu để bạn kiểm tra và tải. Bạn có thể xóa thư mục của bài sau khi hoàn tất.
4. X và Bluesky hỗ trợ trình soạn điền sẵn cho bài chữ hoặc liên kết ngắn. Đích khác mở trang đã gắn. Bạn sao chép chữ, chọn tệp trên phiếu, đối chiếu người đăng rồi bấm Đăng. Một profile có thể đã chuyển danh tính ngay bên trong nền tảng. Kiểm tra avatar và tên người đăng trên trang.
5. Lượt mở đã cấp được lưu bền trên server. Khi hai agent nhận cùng lịch, chỉ một máy được mở. Nếu mất phản hồi hoặc Chrome không khởi chạy, kiểm tra Studio, phiếu và trang đích trước khi làm tiếp. Đổi giờ hoặc sửa bài đã bàn giao giữ dấu bàn giao cũ cho cùng bài, tài khoản và định dạng. Thao tác mở để bài ở trạng thái chờ đăng thủ công.

## Lệnh của agent

Chạy trong thư mục thiết bị. Trên Windows, thay `./kenh-agent` bằng `.\kenh-agent.exe`.

```sh
./kenh-agent run
./kenh-agent jobs
./kenh-agent show ID_BAI
./kenh-agent prepare ID_BAI
./kenh-agent setup-openclaw
```

- **run** kết nối lại bằng định danh đã ghép. Sau khi ghép lần đầu, lệnh cài đã khởi chạy chế độ này. Dừng bằng Ctrl+C.
- **jobs** liệt kê tối đa 100 bài đến lịch đang chờ thao tác, trong phạm vi được giao.
- **show** tải nội dung và tham chiếu tệp của đúng bài. Để dùng tài nguyên nội bộ máy chủ, mở bài trong bảng điều khiển bằng tài khoản có quyền.
- **prepare** hỏi xác nhận trước khi gửi nội dung bài đến mô hình đã cấu hình trong OpenClaw. Bản trả về xuất hiện trong terminal để biên tập viên xem và sao chép vào bài. Chi phí phụ thuộc nhà cung cấp mô hình.
- **setup-openclaw** cài OpenClaw qua npm sau khi được người dùng xác nhận và mở trình cấu hình mô hình trên máy trạm. Có thể bỏ qua để tiếp tục nhận lịch. Khi cài trên máy đã có OpenClaw, công cụ hỏi trước khi mở lại onboarding.

Để kết nối sau khi đăng nhập lại, trên Windows thêm tác vụ vào Task Scheduler với trigger **At log on**, chương trình là đường dẫn tuyệt đối đến `kenh-agent.exe`, đối số là `run`, dùng tài khoản đã ghép máy. Trên Linux dùng dịch vụ systemd của người dùng với `ExecStart` trỏ tới đường dẫn tuyệt đối của `kenh-agent run` và `Restart=on-failure`. Các thông báo ở stdout của tiến trình hiển thị trong terminal hoặc nhật ký dịch vụ. Cách chạy mặc định là foreground và không tự đăng ký khởi động cùng máy.

## Trạng thái và bảo mật

- Nhịp kết nối bình thường là 25 giây. Sau 90 giây không có bản tin mới, bảng điều khiển thể hiện mất kết nối. Máy tắt, mạng gián đoạn và agent dừng đều có thể gây cùng trạng thái. Xem mốc liên lạc cuối trước khi xử lý.
- Khi server lỗi hoặc mất mạng, agent tăng dần thời gian thử lại đến 5 phút. Khi server trả về 401 do bị thu hồi, tiến trình thoát. Bài chờ trên server vẫn còn để xử lý sau.
- File `device.json` chứa token riêng của thiết bị. Windows dùng thư mục hồ sơ riêng dưới LocalAppData, Unix tạo file với quyền 0600. Coi file này là bí mật. Máy chủ chỉ lưu bản băm của mã ghép và token máy. API của agent có quyền đọc bài được giao và ghi trạng thái kết nối.
- Agent chỉ nhận dữ liệu bài qua các đường dẫn API cố định. Nó không nhận lệnh shell từ server, truy cập cookie trình duyệt hay bấm Đăng trong tài khoản xã hội. Bài cần xác nhận vẫn nằm trong hàng chờ sau khi agent đọc, mở hoặc biên tập bản nháp.

## Cấu hình OpenClaw

Dùng bản Node phù hợp với OpenClaw trước khi chạy bước cài tùy chọn. Tại thời điểm tra cứu, tài liệu yêu cầu Node 24.16+ trên nhánh 24 hoặc Node 26.1+ trên nhánh 26, cùng bản SQLite đáp ứng yêu cầu của dự án. Phần agent Go có thể ghép máy trước khi cài Node. Cài OpenClaw và xác thực nhà cung cấp mô hình trong đúng tài khoản hệ điều hành đang chạy agent. [Yêu cầu Node](https://docs.openclaw.ai/install/node) · [Hướng dẫn cài OpenClaw](https://docs.openclaw.ai/install)

Tính năng biên tập gọi `openclaw infer model run --prompt …`, một lần cho đúng bài được chọn. Lệnh inference dùng mô hình và thông tin xác thực đã cấu hình tại máy trạm. OpenClaw mô tả chế độ này là một lượt hoàn thành văn bản, không nạp công cụ của chat agent. Lệnh dùng mạng hay mô hình cục bộ phụ thuộc cấu hình của người vận hành. [Tài liệu inference của OpenClaw](https://docs.openclaw.ai/cli/infer)

## Kiểm tra sau khi cài

1. Tạo một tài khoản thử ở chế độ thủ công, ghép vào máy và xác nhận có thời gian liên lạc cuối.
2. Hẹn một bài thử. Sau khi đến lịch và worker chuyển sang chờ thao tác, chạy `jobs` rồi `show` theo ID và đối chiếu nội dung.
3. Gỡ tài khoản đó khỏi danh sách được giao. Lệnh `show` cho bài cũ sẽ trả về 404. Gắn lại nếu cần.
4. Dừng agent và để qua 90 giây để kiểm tra trạng thái mất kết nối. Chạy `run` để kết nối lại.
5. Thu hồi máy rồi chạy `jobs` trên máy đó. Phản hồi 401 xác nhận việc thu hồi có hiệu lực.

Bộ kiểm thử cục bộ dùng `go test ./...` và `go vet ./...` tại thư mục agent. Từ thư mục gốc chạy `node --test test/devices.test.mjs` sau khi build binary. Bài kiểm tra tích hợp khởi chạy binary thật trên hệ điều hành hiện tại, ghép qua HTTP loopback, nhận heartbeat và đọc bài được phân công trong cơ sở dữ liệu tạm.
