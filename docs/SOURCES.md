# Lấy nội dung theo nguồn đã cấu hình

## Tải MP4 và Shorts không cần AI

1. Mở **Tự động hóa → Tải video**. Chọn YouTube, dán link video hoặc Shorts, chọn độ phân giải tối đa và xác nhận quyền sử dụng. Bấm **Tải vào Studio**. Lượt tải tiếp tục trên máy chủ nếu bạn đóng trang. Mở lại cùng workspace và bấm **Tải MP4** khi tệp sẵn sàng.
2. Để chạy định kỳ, tạo nguồn **YouTube · video hoặc Short (yt-dlp)** cho một video, hoặc dùng nguồn kênh/tìm kiếm YouTube hiện có cho danh sách cập nhật. Trong quy trình, bật **Biên tập tệp nguồn**, chọn độ phân giải và tài khoản đích. Khi tắt AI ngôn ngữ và giữ âm thanh gốc, Studio tải và biên tập video không cần model. Nguồn một link dùng oEmbed để đọc tiêu đề. Nguồn kênh/tìm kiếm vẫn cần quyền YouTube Data API đã cấu hình.
3. Nếu nhà xuất bản cho bạn URL HTTPS trỏ thẳng tới tệp, chọn **Link MP4 từ chủ video** trong màn tải. Máy chủ kiểm tra host, chữ ký tệp và luồng hình. Link của trang xem video không dùng được ở ô MP4 trực tiếp.
4. Để tải trên laptop, chọn **Máy cá nhân**. Tải script trong UI, cài các phụ thuộc được hướng dẫn rồi chạy lệnh hiện ra. Trên máy đã được cấp quyền, có thể chọn tệp cookie Netscape của chính bạn qua hộp thoại cục bộ hoặc dùng đối số `--cookie-file` trên máy đó. Script tạo bản sao tạm chỉ chứa cookie YouTube còn hiệu lực và dọn bản sao khi kết thúc. MP4 nằm trong thư mục chạy lệnh. Có thể tải tệp này vào **Biên tập tệp nguồn** và nhập đúng URL/ID bài.
5. Giới hạn Studio là 15 phút và 256 MiB. Các mức 360p, 480p, 720p và 1080p là trần chất lượng theo cạnh ngắn. Ví dụ 720p có thể là 1280 × 720 đối với video ngang hoặc 720 × 1280 đối với Shorts dọc. Nếu YouTube yêu cầu xác minh trên VPS, bấm **Dùng link MP4 gốc của chủ video** ở lượt tải và nhập link do chủ nguồn cung cấp. Khả năng tải phụ thuộc định dạng, quyền và quyết định của nền tảng đối với máy đang kết nối. Với video bị gỡ, đang live hoặc yêu cầu xác minh, xem trạng thái của lượt tải và dùng bản gốc nếu có. Lượt tải thành công được dùng lại trong cùng workspace khi URL và mức chất lượng trùng nhau.

