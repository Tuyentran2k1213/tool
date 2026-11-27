# Sao lưu và phục hồi Kênh Studio

Tạo bản chụp khi server đang chạy hoặc đã dừng. Công cụ chỉ dùng Node và SQLite trên máy cài đặt, có thể chạy khi mất kết nối Internet. Chuẩn bị thư mục cha để chứa bản sao, đủ dung lượng cho cơ sở dữ liệu và toàn bộ media đã lưu. Tên thư mục đích phải mới và nằm ngoài thư mục nguồn.

## Sao lưu

Chạy từ thư mục dự án bằng tài khoản hệ điều hành có quyền đọc dữ liệu. Lệnh sau giả định thư mục cha `backups` đã tồn tại.

```sh
node scripts/backup.mjs create --data ./data --out ./backups/studio-001
node scripts/backup.mjs verify --backup ./backups/studio-001
```

Lệnh thành công trả thông báo JSON chứa số tệp media và kích thước phần SQLite. Thư mục kết quả gồm:

- `studio.sqlite` chứa danh sách nhóm, tài khoản, cấu hình đã mã hóa, các bài viết, lịch và trạng thái của hàng đợi tại thời điểm chụp.
- `media/` chứa tệp có ID xuất hiện trong bảng media của bản chụp. Các lượt tải dở và file thừa trong thư mục dữ liệu được bỏ qua.
- `manifest.json` ghi phiên bản định dạng, thời gian tạo, dung lượng và SHA-256 từng tệp. Manifest được hoàn thành sau cơ sở dữ liệu và media.

Công cụ dùng `VACUUM INTO` với kết nối chỉ đọc để lấy một bản chụp giao dịch nhất quán của SQLite, bao gồm các thay đổi đã commit trong WAL. Tiếp theo, công cụ kiểm tra toàn vẹn SQLite và đọc danh mục media từ chính bản chụp. Luồng tải lên của Kênh Studio hoàn thành ghi file mới trước khi thêm bản ghi media vào SQLite. Các file đã lưu giữ nguyên nội dung theo ID. Trong lúc sao lưu, hãy giữ quy ước này nếu có tiến trình khác quản lý thư mục media. [VACUUM INTO của SQLite](https://sqlite.org/lang_vacuum.html#vacuum_with_an_into_clause) · [Chế độ WAL của SQLite](https://sqlite.org/wal.html)

## Xác minh

`verify` kiểm tra lại phép băm của cơ sở dữ liệu, `PRAGMA integrity_check`, danh sách ID cùng dung lượng trong cơ sở dữ liệu và phép băm của từng tệp. Bộ sao lưu có file thiếu, thừa, tên vượt ngoài danh mục, symlink hoặc sai SHA-256 sẽ bị từ chối. Có thể mang thư mục sao lưu sang máy khác và chạy lại lệnh kiểm tra ở đó. [Tài liệu integrity_check](https://sqlite.org/pragma.html#pragma_integrity_check) · [Node.js SQLite](https://nodejs.org/api/sqlite.html)

Cất bản sao trong nơi riêng tư. Mật khẩu người dùng vẫn ở dạng băm và khóa kết nối kênh vẫn ở dạng mã hóa của ứng dụng, nhưng nội dung bài đăng và media là dữ liệu có thể đọc được. Lưu bản gốc của `APP_SECRET` trong nơi quản lý bí mật riêng. Bộ sao lưu không chứa `.env` hoặc khóa này. Nếu mất khóa ban đầu, server sẽ không mở được vault sau khi phục hồi. Để phát hiện người có quyền ghi sửa đồng thời cả bộ sao lưu và manifest, lưu manifest hoặc chữ ký của nó ở nơi độc lập. Phép băm ghi nhận media tại thời điểm chụp; nếu file gốc đã sai nội dung từ trước mà dung lượng vẫn đúng, cần đối chiếu với bản lưu tin cậy cũ hơn.

## Phục hồi vào thư mục mới

```sh
node scripts/backup.mjs restore --backup ./backups/studio-001 --out ./restored-001
node backend/main.mjs --data ./restored-001 --paused --port 4318
```

Lệnh phục hồi tạo riêng thư mục đích, kiểm tra bộ sao lưu trong khi sao chép và đưa `studio.sqlite` vào vị trí cuối sau khi mọi media được xác minh. Kể cả thư mục đích đã tồn tại nhưng rỗng, hãy chỉ định tên mới. Các câu lệnh trên sử dụng `APP_SECRET` ban đầu khi khởi động server. Chỉ riêng thao tác `create`, `verify` và `restore` không cần giải mã vault.

1. Dùng `--paused` khi chạy thử bản phục hồi. Worker lên lịch sẽ dừng trong lúc bạn xem lại dữ liệu. Đăng nhập và kiểm tra tài khoản, lịch, media cùng mốc thời gian của snapshot.
2. So sánh bài đã lên trên các nền tảng kể từ lúc chụp. Hủy những lịch đã được xuất bản sau thời điểm snapshot, và đối soát các mục đang gửi hoặc cần kiểm tra. Làm tương tự cho nguồn nhập đã thay đổi trên máy chủ cũ.
3. Khi chuyển bản phục hồi thành máy chủ chính, dừng worker cũ, chỉnh reverse proxy và các URL tích hợp phù hợp, rồi khởi động đúng một worker với thư mục mới. Nếu cùng lúc hai server xử lý hai bản sao hàng đợi, bài có thể được gửi nhiều lần.

Sau lỗi ổ đĩa hoặc mất điện, hãy chạy lại verify trên bản đã có manifest. Với lần phục hồi bị gián đoạn, tạo lại bằng thư mục đích mới. Giữ bản gốc và các bản sao đã xác minh cho đến khi việc chuyển sang hệ thống phục hồi hoàn thành.
