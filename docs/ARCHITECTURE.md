# Kiến trúc và kế hoạch tích hợp

## Phạm vi vận hành

Bản đầu chạy trên một máy chủ, dùng một ổ bền vững. Một nhóm có nhiều thành viên và nhiều tài khoản/kênh. Một người có thể thuộc nhiều nhóm với vai trò khác nhau. Mỗi đích đăng lưu tài khoản, định dạng, bản nội dung sau khi áp dụng mẫu, chế độ gửi, thời điểm và trạng thái riêng.

```mermaid
flowchart LR
  E[Người biên tập] --> V[Vue + PrimeVue]
  V -->|session cookie| H[Fastify HTTP API]
  H --> A[Auth, workspace, vault]
  H --> P[Thư viện và lịch]
  A --> DB[(SQLite WAL)]
  P --> DB
  M[Tệp media riêng] --- H
  Q[Worker lập lịch] --> DB
  Q -->|kiểm tra danh tính và hạn mức| AP[Adapter nền tảng]
  AP --> API[API chính thức]
  G[Agent Go trên máy trạm] -->|HTTPS và token thiết bị| H
  G --> O[OpenClaw theo lựa chọn người dùng]
```

## Các quyết định

| Lớp | Công nghệ và trách nhiệm | Cách kiểm tra |
|---|---|---|
| Frontend | Vue 3 SFC + TypeScript, Vite, PrimeVue, TanStack Vue Query; VeeValidate + Zod kiểm tra trường và thông báo lỗi. Composable gom hành vi dùng lại; component giữ trạng thái tương tác ngắn hạn. Dữ liệu server đi qua lớp API và bộ nhớ đệm có ranh giới theo session/workspace. | vue-tsc, ESLint, Vitest và Playwright trên trình duyệt thật |
| Backend | Fastify, các module nghiệp vụ trong cùng một tiến trình. Giao diện HTTP gọi service; module đăng chọn adapter qua registry. Cấu hình và quyền trong DB đọc khi sử dụng. Node phù hợp với các công việc chờ mạng; chọn dựa trên kiến trúc I/O và số thành phần vận hành. | Kiểm thử HTTP, khóa giao dịch, worker và phản hồi API giả lập |
| Persistence | SQLite WAL, prepared statement, transaction tạo bài và các đích cùng lúc, trạng thái gửi lưu trên đĩa. Upload stream xuống thư mục media giới hạn dung lượng theo workspace. | Kiểm thử khởi động lại, cô lập media và rollback |
| Agent | Binary Go tự chứa, poll HTTPS đi ra, ràng buộc workspace/người ghép và danh sách tài khoản. Có sáu target build. OpenClaw là tích hợp cục bộ tùy chọn. | gofmt, vet, Go test, thử kết nối binary trên hệ điều hành chạy test |
| Mở rộng | Platform mới có thể được thêm trong UI để soạn/giao thủ công. Muốn tự đăng cần adapter với URL cố định, quyền phù hợp, kiểm tra đầu vào và biên nhận. | Test adapter và ma trận năng lực trước khi bật chế độ API |

Không có số đo so sánh với React hay benchmark production tại đây. Muốn chọn giới hạn vận hành, cần đo P95 của HTTP, thời gian chờ hàng đợi, dung lượng media và mức sử dụng CPU trên phần cứng triển khai với tệp đại diện.

## Dòng dữ liệu và trạng thái

1. Nguồn TXT/CSV/JSON tạo bản nháp ngay hoặc theo lịch. Tệp tải lên thuộc workspace. Tại thời điểm xếp lịch, lưu bản nội dung riêng cho từng đích và dấu nhận diện cấu hình tài khoản.
2. Bộ lấy việc chọn đích đã đến hạn. Câu lệnh SQL nhận việc và cấp lease theo trạng thái; các lane không gửi hai việc đồng thời trên cùng tài khoản. Khi đang gửi lâu, worker gia hạn lease. Khi bị giới hạn tần suất, lưu thời gian chờ của tài khoản.
3. Đích thủ công chuyển sang `awaiting_manual`. Đích API ghi `published` sau biên nhận phù hợp, hoặc `failed` khi kết quả từ chối rõ ràng. Nếu mất kết nối sau khi có thể đã gửi, chuyển `needs_review`. Người vận hành đối chiếu với nền tảng để tránh đăng hai lần.
4. API nhiều bước như Facebook Reel và Threads lưu checkpoint trước lần xử lý tiếp. Đích đã cam kết gửi trên nền tảng không thể tùy ý sửa rồi gửi lại. Thay tài khoản đích, thay token nhập tay hoặc khôi phục DB cũ cần đối chiếu lại. Đây là hàng đợi có khả năng phục hồi; các nền tảng có ngữ nghĩa xác nhận khác nhau.
5. Worker dùng UTC, token được giải mã phía server để gửi tới nền tảng đã chọn. YouTube/X có đường làm mới OAuth; khi quyền hết hạn ở nền tảng khác cần cấp lại hoặc nhập token mới. Quyền OAuth thực được quyết định bởi tài khoản ứng dụng và quyết định của nền tảng.

