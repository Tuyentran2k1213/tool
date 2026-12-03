# Dựng Reel Threads hằng ngày cho Facebook Page

Đăng nhập rồi [mở mẫu Reel Threads hằng ngày](https://tool.allinonecr7.com/#automation/daily-threads). Trong Studio, mở **Tự động hóa → Quy trình → Dùng mẫu Reel Threads hằng ngày**.

1. Chọn **Nguồn Threads**. Nếu danh sách trống, bấm **Thiết lập nguồn Threads**. Chọn **Threads · tìm kiếm** để theo từ khóa hoặc **Threads · hồ sơ** để theo một @username công khai. Điền khóa `infominerKey` của nhà cung cấp dữ liệu. Nếu đã lưu nguồn, bấm **Kết nối số tim** cạnh tên. Với feed có sẵn của chủ nguồn, chọn **Threads · feed có lượt tim** và điền URL HTTPS. Chỉ cần cấu hình mỗi nguồn một lần.
2. Chọn **Facebook Page đích**. Nếu Page chưa có, vào **Tài khoản kênh → Thêm tài khoản → Facebook Page**. Page đã cấp token và cấu hình ID sẽ gửi qua API sau khi duyệt. Với Page dùng thủ công, Studio tạo lịch nhắc để bạn tự bấm Đăng. Mẫu hiển thị cách gửi trước khi bật.
3. Có thể mở **Ảnh Threads, nhạc, meme và lời kết**. Mặc định Studio ưu tiên ảnh giao diện thật, xoay ba bản nhạc, đọc chủ đề bằng Hải Đăng, đổi giọng giữa các bình luận và dùng lại giọng khi hết danh sách giọng cục bộ. Có ba câu kết có sẵn. Bạn có thể viết lời riêng hoặc xóa để bỏ đoạn kết.
4. Bấm **Kích hoạt quy trình**. Mỗi ngày lúc **08:00 giờ Việt Nam**, Studio đọc bài trong 24 giờ qua. Để thử trước, chọn **Chạy ngay**. Mỗi quy trình nhận tối đa một chủ đề mỗi ngày. Việc bật lại cùng một cặp nguồn và Page trả về quy trình đã có.
5. Trong **Kết quả chạy → Duyệt kết quả**, mở video để nghe, xem số bình luận, nền Minecraft và số ảnh gốc thực sự dùng. Sửa mô tả và giờ nếu cần. Muốn đổi lời cuối cho riêng bài này, nhập **Sửa lời kết riêng cho video này → Dựng lại với lời kết này**. Khi video dựng xong, mở bản mới, xem lại rồi bấm **Duyệt và đưa vào lịch → Xác nhận duyệt**. Giờ đề xuất là 19:00 giờ Việt Nam gần nhất còn ở tương lai. Khi bạn chưa duyệt, bài vẫn nằm trong danh sách chờ.

## Cách chọn bài và tránh lặp

InfoMiner thu thập các bài công khai theo từ khóa hoặc tài khoản. Studio xếp theo số tim trong tập bài nguồn trả về. Mỗi lượt xét tối đa ba bài mới đứng đầu khi phải yêu cầu nhà cung cấp đọc bình luận. Studio chỉ dùng phản hồi trực tiếp của đúng bài, có số tim dương, xếp từ cao xuống thấp và loại trùng ID hoặc nội dung. Đủ 10 phản hồi mới dựng, lấy tối đa 20. Thiếu số liệu thì xét bài kế tiếp. Chi phí và quyền truy cập InfoMiner tùy gói. Token Meta thông thường có phạm vi đọc khác với dữ liệu lượt tim công khai. [Tài liệu lấy bài và bình luận của InfoMiner](https://www.largitdata.com/developers/social-media-api/threads/) · [Threads Insights của Meta](https://developers.facebook.com/documentation/threads/insights)

Kho chủ đề theo từng Page lưu bài đã nhận kể từ lúc vào hàng chờ, kể cả khi quản trị viên từ chối bản nháp. Khi kích hoạt lần đầu, Studio đọc thêm các Reel nguồn Threads đã có lịch của Page trong Studio. Hệ thống so sánh ID bài, mã chủ đề của feed, tiêu đề chuẩn hóa và độ trùng từ khóa để phát hiện bản đăng lại từ nguồn khác. Khi hai tiêu đề kể cùng sự kiện bằng từ ngữ rất khác nhau, hãy dùng cùng một `topicKey` trong feed. Đây là cách đối chiếu xác định, chạy không cần AI. Bài đăng qua công cụ khác mà Studio chưa biết sẽ nằm ngoài lịch sử này.

## Hình và tiếng

**Ưu tiên ảnh Threads thật** mở bài hoặc liên kết bình luận công khai trong Firefox với phiên trống. Khi lời đọc khớp nội dung nhìn thấy, Studio chụp toàn bộ khung nhìn và phóng to phần đang đọc. Nếu nguồn đã cung cấp ảnh, Studio dùng ảnh đó. Ở chế độ ưu tiên, đoạn thiếu ảnh dùng thẻ chữ. **Chỉ dùng ảnh Threads thật** yêu cầu đủ ảnh cho cả bài và các bình luận. **Thẻ chữ của Page** dùng ngay khi muốn dựng hoàn toàn từ dữ liệu nguồn.

Ba bản nhạc **Phím ấm**, **Hiên chiều** và **Mây trôi** được tổng hợp riêng cho Studio. Bạn có thể nghe thử từng bản, chọn cố định, xoay giữa ba bản hoặc tắt nhạc. Nhạc tự hạ âm lượng khi có lời. Bộ nhận diện dựa trên từ và emoji chọn tối đa hai khoảng nghỉ có tín hiệu hài hước hoặc bất ngờ để chèn mèo vẽ và âm hiệu ngắn. Có thể tắt riêng hiệu ứng. [Kỹ thuật hạ nhạc theo lời thoại](https://helpx.adobe.com/premiere-pro/using/auto-ducking.html)

## Feed của chủ nguồn

Mỗi lần chạy Studio tải lại feed. Ví dụ dưới đây minh họa cấu trúc một bình luận. Feed sử dụng thực tế phải có ít nhất 10 bình luận khác nhau có tim trên một bài. Dùng ngày giờ xuất bản thực.

```json
{"items":[{"url":"https://www.threads.com/@tacgia/post/MaBai","publishedAt":"2026-12-03T00:15:00Z","text":"Bạn chọn đường đua nào?","likes":320,"topicKey":"gta-duong-dua-ven-bien","screenshotUrl":"https://media.example.org/bai.png","replies":[{"id":"r1","url":"https://www.threads.com/@minh/post/MaTraLoi","text":"Mình chọn đường ven biển.","author":"minh","likes":42,"screenshotUrl":"https://media.example.org/r1.png"}]}]}
```

Feed có thể gửi `score` thay cho `likes` của bài. Studio xếp theo điểm nhà xuất bản cung cấp. Bình luận sử dụng trường `likes`. Hai trường `screenshotUrl` là tùy chọn. Dùng ảnh PNG/JPEG/WebP trên cùng origin HTTPS với feed. Ô bí mật `feedToken` dùng khi nhà xuất bản bảo vệ URL feed. Ảnh cần truy cập được qua URL mà nhà xuất bản cung cấp. Khi nguồn tiếng khác, chế độ đọc nguyên văn sẽ phát nội dung đã nhập. Hãy chọn nguồn tiếng Việt nếu muốn đọc tự nhiên bằng giọng Việt.