Studio dùng yt-dlp để lấy video, FFmpeg để ghép hình và tiếng, và ffprobe để kiểm tra đầu ra. Trang YTSave cũng công bố các trường hợp nguồn bị giới hạn. [yt-dlp](https://github.com/yt-dlp/yt-dlp) · [YTSave](https://app.ytsave.to/vi2/)


Nguồn **Trang web công khai (crawl HTML)** đọc trực tiếp từ trang tác giả, chuyên mục hoặc kênh công khai. [Thiết lập và đọc thử HTML](WATCH.md#crawl-html-từ-trang-công-khai)

Trong **Tự động hóa**, tạo một nguồn trong đúng workspace. Chọn loại nguồn, nhập địa chỉ hoặc ID, rồi lưu khóa đọc của nguồn. Sau đó tạo quy trình dùng nguồn này, chọn cách xếp hạng, khoảng tuổi bài, số mục mỗi lượt và kênh đích. Bắt đầu bằng chế độ duyệt để kiểm tra nội dung, tệp và tài khoản nhận bài lần đầu.

Một nguồn xác định nơi tìm bài. Tài khoản đích xác định nơi đăng. Ví dụ, để theo dõi ba kênh YouTube cùng chủ sở hữu, tạo ba nguồn theo từng handle. Nếu chủ kênh cần cung cấp video gốc, âm thanh hoặc phụ đề, họ có thể cấp một feed HTTPS dùng cho cả ba kênh. Feed gốc và kết quả API là những nguồn riêng. Với nguồn YouTube, quy trình có thể tự tải video có quyền truy cập. Để cung cấp tệp gốc cho một bài tìm qua API, tải tệp vào workspace rồi gắn **ID hoặc liên kết chính xác của bài** trong cấu hình quy trình.

## Chọn nguồn

| Nguồn | Điền vào biểu mẫu | Kết quả và cách xếp hạng |
| --- | --- | --- |
| YouTube • video hoặc Short (yt-dlp) | Link xem video, link Shorts hoặc youtu.be | Đọc tiêu đề qua oEmbed. Tải MP4 trong quy trình biên tập khi YouTube cấp quyền truy cập cho máy tải. |
| YouTube • kênh | Channel ID bắt đầu bằng UC hoặc @handle, cùng apiKey hoặc accessToken | Tra playlist uploads của kênh rồi đọc mô tả, ngày và lượt xem. Mới nhất lấy theo ngày. Hot xếp theo lượt xem trong tối đa 50 video gần nhất. [Channels](https://developers.google.com/youtube/v3/docs/channels/list) · [PlaylistItems](https://developers.google.com/youtube/v3/docs/playlistItems/list) |
| YouTube • tìm kiếm | Từ khóa, khóa đọc, windowDays từ 1 đến 365, regionCode tùy chọn | Cửa sổ tìm kiếm mặc định 7 ngày. Khi chạy quy trình, sử dụng cửa sổ nhỏ hơn giữa cấu hình nguồn và khoảng tuổi bài đã làm tròn lên theo ngày. Google trả kết quả theo ngày hoặc lượt xem. Tìm kiếm và thống kê dùng các yêu cầu API riêng. [Search](https://developers.google.com/youtube/v3/docs/search/list) · [Videos](https://developers.google.com/youtube/v3/docs/videos/list) |
| YouTube • phổ biến | Mã vùng như VN, khóa đọc | Giữ vị trí YouTube trả về từ bảng mostPopular theo vùng. Chọn Hot cho quy trình. Hạn mức tính theo API/project. [Videos](https://developers.google.com/youtube/v3/docs/videos/list) · [Hạn mức](https://developers.google.com/youtube/v3/determine_quota_cost) |
| X • tài khoản | @username hoặc id:123 và bearerToken hoặc accessToken được cấp quyền đọc | Lấy bài gốc của tài khoản, loại bài trả lời và đăng lại. Hot cộng like, reply, repost và quote trong tối đa 50 bài được trả về. ID dạng số bỏ qua bước tra username. [User timeline](https://docs.x.com/x-api/posts/timelines/introduction) |
| X • tìm kiếm gần đây | Truy vấn X, cùng token có quyền Recent Search | Tìm trong tập bài gần đây của X. Hot tính tổng tương tác trên tối đa 50 kết quả truy vấn. Kiểm tra quyền, hạn mức và ngân sách project X trước khi bật lịch. [Recent Search](https://docs.x.com/x-api/posts/search/introduction) |
| Facebook • Page | ID Page dạng số, accessToken đọc Page và apiVersion nếu cần | Đọc published_posts của Page. Hot lấy tổng reactions, bình luận và lượt chia sẻ trong tối đa 50 kết quả. Dùng Page token và các quyền đọc phù hợp như pages_read_engagement, pages_read_user_content. Truy cập Page khác có thể cần Meta duyệt Page Public Content Access. Reels có API liệt kê riêng. [Published Posts](https://developers.facebook.com/docs/graph-api/reference/page/published_posts/) · [Quyền Page](https://developers.facebook.com/docs/graph-api/reference/page/feed/) · [Page Post](https://developers.facebook.com/docs/graph-api/reference/page-post/) |
| Threads • hồ sơ | me với token của chủ hồ sơ, hoặc @username công khai với quyền discovery | Đọc bài mới qua me/threads hoặc profile_posts. Xin threads_basic cho tài khoản của mình và threads_profile_discovery khi cần đọc hồ sơ công khai. [Bộ tài liệu chính thức của Meta](https://www.postman.com/meta/threads/documentation/dht3nzz/threads-api) |
| Threads • tìm kiếm | Từ khóa và accessToken có threads_keyword_search | TOP giữ thứ tự do Threads trả về. RECENT lấy bài mới theo từ khóa. [Bộ tài liệu chính thức của Meta](https://www.postman.com/meta/threads/documentation/dht3nzz/threads-api) |
| TikTok • tài khoản đã cấp quyền | me hoặc Open ID của người đã kết nối, cùng user accessToken | Display API đọc video công khai của chủ token với video.list. Khi nhập Open ID, hệ thống xác nhận bằng user.info.basic. Hot so sánh lượt xem trong tối đa 20 video mới. [Display API](https://developers.tiktok.com/doc/display-api-get-started/) · [Video List](https://developers.tiktok.com/doc/tiktok-api-v2-video-list/) |
| Douyin • video được cấp quyền | Open ID chủ kênh, accessToken hợp lệ cho API miniapp và 1–20 itemIds | Miniapp doanh nghiệp có quyền ma.video.bind truy vấn các ID chủ kênh cung cấp. Sắp theo thời gian hoặc lượt xem của tập đó. Bỏ qua video có thời gian tạo bằng 0. [Tài liệu Douyin](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/server/basic-abilities/video-id-convert/user-video-data/) |
| Douyin • feed từ chủ kênh | URL feed JSON và feedToken tùy chọn | Phù hợp khi chủ kênh duy trì danh sách bài Douyin mới, bài đề xuất hoặc cung cấp bản video gốc. Hot dùng điểm do chủ kênh gửi. |
| RSS / Atom | URL HTTPS và feedToken tùy chọn | Đọc tiêu đề, nội dung, ngày, liên kết, tệp enclosure và ảnh media:thumbnail. Muốn chạy Hot, nhà xuất bản cần thêm phần tử score dạng số vào mỗi mục tham gia xếp hạng. [RSS 2.0](https://www.rssboard.org/rss-specification) · [Atom](https://www.rfc-editor.org/rfc/rfc4287) |
| Feed JSON | URL HTTPS và feedToken tùy chọn | Đọc mảng bài hoặc đối tượng có items. Hỗ trợ các trường JSON Feed 1.1 như content_text, content_html, date_published, attachments, cùng trường bổ sung cho tài liệu gốc bên dưới. [JSON Feed](https://www.jsonfeed.org/version/1.1/) |

Mỗi lượt lấy từ 1–50 mục, mặc định 10, trong giới hạn của từng API. Với feed, hệ thống xét tối đa 100 mục đầu. Các adapter chỉ đọc trang kết quả đầu tiên. Bài cũ ngoài mẫu có thể bị bỏ qua khi nguồn đăng nhanh hơn chu kỳ quét. Chọn chu kỳ, số mục và khoảng tuổi bài phù hợp với sản lượng của nguồn. Quy trình cần ngày phát hành hợp lệ để quyết định mục có nằm trong khoảng đã chọn. Giữ nguyên ID qua các lần cập nhật để hệ thống nhận ra bài cũ.

## Feed có tệp gốc và phụ đề

Ví dụ dưới đây mô tả video được studio cấp quyền chuyển ngữ. Thay tên miền, nội dung và thời gian bằng dữ liệu thật. Đặt feed trên HTTPS. Nếu máy chủ feed và máy chủ tệp khác nhau, thêm chính xác tên miền máy chủ tệp vào **Host media được phép**. Trong ví dụ này, feed ở studio.example.org và danh sách cho phép có media.studio.example.org. Host của chính feed luôn được chấp nhận.

~~~json
{
  "items": [
    {
      "id": "studio-clip-042",
      "title": "Một buổi sáng tại xưởng",
      "content_text": "Ghi chép hậu trường của tác giả.",
      "url": "https://studio.example.org/clip/042",
      "date_published": "2026-11-28T08:30:00+07:00",
      "score": 37,
      "mediaUrl": "https://media.studio.example.org/originals/042.mp4",
      "mediaMime": "video/mp4",
      "imageUrl": "https://media.studio.example.org/covers/042.jpg",
      "stemUrl": "https://media.studio.example.org/audio/042-game-background.wav",
      "transcriptLanguage": "vi",
      "transcript": "Chúng tôi bắt đầu lúc trời vừa sáng.",
      "cues": [
        { "start": 0.4, "end": 2.8, "text": "Chúng tôi bắt đầu lúc trời vừa sáng." }
      ]
    }
  ]
}
~~~

- **ID, ngày và điểm**. ID ổn định hoặc liên kết bài ổn định được dùng để nhận diện bài. Với Hot, ghi score là số hữu hạn lớn hơn hoặc bằng 0, cùng một cách tính cho cả feed. Mục thiếu điểm được bỏ qua. Nếu feed có bài nhưng tất cả đều thiếu điểm, lượt quét báo lỗi để quản trị viên sửa.
- **Nội dung chữ**. title và content_text dùng trực tiếp để soạn bài. Nếu cung cấp HTML, hệ thống chuyển về văn bản. Với quy trình viết bài có gắn link, chỉ cần nội dung, ngày và URL bài.
- **Video, ảnh, âm thanh**. mediaUrl dẫn đến tệp gốc. Có thể dùng attachments của JSON Feed với url và mime_type. imageUrl dùng cho ảnh đại diện hoặc tác vụ ảnh. stemUrl là tệp nhạc nền hoặc tiếng trò chơi đã tách lời thoại, do chủ nguồn cung cấp để ghép cùng giọng thuyết minh mới. Với YouTube, Studio có thể dùng yt-dlp để lấy video từ liên kết. Với TikTok, Douyin và Threads, cấu hình feed hoặc gắn tệp gốc của chủ nguồn nếu API chỉ trả về liên kết trang xem.
- **Phụ đề**. Mỗi cue chứa start và end theo giây, cùng text, xếp theo thời điểm bắt đầu. Nếu khai transcriptLanguage là vi, dùng văn bản tiếng Việt tại từng cue. Khi cần dịch từ tiếng khác, điền mã của tiếng đang nói. Transcript dạng đoạn văn cung cấp ngữ cảnh biên tập. Phụ đề đồng bộ cần cue hoặc một lượt nhận dạng giọng nói.
- **Thông tin đăng nhập**. Nhập feedToken trong ô khóa riêng. Kênh Studio gửi Bearer token khi tải feed trên đúng origin ban đầu. Các tệp và stem được tải riêng. Máy chủ media cần phục vụ URL tải được qua HTTPS hoặc URL ký có thời hạn đủ cho bước dựng. Người có quyền xem dữ liệu nguồn có thể đọc URL đã ký.

## Giới hạn mạng và xử lý lỗi

Feed có hạn 1 MiB và 20 giây. Mỗi kết nối API chính thức dùng timeout 20 giây và hạn phản hồi 1 MiB. Tệp media tối đa 256 MiB, với 180 giây cho toàn bộ chuỗi tải. Tải tệp kiểm tra kích thước khi nhận và kiểm tra chữ ký đầu tệp cho PNG, JPEG, WebP, MP4, MOV, WebM, WAV, MP3, Ogg và FLAC. Việc giải mã toàn bộ tệp diễn ra ở bước xử lý media. Tệp lỗi đang tải được xóa.

Máy chủ chỉ tải feed qua HTTPS cổng tiêu chuẩn, xác thực chứng chỉ TLS, kiểm tra mọi địa chỉ DNS rồi kết nối vào địa chỉ đã kiểm tra. Áp dụng lại các kiểm tra với từng lần chuyển hướng, tối đa ba lần. Khi tải media, từng đích chuyển hướng cũng phải thuộc danh sách tên miền được phép. Tên miền nội bộ, địa chỉ IP viết trực tiếp, URL nhúng mật khẩu, XML có DTD và phản hồi nén của publisher bị từ chối.

Nếu API từ chối yêu cầu, hãy kiểm tra quyền đọc, tài khoản gắn token, thời hạn token và ngân sách của project. Khi đổi máy chủ feed dùng token, nhập lại token cho máy chủ mới. Nếu báo sai định dạng media, mở URL bằng một phiên có cùng quyền như máy chủ tải để xác nhận nó trả trực tiếp tệp thay vì trang đăng nhập. Mục đã phát hiện được lưu cùng URL nguồn để người duyệt có thể đối chiếu quyền sử dụng.
