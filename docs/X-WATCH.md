# Theo dõi bài mới từ nhiều tác giả trên X

X Activity gửi sự kiện `post.create` tới máy chủ khi tác giả công khai đăng bài. Bạn cần ứng dụng X Developer có quyền sử dụng sản phẩm này. Tác giả công khai không cần cấp tài khoản cho bạn. X loại trừ bài của tài khoản được bảo vệ và tính phí từng sự kiện bài đăng được chuyển tới ứng dụng. Hạn mức subscription tùy gói. [Quyền truy cập, chi phí và hạn mức](https://docs.x.com/x-api/activity/introduction)

## Kết nối

1. Tạo nguồn X cho tác giả. Dùng `id:<ID số của tác giả>` để tên người dùng có thể thay đổi mà nguồn vẫn khớp. Để tra ID, gửi `GET https://api.x.com/2/users/by/username/TEN_TAC_GIA` kèm header `Authorization: Bearer <app-only bearer token>`. Giữ ID ở dạng chuỗi từ bước này tới lúc tạo subscription. [Tra cứu người dùng](https://docs.x.com/x-api/activity/quickstart)
2. Cấu hình bí mật ký webhook của ứng dụng X trong workspace rồi lấy URL HTTPS của callback. Với cơ chế OAuth 2.0, giá trị ký là **client secret**. Bearer token dùng để gọi API quản trị của X. Callback phải truy cập được từ Internet để X gửi thử thách CRC khi đăng ký và khi xác minh lại. [Đăng ký và xác minh webhook](https://docs.x.com/x-api/webhooks/quickstart)
3. Gửi `POST https://api.x.com/2/webhooks` với header `Authorization: Bearer <app-only bearer token>`, `Content-Type: application/json` và body `{"url":"<URL HTTPS callback>"}`. Lưu ID webhook do X trả về. Có thể kiểm tra trạng thái qua `GET https://api.x.com/2/webhooks`. [API webhook](https://docs.x.com/x-api/webhooks/quickstart)
4. Với mỗi tác giả mới, gửi `POST https://api.x.com/2/activity/subscriptions` với cùng hai header và body JSON bên dưới. Điền ID thực tế của tác giả và webhook, lưu `subscription_id` trong kết quả. Tra `GET https://api.x.com/2/activity/subscriptions` trước khi tạo lại để tránh subscription trùng. [Tạo và quản lý subscription](https://docs.x.com/x-api/activity/quickstart)

```json
{
  "event_type": "post.create",
  "filter": { "user_id": "1111111111111111111" },
  "webhook_id": "1976325569252868099"
}
```

## Kiểm tra và ngừng nhận

- Sau khi đăng ký, dùng một tác giả thử nghiệm công khai do bạn quản lý để đăng một bài gốc. Kiểm tra bài xuất hiện đúng nguồn, đúng ID và một lần trong hộp bài mới. X cũng phát sự kiện cho trả lời, đăng lại và trích dẫn. Bộ đọc của dự án nhận bài gốc và trích dẫn, bỏ qua trả lời và đăng lại, nhất quán với chế độ đọc timeline định kỳ. [Cấu trúc sự kiện](https://docs.x.com/x-api/activity/event-payloads)
- Nếu thiếu sự kiện, kiểm tra trạng thái webhook, `filter.user_id`, `webhook_id`, quyền truy cập sản phẩm và bí mật ký của đúng ứng dụng. X gửi chữ ký trên các byte nguyên gốc của body. Bộ xử lý cần xác thực trước khi đọc JSON. Độ trễ còn phụ thuộc thời điểm X phát sự kiện và thời gian xử lý hàng đợi. [Cơ chế xác thực](https://docs.x.com/x-api/webhooks/quickstart)
- Khi dừng theo dõi, gửi `DELETE https://api.x.com/2/activity/subscriptions/<subscription_id>` kèm bearer token. Việc tắt xử lý tại workspace chỉ tác động tới dự án. Subscription bên X tiếp tục phát sinh sự kiện và chi phí cho đến khi bị xóa hoặc hết hạn. Nếu nhiều nguồn dùng chung webhook, giữ webhook cho các subscription còn lại. [Vòng đời subscription](https://docs.x.com/x-api/activity/introduction)
