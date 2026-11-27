# Theo dõi và khôi phục lượt đăng

Mỗi hàng trong **Theo dõi xuất bản** là một lần đăng vào một tài khoản. Một bài đăng lên hai Page sẽ có hai hàng, mỗi hàng có kết quả riêng. Lọc theo tài khoản và trạng thái, rồi mở một hàng để xem giờ đến hạn, lượt xử lý, thời điểm lần xử lý tiếp theo, mã bài từ nền tảng và lịch sử.

| Trạng thái | Cách vận hành |
|---|---|
| Đã lên lịch | Có thể hủy lượt chưa cam kết với nền tảng. Nếu kênh tạm dừng hoặc bị giới hạn tần suất, xem lịch xử lý tiếp và phần cấu hình kênh. |
| Đang gửi | Worker đang giữ lượt. Với quy trình nhiều bước, con số lượt xử lý có thể tăng khi kiểm tra tiến độ của cùng một bài. |
| Chờ đăng thủ công | Mở đúng tài khoản và đăng bài, sau đó xác nhận qua chi tiết bài. |
| Cần xác minh | Đối chiếu đúng tài khoản trên nền tảng bằng nội dung, thời điểm và mã biên nhận nếu có. |
| Thất bại | Kiểm tra lý do, quyền, tệp và tài khoản đích. Lệnh đưa lại vào hàng đợi có thể dẫn đến một lần đăng thật. |
| Đã đăng hoặc đã hủy | Xem mã bài và lịch sử khi cần tra cứu. |

## Khi không rõ bài đã được đăng hay chưa

1. Lọc **Cần xác minh** và mở mục tương ứng. Xem đúng tên tài khoản và thời gian. Kiểm tra cả danh sách video đang xử lý hoặc riêng tư trong Studio nếu chưa thấy trên trang công khai.
2. Nếu tìm thấy bài, chọn **Đã có bài trên kênh**, lưu ghi chú và mã bài nếu có. Hệ thống lưu người xác minh, thời điểm và kết quả. Bước này không gọi API đăng.
3. Khi đã kiểm tra và có căn cứ rằng chưa có bài, chủ nhóm hoặc quản trị viên chọn **Đã kiểm tra và chưa có bài** và ghi cách đã kiểm tra. Lượt chuyển sang thất bại. Nếu cần gửi lại, chọn **Đưa vào hàng đợi lại** ở thao tác tiếp theo.
4. Nếu nền tảng còn xử lý hoặc kết quả chưa thể phân biệt, để nguyên mục cần xác minh. Khi một người khác đã cập nhật mục, giao diện yêu cầu xem lại phiên bản mới trước khi ghi kết quả.

Mỗi trang tải tối đa 30 lượt theo thứ tự tạo gần nhất. Trang đầu của bộ lọc có thể thay đổi khi xuất hiện lịch mới. Khóa phân trang gắn với workspace và bộ lọc. Lịch sử trả tối đa 60 sự kiện gần nhất và lưu tối đa 120 sự kiện theo lượt. Với lượt đã có trước bản cập nhật, sự kiện ban đầu ghi trạng thái đang có trong DB. Khi người dùng xóa một đích bằng cách sửa lịch, lịch sử của đích cũ cũng được dọn đi.

## Khi máy chủ dừng giữa lúc gửi

SQLite ghi kết quả nhận việc trước khi worker gọi nền tảng. Khi worker ngừng liên lạc và lease hết hạn, các yêu cầu có khả năng đã tạo bài cần đối soát. Với video YouTube có phiên tải tiếp đã lưu, worker có thể hỏi chính phiên đó để biết số byte Google đã nhận và tiếp tục cùng video. Tài liệu Google mô tả phản hồi 308 và header Range cho thao tác này. [Giao thức resumable upload](https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol)

Khi sự cố nằm ở ổ đĩa hoặc phải chuyển máy chủ, phục hồi snapshot sang thư mục mới, khởi động với `--paused`, rồi kiểm tra các lượt đã đến hạn kể từ thời điểm snapshot. [Quy trình sao lưu, xác minh và phục hồi](BACKUP.md)

## Tái hiện kiểm thử

- `npm test` chạy các ca backend. Trong `test/crash-recovery.test.mjs`, một tiến trình Node thật gửi đến máy chủ thử trên loopback. Sau khi máy chủ đã đọc xong bài, test dừng worker trước khi trả phản hồi, mở lại cùng DB và cho lease hết hạn. Bài đầu đi vào đối soát, tài khoản thứ hai tiếp tục xử lý và máy chủ thử chỉ nhận mỗi bài một lần.
- `npm --prefix frontend run test:browser` chạy luồng Vue với API và DB thử, bao gồm thao tác đối soát trong Chrome. `npm --prefix e2e test` kiểm tra lịch lặp, quyền thành viên, cô lập workspace và dữ liệu tồn tại sau khi khởi động lại.
- `npm run bench:operations` tạo một SQLite WAL thử với 20.000 lượt, hai workspace và 40 tài khoản. Công cụ đo 200 truy vấn lấy trang 30 hàng theo cả trạng thái lẫn tài khoản và báo P50/P95. Số đo bao gồm truy vấn và tạo đối tượng kết quả phía server. Thời gian mạng, dựng giao diện và phản hồi từ nền tảng cần đo riêng trên môi trường triển khai.

### Kết quả chạy trên Windows, 28/11/2026

Node 22.19.0 và SQLite cục bộ. Bộ kiểm tra hoàn chỉnh chạy thành công 47 test backend và 15 test Vue, cùng go vet, go test, lint, kiểm tra kiến trúc và build production. Hai luồng Chrome chạy với server và DB tạm kiểm tra phân quyền, giữ lịch sau restart, đổi workspace, thao tác đối soát và màn hình di động.

Lần đo danh sách theo bộ lọc nêu trên cho P50 **0,352 ms** và P95 **0,906 ms**. Fixture YouTube dùng phản hồi Google giả lập. Kiểm thử sự cố tiến trình dùng HTTP loopback và cố ý dừng worker sau khi máy chủ thử đã nhận đủ dữ liệu. Việc xác nhận quyền ứng dụng, hạn mức và đăng thật cần được thực hiện trên kênh thử của từng nhà cung cấp.