## Nghiên cứu đã dùng

- Áp dụng vai trò Backend Architect để đặt ranh giới service/adapter và quyền của workspace. Dùng Reality Checker để tách kết quả kiểm thử giả lập, kết quả trình duyệt thật và xác nhận đăng thật. [Backend Architect](https://github.com/msitarzewski/agency-agents/blob/main/engineering/engineering-backend-architect.md) · [Reality Checker](https://github.com/msitarzewski/agency-agents/blob/main/testing/testing-reality-checker.md)
- Chạy REA CLI 6.10.1 trên source công khai `libraries/nestjs-libraries/src/integrations` của Postiz, checkout `6086870d668a1d471437261ebd2e6dc186108a30`. Evidence ID `ev_6a3c41fa9e2b7600f81505ff15a8cb6f2c2070e195e99de90dabbb5023a68bbc`. Trong thư mục có 36 file `*.provider.ts` dưới `social`, một integration manager và một service làm mới token. Từ đó chọn registry + adapter riêng, tách refresh khỏi compose và snapshot đích tại lúc lập lịch. Mã ứng dụng ở đây được viết riêng. [REA](https://github.com/morluto/rea) · [Source Postiz đã khảo sát](https://github.com/gitroomhq/postiz-app/tree/6086870d668a1d471437261ebd2e6dc186108a30/libraries/nestjs-libraries/src/integrations)
- Dùng cấu trúc design tokens cho màu, khoảng cách, chữ và trạng thái trong DESIGN.md. Đối chiếu hướng dẫn Impeccable và UI UX Pro Max cho mật độ lịch, tương phản, phản hồi khi thao tác và bố cục trên điện thoại. [DESIGN.md](../DESIGN.md) · [Google Labs DESIGN.md](https://github.com/google-labs-code/design.md) · [Impeccable](https://github.com/pbakaus/impeccable) · [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)
- Với Vue, dùng composable cho hành vi tái sử dụng, cache theo query key, mutation để làm mới dữ liệu sau thay đổi, schema cho đầu vào và dialog của thư viện UI. [Vue composables](https://vuejs.org/guide/reusability/composables.html) · [TanStack Vue Query](https://tanstack.com/query/latest/docs/framework/vue/overview) · [VeeValidate và Zod](https://vee-validate.logaretm.com/v4/integrations/zod-schema-validation/) · [PrimeVue](https://primevue.org/)

## Mốc phát triển và điều kiện nghiệm thu

| Mốc | Kết quả |
|---|---|
| 1. Nền tảng dùng chung | Tạo workspace, mời thành viên, kết nối nhiều kênh, lưu khóa mã hóa và đổi cấu hình qua UI |
| 2. Quy trình biên tập | Nạp kho bản nháp, tải media, chọn mẫu dùng chung hoặc từng kênh, sửa và lập lịch đơn/lặp |
| 3. Xuất bản và tương tác | Bộ adapter trong danh mục, đối chiếu ID, chống gửi trùng, webhook Telegram, bình luận/trả lời theo khả năng từng kênh |
| 4. Vận hành máy trạm | Ghép máy, thu hồi quyền, giới hạn tài khoản, heartbeat và chuẩn bị bản nháp với OpenClaw |
| 5. Nghiệm thu trên tài khoản thật | Người vận hành điền khóa và callback, kiểm tra App Review/quyền ứng dụng, thử một bài riêng tư hoặc kênh thử, kiểm tra lại ID và trạng thái trên nền tảng. Lặp lại cho mỗi nhà cung cấp/kênh. |
| 6. Mở rộng nguồn và tải xử lý | Nếu cần dựng clip/phụ đề tự động, thêm worker media riêng có ngân sách CPU, dung lượng, thời gian và bước duyệt. Với tải vượt một VPS, đo tải thực rồi thiết kế lại hàng đợi và object storage dùng chung. |

Xem từng loại bài, trường cấu hình và đường dẫn chính thức ở [ma trận nền tảng](PLATFORMS.md).

