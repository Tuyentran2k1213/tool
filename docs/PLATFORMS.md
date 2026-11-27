# Kênh, định dạng và quyền xuất bản

Đối chiếu tài liệu ngày 28/11/2026. Bảng này mô tả chức năng đã có trong mã. Một mục được chọn trên lịch chưa đồng nghĩa bài đã được nền tảng nhận. Chế độ **API** gửi yêu cầu khi đến giờ và lưu ID trả về. Chế độ **thủ công** chuyển đích đăng sang trạng thái chờ người dùng hoàn tất.

| Kênh | Định dạng gửi qua API trong bản này | Định dạng lập lịch để người dùng đăng |
|---|---|---|
| Facebook Page | Chữ, link, một ảnh, video, Reel, bình luận, trả lời | Tin |
| Facebook Group | — | Chữ, link, ảnh, video, thăm dò |
| Facebook cá nhân | — | Chữ, link, ảnh, video, Reel, tin |
| Threads | Chữ, một ảnh, video, trả lời | Carousel |
| YouTube | Video, Shorts, bình luận video, trả lời bình luận và bài cộng đồng bằng chữ cho dự án có quyền pilot | Toàn bộ định dạng tại cột API cũng có thể giao thủ công |
| TikTok | — | Video, ảnh, carousel, bài chữ, tin |
| X | Chữ, link | Ảnh, video, thăm dò, chuỗi, bài dài, trả lời |
| Telegram | Chữ, ảnh, video, trả lời | Có thể giao mọi định dạng của kênh |
| Discord | Chữ, link, trả lời | Ảnh, video |
| WordPress.com | Bài viết dài, chữ | Có thể giao mọi định dạng của kênh |
| LinkedIn | Chữ | Link, ảnh, video, carousel, tài liệu, bài dài, thăm dò |
| Instagram | — | Ảnh, video, Reel, carousel, tin |
| Pinterest | — | Pin, ảnh, video |
| Reddit | — | Chữ, link, ảnh, video, thăm dò |
| Bluesky | — | Chữ, link, ảnh, video, chuỗi, trả lời |
| Mastodon | — | Chữ, link, ảnh, video, thăm dò, trả lời |

Quản trị viên có thể tạo thêm nền tảng thủ công, đặt tên và chọn định dạng từ danh mục. Để thêm chức năng gửi API cho nhà cung cấp mới, cần thực hiện adapter sử dụng xác thực, quy trình xử lý tệp và biên nhận của nhà cung cấp.

## Kết nối đúng tài khoản

1. Tạo ứng dụng tại cổng nhà phát triển của nền tảng có OAuth. Đăng ký địa chỉ chuyển hướng chính xác gồm tên miền HTTPS của máy chủ theo sau bởi `/api/oauth/callback`.
2. Trong cấu hình nền tảng của nhóm, lưu `clientId` và `clientSecret`. Tại tài khoản đích, nhập ID Page, kênh hoặc người dùng theo bảng dưới. Mỗi tài khoản có thể giữ bộ khóa ứng dụng riêng. Chỉ chia sẻ khóa ứng dụng giữa những kênh dùng chung ứng dụng.
3. Với Facebook Page, Threads, YouTube và X, dùng nút kết nối OAuth trên đúng tài khoản. Với tích hợp khác, cấp bot token hoặc user access token cho đúng tài khoản rồi nhập vào trường bí mật của tài khoản đó. Để token hết hạn ở trạng thái chờ kết nối lại khi nền tảng yêu cầu.
4. Tạo bản nháp, chọn từng tài khoản và định dạng, xem lại nội dung sau khi áp dụng mẫu. Với YouTube, chọn chế độ `private` để kiểm tra lần đầu. Khi hẹn lịch và chọn API, máy chủ sẽ gửi thật khi tới giờ.
5. Nếu bài báo chưa xác định kết quả, mở trực tiếp kênh và tra theo nội dung, giờ gửi hoặc ID. Chỉ xác nhận đã đăng sau khi tìm được bài. Khi hệ thống đã nhận một mã giới hạn tần suất, lịch tự chờ thời gian phía nền tảng yêu cầu.

