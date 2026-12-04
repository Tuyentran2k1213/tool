# Tự lấy nguồn, biên tập và lên lịch

Mở **Tự động hóa** bằng tài khoản chủ nhóm hoặc quản trị viên. Quy trình chạy tại server ngay cả khi bạn đóng trình duyệt. Biên tập viên có thể duyệt, sửa nội dung từng đích và chọn giờ đăng. Mỗi workspace có bộ nguồn, quyền đọc, model, hạn mức và hàng đợi riêng.

## Chạy khi tắt AI

Trong **Tự động hóa → Quy trình → Biên tập và đăng**, công tắc **Dùng AI ngôn ngữ** điều khiển nhà cung cấp ngôn ngữ. Nguồn, hashtag, mẫu tài khoản, FFmpeg, lịch và duyệt chạy độc lập. Khi bật dịch nhưng muốn giữ nguyên bài nguồn, tắt riêng **Dùng AI viết lại bài**.

| Công việc | Cách chạy không gọi model | Khi nào cần model |
| --- | --- | --- |
| Bài viết | Giữ nguyên nội dung nguồn, áp mẫu tài khoản và hashtag | Viết lại theo chỉ dẫn tự do hoặc dịch tự động |
| Phụ đề | Dùng cues có sẵn hoặc dán SRT tiếng Việt kèm ID/URL đúng của bài. Bật **Chỉ dùng phụ đề có sẵn**. Có thể giữ nguyên ngôn ngữ nguồn | Nhận diện lời nói khi thiếu cues cần ASR. Tự dịch sang tiếng Việt từ cues nước ngoài cần AI ngôn ngữ |
| Video bình luận | Chọn **Thẻ chữ, không giọng đọc** để dựng MP4 và phụ đề bằng thời gian đọc ước tính | Đọc bằng giọng tổng hợp cần VieNeu-TTS trên máy chủ dựng video |
| Lồng tiếng Việt | Cung cấp lời Việt đã căn thời gian để bỏ bước dịch và ASR | Tạo âm thanh giọng Việt mới vẫn cần TTS |

**AI trên máy agent.** Ghép máy ở **Máy kết nối**. Trong **Tự động hóa → Dịch vụ AI**, chọn **AI trên máy agent đã ghép**, máy, chế độ, tên model và hạn mức. Chạy lệnh hiển thị trong thư mục chứa bản agent mới và `device.json`. Giữ cửa sổ worker mở, rồi chọn nhà cung cấp này ở quy trình. Khi nâng cấp agent cũ, dừng tiến trình, thay binary đúng hệ điều hành/kiến trúc ở thư mục đã ghép, giữ `device.json`, rồi chạy lại.

| Chế độ | Ví dụ đối số sau tên binary | Điều kiện |
| --- | --- | --- |
| Ollama | `ai ollama qwen3:4b` | Tải model trên máy và bật Ollama ở cổng 11434 |
| LM Studio | `ai lmstudio ten-model` | Bật Local Server ở cổng 1234, nhập tên model mà server công bố |
| Hermes Agent | `ai hermes hermes-agent` | Gateway trên máy đã ghép, khóa cục bộ và tên do `/v1/models` công bố. [Thiết lập Hermes](HERMES.md) |
| Codex CLI | `ai codex default` | Cài Codex CLI hiện hành trong PATH và đăng nhập bằng tài khoản của chủ máy. Mỗi yêu cầu chạy trong thư mục tạm với công cụ tắt. Văn bản được gửi đến OpenAI và dùng hạn mức tài khoản |
| Có người hỗ trợ | `ai assisted manual` | Agent tạo `prompt.txt` cho ứng dụng cá nhân (ví dụ Claude Pro) và chờ bạn lưu `answer.json` cùng thư mục trong bốn phút |

