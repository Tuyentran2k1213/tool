# Kiểm thử xuyên suốt bằng trình duyệt

Bộ này mở Chrome hoặc Chromium ở chế độ headless, chạy Vue từ thư mục build và kết nối với Fastify cùng SQLite thật trên cổng loopback. Mỗi lần chạy tạo khóa, mật khẩu và cơ sở dữ liệu tạm riêng. Fixture chặn các cuộc gọi từ máy chủ ra API nền tảng và tắt worker tự gửi.

## Chạy

Từ thư mục gốc của dự án, sau khi cài Node.js 22.19 trở lên:

```sh
npm ci
npm --prefix frontend ci
npm --prefix frontend run build
npm --prefix e2e ci
npm --prefix e2e test
```

Suite tự chọn Chrome, Edge hoặc Chromium ở các đường dẫn cài đặt phổ biến. Dùng biến môi trường tùy chọn `BROWSER_EXECUTABLE` của tiến trình kiểm thử nếu trình duyệt được cài nơi khác. Nếu máy chưa có trình duyệt, vào thư mục `e2e`, chạy `npx playwright install chromium` rồi chạy lại. Trên máy Linux tối giản có thể cần các thư viện hệ thống của Chromium.

## Những gì được kiểm tra

- Khởi tạo chủ hệ thống và thêm hai tài khoản Facebook Page qua giao diện. API đọc trả lại tên khóa đã cấu hình. Kiểm tra marker bí mật không xuất hiện trong phản hồi hoặc HTML sau khi lưu.
- Soạn một bài, chọn hai đích thủ công và đặt ba lần đăng cách nhau hai ngày. Kiểm tra sáu đích trong DB qua API ứng dụng.
- Hủy một kỳ, khởi động lại hoàn toàn backend với cùng dữ liệu. Kiểm tra phiên đăng nhập, hai tài khoản và bốn đích còn lịch.
- Mời một biên tập viên mới. Người này nhận lời mời trong phiên trình duyệt di động riêng, thấy bài của nhóm và không thể thay đổi cấu hình kênh.
- Chuyển biên tập viên sang một không gian riêng. Kiểm tra bài, khóa và kênh từ nhóm cũ không xuất hiện, kể cả khi gửi ID kênh cũ lên API của không gian mới.

Khi một bước thất bại, Playwright lưu ảnh và mô tả lỗi vào `e2e/test-results/`. Thư mục này được Git bỏ qua. Các bài xác minh HTTP qua mạng nhà cung cấp vẫn phụ thuộc vào tài khoản đã cấp quyền cho môi trường triển khai.