| Nền tảng | Trường theo tài khoản và điều kiện | Tài liệu nền tảng |
|---|---|---|
| Facebook Page | `pageId`, Page access token. Ứng dụng cần các quyền Page tương ứng và người cấp quyền cần có nhiệm vụ tạo nội dung. Để đăng cho khách hàng ngoài vai trò thử nghiệm, xin mức truy cập phù hợp qua App Review. `apiVersion` có thể ghi đè phiên bản Graph khi gọi API đăng. Ảnh dùng URL HTTPS công khai. Với bình luận hoặc phản hồi, nhập ID bài hoặc ID bình luận. | [Page feed](https://developers.facebook.com/docs/graph-api/reference/page/feed/) · [Page photos](https://developers.facebook.com/docs/graph-api/reference/page/photos/) · [App Review](https://developers.facebook.com/docs/apps/review/) |
| Nhóm và hồ sơ Facebook | Agent có thể giao bản nháp. Thành viên nhóm tự gửi bài theo nội quy. Admin và moderator có thể hẹn giờ trong Facebook. Groups API cũ đã được gỡ. | [Lịch đăng nhóm](https://www.facebook.com/help/124331564818285/) · [Thông báo Groups API](https://developers.facebook.com/blog/post/2024/01/23/introducing-facebook-graph-and-marketing-api-v19/) |
| Threads | `userId`, user access token với `threads_basic`, `threads_content_publish` và quyền trả lời tương ứng. Dùng URL HTTPS công khai cho tệp ảnh/video. ID container được lưu trong DB trước khi đợi Meta xử lý. Chỉ ID trả về từ bước publish được dùng làm biên nhận. | [Bộ tài liệu API của Meta](https://www.postman.com/meta/threads/documentation/dht3nzz/threads-api) |
| YouTube | `channelId`. Upload dùng `youtube.upload`, tương tác dùng `youtube.force-ssl`. Video/Shorts dùng tệp đã tải lên kho của nhóm. Cài `privacy` bằng `private`, `unlisted` hoặc `public`. `madeForKids`, `syntheticMedia` nhận `yes` hoặc `no`. YouTube quyết định phân loại Shorts theo video. Để bình luận, nhập ID video thuộc kênh. Để trả lời, nhập ID bình luận trên kênh. Bài cộng đồng bằng chữ cần dự án đã được Google chọn cho pilot, sau đó đặt `communityPilot=yes`. | [Upload video](https://developers.google.com/youtube/v3/docs/videos/insert) · [Posts pilot](https://developers.google.com/youtube/v3/docs/posts/insert) · [Comments](https://developers.google.com/youtube/v3/guides/implementation/comments) |
| TikTok | Direct Post yêu cầu sản phẩm được TikTok xét duyệt và tuân thủ quy trình để nhà sáng tạo xem, chọn quyền riêng tư và kiểm soát nội dung trước khi đăng. Bài chữ độc lập không có trong API đăng ảnh/video được tài liệu hóa. Bản này giao từng định dạng cho app TikTok. | [Direct Post](https://developers.tiktok.com/doc/content-posting-api-get-started/) · [Content Sharing Guidelines](https://developers.tiktok.com/doc/content-sharing-guidelines/) |
| X | OAuth với `tweet.write`, `tweet.read`, `users.read`, và `offline.access` để làm mới khi được cấp. Ứng dụng cần gói truy cập/hạn mức cho endpoint xuất bản. Với bài có link, nhập URL HTTPS. | [Create Post](https://docs.x.com/x-api/posts/create-post) |
| Telegram | `botToken`, `chatId` là ID số hoặc tên kênh bắt đầu bằng @. Thêm bot của mình vào nhóm hoặc kênh và cấp quyền gửi bài. Ảnh/video dùng URL HTTPS công khai. Khi trả lời, dùng Message ID của đúng cuộc hội thoại. | [Bot API](https://core.telegram.org/bots/api) |
| Discord | Tạo bot, cho phép vào server và kênh đã chọn, cấp View Channel và Send Messages. Với phản hồi, cấp quyền đọc lịch sử. Lưu `botToken`, `channelId`, nhập ID message đích nếu trả lời. Mention tự động được tắt. | [Create Message](https://docs.discord.com/developers/resources/message#create-message) |
| LinkedIn | `author` là `urn:li:person:…` hoặc `urn:li:organization:…`, `apiVersion` có dạng YYYYMM còn hiệu lực, user access token có quyền đăng tương ứng. Đăng với tư cách tổ chức còn phụ thuộc vai trò và quyền sản phẩm được cấp. | [Posts API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api) |
| WordPress.com | `siteId` là ID số, access token có quyền đăng bài vào site. Lịch gửi bài công khai với tiêu đề và nội dung đã nhập. Adapter dùng API WordPress.com có host cố định. | [Posts API](https://developer.wordpress.com/docs/api/1.1/post/sites/%24site/posts/new/) |

Các kênh cùng loại vẫn có lịch, token, đích xuất bản và mẫu riêng. Dùng mẫu chung cho các tài khoản cùng nhận diện thương hiệu. Chọn mẫu khác hoặc nhập nội dung đích riêng cho nội dung cần thay đổi theo kênh.

**Video/Reel của Page.** Cung cấp URL HTTPS của tệp mà máy chủ Meta có thể tải. Với Reel, hệ thống lưu ID phiên tạo, chuyển URL nguồn tới máy chủ tải tệp của Meta, yêu cầu xuất bản rồi theo dõi trạng thái. Với video thường, hệ thống gửi URL tới API Page Videos và lưu ID để tra kết quả. Cả hai chỉ hiển thị đã đăng khi video sẵn sàng và bước xuất bản báo hoàn tất. Khi Meta đã nhận yêu cầu đăng, lịch khóa thao tác hủy hoặc gửi lại để tránh đăng trùng. [Tài liệu Page Videos](https://developers.facebook.com/docs/graph-api/reference/page/videos/) · [Bộ ví dụ Reels chính thức](https://www.postman.com/meta/facebook/documentation/r56bjfd/facebook-api)

## Khôi phục video và Shorts đang tải lên YouTube

Khi đến lịch, máy chủ xác nhận token thuộc đúng kênh, mở phiên tải trên Google và lưu địa chỉ phiên đã mã hóa trong SQLite trước khi truyền dữ liệu. Địa chỉ này chỉ giải mã được cho đúng nhóm, tài khoản và đích đăng. API lịch sử không trả địa chỉ phiên về giao diện.

Nếu mất mạng hoặc hết thời gian gửi, lịch lưu lại thời điểm thử tiếp và giải phóng luồng đọc tệp. Đến lượt tiếp theo, máy chủ hỏi Google đã lưu tới byte nào trong phiên cũ. Nếu Google trả ID video đã tạo, hệ thống ghi nhận ID ngay. Nếu Google trả số byte đã nhận, hệ thống chỉ truyền phần còn thiếu. Việc khởi động lại tiến trình cũng dùng cách hỏi trạng thái này sau khi lượt xử lý cũ hết hiệu lực. [Giao thức resumable upload của YouTube](https://developers.google.com/youtube/data/guides/using_resumable_upload_protocol)

Một yêu cầu truyền có tối đa 30 phút. Bước xác minh và hỏi trạng thái dùng thời hạn ngắn hơn. Khi mạng tiếp tục lỗi, hệ thống lưu tối đa năm lần chờ phục hồi theo cấp số nhân, tuân thủ thời gian chờ dài hơn do Google chỉ định. Một phiên giới hạn ở 18 lượt xử lý, kể cả các lần chờ tiến độ. Phiên hết hạn, tệp thay đổi, số byte không nhất quán hoặc thiếu biên nhận sau khi hết lượt sẽ chuyển sang **Cần kiểm tra**. Mở YouTube Studio của đúng kênh và đối chiếu video trước khi xác nhận hoặc tạo lịch mới.

## Tự động trả lời trên Telegram

Trong bản này, Telegram hỗ trợ nhận sự kiện từ nền tảng và tự phản hồi **một lệnh do người dùng chủ động gửi**. Trên Facebook Page, YouTube, Discord và Threads, bạn có thể soạn và hẹn lịch phản hồi theo ID mục tiêu. Đồng bộ hộp thư và áp dụng luật theo mọi bình luận trên các nền tảng này là phần mở rộng.

1. Chọn tài khoản Telegram của nhóm, nhập `chatId`, `botToken`, `replyKeyword` (ví dụ `/info`), `replyText` và `webhookSecret`. Tạo secret ngẫu nhiên 32 ký tự trở lên thuộc nhóm A–Z, a–z, 0–9, dấu gạch dưới hoặc gạch nối. Dùng bot và secret riêng cho mỗi webhook. Telegram chỉ giữ một URL webhook hiện hành trên một bot.
2. Gọi phương thức Bot API `setWebhook` một lần bằng công cụ quản trị tin cậy của bạn. Trong JSON gửi lên, đặt `url` thành `https://ten-mien-cua-ban/hooks/telegram/<workspaceId>/<accountId>`, `secret_token` bằng giá trị webhookSecret và `allowed_updates` bằng `["message"]`. Dùng đúng tên miền, mã nhóm và mã tài khoản thực ở môi trường của bạn. Kiểm tra kết quả qua `getWebhookInfo`. [Telegram setWebhook](https://core.telegram.org/bots/api#setwebhook)
3. Thử trong nhóm Telegram mà bot được phép nhận lệnh. Gửi đúng lệnh dưới dạng tin nhắn thường. Webhook đối chiếu secret do Telegram gửi, ID chat, loại người gửi và toàn bộ nội dung lệnh. Sự kiện từ bot hoặc chat khác được bỏ qua.
4. Máy chủ đưa một phản hồi vào hàng đợi, gắn với ID tin nhắn gốc. Telegram gửi lại cùng một sự kiện sẽ được nhận diện qua update ID. Để dừng luật, xóa nội dung lệnh trong cấu hình, hoặc gọi `deleteWebhook` nếu muốn ngừng toàn bộ sự kiện của bot.

## Theo dõi kết quả

| Trạng thái trong DB | Ý nghĩa và hành động |
|---|---|
| scheduled | Chờ tới giờ, chờ nền tảng xử lý container, hoặc chờ hết giới hạn tần suất. |
| sending | Một tiến trình đang giữ quyền gửi đích này. |
| awaiting_manual | Đã tới giờ giao. Người được phân quyền mở đúng tài khoản, đăng rồi xác nhận. |
| published | API trả về ID bài hoặc người dùng đã xác nhận đăng. Xem chi tiết để biết nguồn xác nhận. Với YouTube, video có thể ở chế độ riêng tư hoặc còn xử lý theo thiết lập. |
| failed | Có phản hồi từ chối hoặc bước trước khi đăng thất bại. Kiểm tra quyền, token, cấu hình, tệp và thử lại sau khi sửa. |
| needs_review | Lần gửi có kết quả chưa rõ. Kiểm tra tại nền tảng trước khi quyết định. Hệ thống không tự gửi lại. |
| cancelled | Lịch của đích này đã hủy. |

HTTP 429 được thử lại với thời gian chờ do nhà cung cấp chỉ dẫn và số lần thử hữu hạn. Nếu tiến trình mất điện sau khi có thể đã gửi một bài, bản ghi sẽ chuyển sang cần kiểm tra sau khi thời hạn giữ việc hết. Lịch quá giờ khi server tắt sẽ được xử lý lúc server chạy lại. Đặt giới hạn phù hợp tại nền tảng nếu gói API tính phí theo lượt gửi.

Khi đặt lịch API, hệ thống lưu dấu nhận diện tài khoản đích. Nếu nhận diện thay đổi hoặc lịch cũ được tạo trước khi có bước xác nhận này, máy chủ dừng trước khi gọi API. Mở lại lịch, kiểm tra đúng tài khoản và lưu lại. Lịch đã gửi yêu cầu xuất bản thì cần kiểm tra trực tiếp trên nền tảng trước khi xử lý.

**Tạm dừng một tài khoản.** Đặt `paused=yes` trong cấu hình riêng của tài khoản. Tới hạn, lịch lưu thời gian kiểm tra tiếp và giữ nguyên ID phiên nếu nền tảng đã bắt đầu xử lý tệp. Đổi thành `no` để tiếp tục ở lần kiểm tra kế tiếp, thường trong khoảng một phút kể từ lúc đích đã đến hạn. Thao tác này có hiệu lực ở lần xử lý tiếp theo. Bài đã được phía nền tảng nhận trước khi bật tạm dừng vẫn có thể xuất hiện. Các tài khoản khác vẫn chạy theo lịch của chúng.

## Đối chiếu dự án hiện có

Đã dùng phân tích JavaScript/TypeScript tĩnh của REA trên mã nguồn công khai của controller tích hợp Postiz. Các thao tác lấy lịch, lấy bài và tạo bài chuyển mã tổ chức vào lớp dịch vụ. Thiết kế tại đây kiểm tra phạm vi nhóm khi lấy tài khoản, lưu tệp và xử lý từng đích. Phần phát hành Postiz cũng ghi nhận tình huống phân biệt token bị từ chối với trường hợp có thể đã đăng. Hai trường hợp đó dẫn tới hai thao tác khác nhau trong lịch của Kênh Studio. [REA](https://github.com/morluto/rea) · [Controller Postiz](https://github.com/gitroomhq/postiz-app/blob/main/apps/backend/src/public-api/routes/v1/public.integrations.controller.ts) · [Lịch sử phát hành](https://github.com/gitroomhq/postiz-app/releases)

Mixpost thể hiện quy trình soạn bài, xếp lịch và cộng tác nhóm qua vai trò. Quy trình trong bản này cho phép một bài có nhiều đích, mỗi đích giữ định dạng, nội dung và trạng thái riêng để một lỗi ở kênh này không tạo bản đăng lại ở kênh khác. [Mixpost](https://github.com/inovector/mixpost)
