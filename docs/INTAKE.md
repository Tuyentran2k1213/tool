# Nhập nguồn bản nháp theo lô

Chuẩn bị tệp UTF-8 hoặc dán văn bản vào mục nhập nguồn. Mỗi lần có thể nạp tối đa 100 bài, tổng cộng 240 KiB. Mỗi bài cần tiêu đề tối đa 240 ký tự và phần thân tối đa 30.000 ký tự. Trường `sourceUrl` lưu đường dẫn HTTP(S) để người biên tập tra cứu nguồn.

## Định dạng

Với CSV, dùng dòng đầu gồm `title,body` và thêm `sourceUrl` khi cần. Giữ đủ số cột ở mỗi dòng. Giá trị có dấu phẩy hoặc xuống dòng cần nằm trong cặp dấu ngoặc kép. Trong một trường đã bọc ngoặc, gõ hai dấu ngoặc kép liên tiếp để biểu diễn một dấu ngoặc.

```csv
title,body,sourceUrl
Bản tin thứ Hai,"Tuần này, nhóm sẽ quay tập mới.",https://example.org/nguon-1
Hậu trường,"Đã xong cảnh quay đầu tiên.",
```

Với JSON, cung cấp một mảng bản ghi.

```json
[
  {"title":"Bản tin thứ Hai","body":"Nhóm đang quay tập mới.","sourceUrl":"https://example.org/bai"},
  {"title":"Hậu trường","body":"Hình ảnh từ buổi ghi hình."}
]
```

Với TXT, tách các bài bằng một dòng trống. Dòng đầu là tiêu đề, các dòng tiếp theo là phần thân. Nếu chỉ có một dòng, công cụ dùng chính dòng đó làm phần thân.

```text
Bản tin thứ Hai
Nhóm sẽ phát hành tập mới vào cuối tuần.

Hậu trường
Đây là buổi ghi hình đầu tiên của chuyên mục.
```

## Nhập ngay hay đưa vào kho dần

- **Nhập ngay** tạo cả lô trong một giao dịch. Nếu một bản ghi lỗi, hệ thống yêu cầu sửa nguồn và giữ nguyên kho bài. Mở bản nháp đã nhập để sửa, chọn các tài khoản đích rồi hẹn lịch xuất bản.
- **Nhập theo lịch** giữ bản sao nội dung đã nạp trên máy chủ. Đặt tên nguồn, thời điểm đầu và chu kỳ từ 1 đến 365 ngày. Hệ thống đưa một bản ghi vào kho nháp ở mỗi mốc, theo đúng thứ tự đầu vào. Sửa file gốc trên máy cá nhân sẽ không đổi bản sao đã nạp.
- **Hủy nguồn** dừng các lần nhập còn lại. Các bản nháp đã tạo vẫn có thể sử dụng. Khi khởi động máy chủ sau thời gian ngừng chạy, worker đưa những bản ghi đến hạn vào kho, tối đa 20 bản ghi mỗi lượt xử lý. Chu kỳ tính theo số ngày 24 giờ từ mốc đầu đã chọn.
- **Chống nhập trùng** so sánh nội dung đã chuẩn hóa trong phạm vi nhóm. Gửi lại cùng lô và các thiết lập cho cùng kết quả. Hai nhóm độc lập có thể nhập cùng một file. Đổi tên nguồn hoặc mốc giờ tạo một lịch mới.

## API dành cho tích hợp

Gửi POST JSON tới `/api/intake` bằng phiên người dùng có quyền trong nhóm. `format` nhận `csv`, `json` hoặc `text`, còn `content` là nội dung tệp UTF-8.

| action | Tham số | Kết quả |
|---|---|---|
| `import` | `format`, `content`, `clientRequestId` tùy chọn | `{ids,count,replayed}` |
| `source` | Như import, thêm `name`, `startsAt` ISO kèm múi giờ, `intervalDays` | `{id,count,replayed}` |
| `list` | Không cần trường bổ sung | `{sources:[{id,name,total,imported,status,nextAt,intervalDays}]}` |
| `cancel` | `id` nguồn đang chạy | `{ok:true}` |

Khi caller tự cấp `clientRequestId`, hãy lưu mã đó khi thử lại sau lỗi mạng. Nếu cùng mã đi kèm dữ liệu khác, máy chủ trả 409. Kiểm thử tích hợp với SQLite tạm chạy từ thư mục gốc bằng `node --test test/intake.test.mjs`.