Chỉ máy đã chọn trong workspace nhận đề bài. Lỗi kết nối, hết hạn hoặc JSON không hợp lệ đưa bài vào Kết quả chạy để thử lại. Bản xem thử giữ AI ngôn ngữ ở chế độ tắt. [Codex non-interactive](https://developers.openai.com/codex/noninteractive/) · [Ollama Chat](https://docs.ollama.com/api/chat) · [LM Studio](https://lmstudio.ai/docs/developer/openai-compat) · [Điều kiện dùng Claude Code](https://code.claude.com/docs/en/legal-and-compliance)

## Chọn chủ đề cho từng đích

Ở mỗi đích trong quy trình, mở **Chủ đề và hashtag của đích này**. Từ khóa khớp ít nhất một cụm trong tiêu đề hoặc nội dung gốc, không phân biệt chữ hoa và dấu tiếng Việt. Hashtag đầu vào phải có đủ và khớp nguyên thẻ. Hashtag đầu ra được bổ sung sau khi áp phong cách và kiểm tra lại lúc duyệt.

| Đích | Từ khóa nguồn | Hashtag nguồn | Hashtag đầu ra |
| --- | --- | --- | --- |
| GTA | GTA, GTA6, Grand Theft Auto | Để trống | #GTA |
| Tổng hợp | Để trống | Để trống | Để trống |
| Chính trị và sự kiện | bầu cử, quốc hội, election, parliament | #WorldNews nếu nguồn thường dùng thẻ này | #ThờiSự |

Quy trình áp dụng các điều kiện trước khi gọi AI, dựng tệp và xếp bài. Danh sách từ khóa cần phản ánh ngôn ngữ của nguồn. Mỗi quy trình dùng chung thứ tự và hạn mức số bài. Tạo quy trình riêng nếu từng Page cần hạn mức hoặc xếp hạng riêng. Lặp lại cấu hình nếu có nhiều quy trình gửi đến cùng Page.

## Nhập video Facebook khi đang xem

1. Trong **Nguồn nội dung**, thêm **Facebook · Page** với Page ID và token đọc do người quản lý Page cấp. Tạo quy trình dùng nguồn đó, chọn **Biên tập tệp nguồn**, xác nhận quyền sử dụng và chọn đích video.
2. Trong **Hướng dẫn bắt đầu → Lấy video Facebook đang xem**, tải ZIP, giải nén, mở `chrome://extensions`, bật chế độ nhà phát triển và nạp thư mục chứa `manifest.json`.
3. Mở liên kết đầy đủ của Reel, video hoặc bài Page có một video. Bấm biểu tượng Kênh Studio, kiểm tra workspace và quy trình, chọn **Lấy video để duyệt**. Hoặc mở quy trình và dán link ở **Dựng thử để duyệt**.
4. Trong **Kết quả chạy**, mở bản dựng để xem, tải MP4 hoặc duyệt theo lịch. Lệnh từ tiện ích luôn tạo bản chờ duyệt. Theo dõi Page hằng ngày dùng chính quy trình đó với chế độ duyệt hoặc tự đăng đã chọn.

Máy chủ lấy tệp qua trường `source` trên Graph Video khi Meta cấp quyền. API có thể không cung cấp tệp cho video riêng tư, nhạc bị giới hạn hoặc bài có nhiều video. Khi đó dùng tệp gốc từ chủ sở hữu và gắn đúng ID hoặc URL bài nguồn. Tiện ích chỉ chuyển đường dẫn bài đang xem. [Tài liệu Graph Video](https://developers.facebook.com/docs/graph-api/reference/video/)

## Từ nguồn đến hàng chờ từng tài khoản

1. Trong **Phong cách**, tạo hai mẫu `Tin nhanh · {body}` và `{body} Bạn sẽ tham gia chứ?`. Gán lần lượt cho kênh X “Bản tin Game” và nhóm “Cộng đồng Game” trong **Tài khoản kênh**. Mở **Kho bài viết → Hàng chờ theo tài khoản**, lưu khung giờ 09:00 cho X và 19:30 cho nhóm vào các ngày cần đăng. [Xem ảnh lịch tuần](../frontend/public/guide/account-hours.png)
2. Trong **Tự động hóa → Nguồn nội dung**, thêm nguồn của bạn. Ví dụ dùng **Feed JSON của nhà xuất bản** với URL thật do ban tổ chức cung cấp. Chọn **Mới nhất** cho feed thông thường hoặc **Nổi bật** nếu feed cung cấp điểm. [Xem ảnh địa chỉ nguồn](../frontend/public/guide/source-address.png)
3. Tạo quy trình và bật lịch. Ví dụ chọn **Theo chu kỳ**, mỗi 15 phút, **Nổi bật**, tìm trong 48 giờ, lấy 1 mục mỗi lượt. Với RSS bạn cũng có thể lấy tin mới hằng ngày lúc 07:00. Để phản ứng khi phát hiện bài mới, bật nguồn tương thích trong **Theo dõi** và chọn **Khi nguồn có bài mới**. [Xem ảnh cách chọn bài](../frontend/public/guide/source-ranking.png)
4. Chọn **Khung giờ riêng của từng tài khoản**. Chọn **Duyệt trước khi lên lịch** hoặc **Tự động đưa vào lịch**. Thêm hai tài khoản vào danh sách đích, chọn định dạng và cách gửi của từng tài khoản. Lưu quy trình. [Xem ảnh cấu hình xuất bản](../frontend/public/guide/publish-settings.png)
5. Trong chế độ duyệt, mở **Kết quả chạy → Duyệt kết quả**. Chỉnh từng bản rồi xác nhận. Một bài được duyệt lúc 08:00 có thể vào 09:00 và 19:30 cùng ngày nếu hai chỗ còn trống. Với tự động, việc chọn giờ diễn ra khi xử lý xong. Trên mỗi tài khoản, Studio bỏ qua các phút đã có bài và tạo một lịch riêng cho mỗi đích. Đích API gửi khi đến hạn, đích thủ công chờ thao tác đăng. [Xem ảnh hai phiên bản](../frontend/public/guide/review-versions.png)

Nếu cần hai chế độ duyệt khác nhau, tạo hai quy trình cùng nguồn, mỗi quy trình nhận một tài khoản. Muốn điều chỉnh lịch của bài đã xếp, mở bài trong Kho bài viết. Thay giờ tuần sẽ áp dụng cho các lần xếp tiếp theo.

## Ví dụ 1 · Mỗi sáng lấy tin từ một tài khoản X

1. Trong **Kênh**, thêm các tài khoản đích. Chọn mẫu riêng cho từng tài khoản, chẳng hạn mẫu dành cho Page là `{body}\n\nTheo dõi {account} để xem lịch thi đấu.` Dùng xuống dòng thực khi nhập mẫu.
2. Trong **Nguồn nội dung**, thêm **X · tài khoản**, nhập @username và token có quyền đọc. Chọn số mục đọc đủ cho sản lượng của nguồn. Khóa đọc nguồn và quyền đăng của tài khoản đích được cấu hình độc lập.
3. Trong **Dịch vụ AI**, chọn nhà cung cấp, mã model và giới hạn lượt gọi mỗi ngày. Dùng model chat nhận JSON. Chọn **Dùng nội dung nguồn** nếu đã có bản tiếng Việt để áp mẫu.
4. Trong **Quy trình**, chọn nguồn, đặt giờ 08:00 mỗi ngày theo giờ Việt Nam. Chọn **Mới nhất** để lấy theo ngày. Để lấy tin nổi bật, chọn **Hot**, khoảng tuổi 24 giờ và một bài mỗi lượt. Hot dùng số liệu của adapter hoặc thứ tự bảng xếp hạng gốc.
5. Thêm từng tài khoản đích. Ví dụ chọn Page ở chế độ API với chỉ dẫn “Hai câu ngắn, giữ số liệu”, và Facebook Group ở chế độ thủ công với chỉ dẫn “Giải thích cho người mới, kết bằng một câu hỏi”. Các chỉ dẫn có tác dụng khi chọn AI. Mẫu tài khoản được áp vào bản cuối ngay cả khi dùng nguyên văn.
6. Chọn chế độ duyệt và bấm chạy thử. Trong **Kết quả chạy**, mở bài, đối chiếu nguồn, chỉnh từng bản và duyệt. Có thể đặt giờ cụ thể hoặc dùng độ trễ của quy trình. Bài xuất hiện trong lịch với trạng thái riêng từng đích. Đích thủ công chờ người phụ trách hoàn tất trên nền tảng.
7. Bật quy trình để chạy hằng ngày. Khi bật cả quy trình và tự động xếp lịch, độ trễ bằng 0 sẽ chuyển bài thẳng sang hàng đợi gửi. Việc xuất hiện công khai còn phụ thuộc worker, quyền tài khoản, thời gian xử lý và xác nhận của nền tảng.

## Ví dụ 2 · Video game tiếng Trung, phụ đề và giọng Hải Đăng

Nguồn phù hợp nhất là **Feed JSON của nhà xuất bản** với ID ổn định, ngày phát hành, URL file video gốc và URL nhạc/tiếng game tách lời nếu có. Chủ kênh có thể cấp thêm phụ đề tiếng Việt hoặc tiếng gốc có thời gian. Ví dụ manifest và cách thiết lập từng nền tảng có trong [hướng dẫn nguồn](SOURCES.md).

1. Thêm host CDN của chủ kênh vào danh sách tên miền cấp tệp nếu khác host feed. Nếu dùng metadata từ YouTube, TikTok hoặc Douyin, có thể tải tệp gốc lên trong biểu mẫu quy trình và điền chính xác ID hoặc permalink của bài tương ứng. Feed có tệp cho từng bài phù hợp hơn cho vận hành hằng ngày.
2. Trong quy trình, bật xử lý media và xác nhận quyền biên tập. Chọn tiếng Trung hoặc tự nhận diện. Worker ưu tiên phụ đề có sẵn, dùng faster-whisper khi cần nhận diện tiếng nói. Chọn AI để dịch phụ đề ngoại ngữ. Khi nguồn đã có phụ đề đánh dấu `vi`, bước dịch được bỏ qua.
3. Chọn kết quả cần tạo theo bảng dưới. Chọn gắn phụ đề nếu muốn chữ hiện sẵn trong video. Worker lưu phụ đề SRT khi có lời thoại đã xử lý.
4. Với logo cố định, nhập tọa độ theo pixel của hình hiển thị đúng chiều. **Delogo** nội suy vùng đánh dấu từ các pixel bên cạnh. **Crop** giữ lại phần nằm trong hình chữ nhật. Áp dụng được cho ảnh và video. Logo chạy, dấu trong suốt trên chuyển động hoặc nhiều vị trí có thể để lại vệt. Hãy kiểm tra đầu ra trước khi dùng tự đăng cho toàn nguồn.
5. Chọn đích video, Reel hoặc Shorts. Mở kết quả dựng ngay trong bản duyệt. Kiểm tra tên riêng, độ khớp lời và hình, âm lượng nền, vùng logo và đúng tài khoản. Bản dựng được chia sẻ giữa các đích trong cùng quy trình. Nếu hai kênh cần bố cục hoặc âm thanh khác nhau, tạo hai quy trình.

| Âm thanh | Khi nào dùng | Kết quả |
| --- | --- | --- |
| Giữ gốc | Chỉ cần phụ đề hoặc sửa hình | Giữ bản phối âm gốc. |
| Lồng lên âm gốc | Chỉ có một track trộn sẵn | Giảm âm gốc lúc Hải Đăng nói. Tiếng game, nhạc và giọng cũ vẫn có thể nghe thấy. |
| Thay toàn bộ | Chỉ cần giọng Việt | Bỏ toàn bộ track tiếng gốc, dùng lời Việt căn theo từng câu. |
| Dùng nền đã tách | Cần bỏ lời cũ nhưng giữ game/nhạc | Trộn lời Việt với stem nền do chủ kênh cấp. Stem phải cùng video, cùng mốc thời gian. |

Worker mặc định dùng preset **Hải Đăng** của **VieNeu-TTS v3 Turbo**. Câu quá dài so với cảnh sẽ báo lỗi để tránh đọc quá nhanh. Mỗi lượt nhận tối đa 15 phút video, 120 câu và 256 MiB cho một tệp. ASR, tổng hợp tiếng và FFmpeg dùng tài nguyên server. Cụm trạng thái trong giao diện báo công cụ đã sẵn sàng. [VieNeu-TTS](https://github.com/pnnbao97/VieNeu-TTS) · [Model v3 Turbo](https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo) · [faster-whisper](https://github.com/SYSTRAN/faster-whisper)

Cách cài worker trên Windows, Linux và Docker, chuẩn bị model một lần và kiểm tra giọng đọc có trong [hướng dẫn media](MEDIA-WORKER.md).

## Theo dõi nhanh, chống trùng và xử lý lỗi

- Chọn **Theo chu kỳ**, từ 5 đến 1.440 phút. Ví dụ 5 phút tương đương tối đa 288 lượt kiểm tra cho một quy trình mỗi ngày. Một lần kiểm tra có thể cần nhiều yêu cầu tới API nguồn. Gói X, hạn mức YouTube hoặc quyền ứng dụng của chủ kênh có thể giới hạn nhịp này. TikTok Display API đọc các tài khoản đã cấp quyền. Douyin có feed do chủ kênh cung cấp và truy vấn danh sách ID đã được cấp quyền. [YouTube quota](https://developers.google.com/youtube/v3/determine_quota_cost) · [TikTok Display](https://developers.tiktok.com/docs/en/display-api-overview)
- Mỗi lượt xét cửa sổ tuổi bài, sắp theo quy tắc của nguồn rồi chọn tối đa số bài đã cấu hình. Bài ngoài số lượng chọn có thể được xét ở lượt sau nếu còn xuất hiện trong mẫu. Nguồn biến động nhanh có thể có bài trôi khỏi mẫu giữa hai lần kiểm tra. Bảng hot của nền tảng, lượt xem trong một kênh và điểm do chủ feed gửi là các tín hiệu khác nhau.
- Mỗi ID bài trên một nguồn chỉ tạo một mục cho mỗi quy trình. Hai quy trình riêng có thể chủ động tái sử dụng cùng một bài. Các lần kiểm tra chồng được gộp. Sau thời gian server tắt, lịch chạy một lượt đến hạn rồi tính thời điểm tiếp theo.
- **Lịch sử lấy nguồn** cho biết số mục đọc và số bài mới. **Kết quả chạy** lưu nội dung, tệp, lý do lỗi và ID bài được xếp lịch. Khi worker ngắt giữa lần xử lý, sau khi khóa công việc hết hạn mục chuyển sang lỗi để quản trị viên thử lại. Chỉ bấm xử lý lại sau khi sửa nguyên nhân. Bài đã vào lịch có thể huỷ riêng trong lịch hoặc trong **Vận hành**.
- Thay đổi nguồn hoặc cấu hình quy trình trong lúc dựng khiến hệ thống dừng trước bước xếp lịch của phiên bản cũ. Nếu một bản chờ duyệt đã cũ, quản trị viên có thể xử lý lại với cấu hình mới hoặc từ chối. Khi tắt quy trình, lịch đã chuyển sang hàng đợi đăng cần được quản lý riêng.
- Nội dung và tệp chiếm dung lượng của workspace. Hạn mức tệp đã lưu là 4 GiB mỗi workspace. Theo dõi dung lượng đĩa, sao lưu cả DB, thư mục media và khóa ứng dụng. Với đích cần tải file qua mạng, đặt đúng origin HTTPS công khai khi triển khai. Server cấp một liên kết có hạn 6 giờ cho đúng tệp của đúng tác vụ. YouTube nhận file bằng upload riêng. [Triển khai và sao lưu](../README.md)

## Chạy model chat cục bộ với Docker Compose

Dự án có profile tùy chọn `local-ai`. Chạy các lệnh sau trong thư mục dự án, thay `MODEL_ID` bằng model chat cục bộ phù hợp với RAM của server và nhập cùng mã ở giao diện. Model được lưu trong volume riêng. Profile chỉ mở dịch vụ trên loopback chung của Studio và tắt tính năng model cloud của Ollama. [Docker của Ollama](https://docs.ollama.com/docker) · [Chế độ local-only](https://docs.ollama.com/faq)

```sh
docker compose --profile local-ai up -d --build
docker compose exec ollama ollama pull MODEL_ID
docker compose exec ollama ollama list
```

## Ước lượng AI và chọn cách chạy

| Công việc | Lượt gọi model chat |
| --- | --- |
| Kiểm tra feed/API, xếp hạng, chống trùng, chạy lịch, crop/delogo | 0 |
| Áp mẫu lên bài có sẵn, phụ đề đã là tiếng Việt | 0 nếu chọn dùng nội dung nguồn |
| Viết lại một mục có nhiều đích | 1 yêu cầu cho toàn bộ biến thể của mục |
| Dịch phụ đề ngoại ngữ | 1 yêu cầu cho mỗi nhóm tối đa 24 câu |
| Tạo giọng Hải Đăng hoặc nhận diện lời bằng worker cục bộ | 0 lượt model chat, dùng CPU và RAM |

Ví dụ video có 48 câu tiếng Trung, cần dịch và soạn caption cho hai tài khoản, thường tốn **3 lượt chat** trước cache. Tổng tiền phụ thuộc model và độ dài input/output. Hệ thống đếm số lượt trước khi gửi, kể cả khi mất phản hồi, ghi token khi nhà cung cấp trả về, có hạn mức riêng cho quy trình và nhà cung cấp theo ngày Việt Nam. Kết quả hợp lệ trùng model, yêu cầu và dữ liệu được dùng lại trong workspace trong thời gian lưu cache. Các giới hạn này tính bằng lượt, ngân sách tiền đặt ở tài khoản nhà cung cấp.

Có thể cấu hình OpenAI, Gemini, Anthropic, xAI và Ollama trong giao diện bằng model ID của tài khoản. Với Ollama, chạy dịch vụ cùng network namespace với backend, tải model cục bộ một lần và nhập đúng tên. Endpoint cố định là loopback cổng 11434. Khi dùng Docker, localhost trong container là chính container đó; đặt Ollama cùng network namespace hoặc chạy hai dịch vụ trực tiếp trên cùng máy. Chất lượng dịch và văn phong phụ thuộc model và nguồn. Gemini có free tier cho một số model với giới hạn và điều khoản sử dụng dữ liệu riêng. [Ollama Chat](https://docs.ollama.com/api/chat) · [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) · [OpenAI Chat](https://platform.openai.com/docs/api-reference/chat/create) · [Anthropic Messages](https://platform.claude.com/docs/en/api/messages) · [xAI Chat](https://docs.x.ai/developers/rest-api-reference/inference/chat)
