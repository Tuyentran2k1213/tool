# Dùng Hermes Agent để biên tập trong Studio

Hermes nhận văn bản từ quy trình và dùng mô hình đã chọn trong Hermes để viết tiêu đề, caption, dịch phụ đề hoặc viết câu kết. VieNeu-TTS đọc lời thoại; FFmpeg của Studio ghép hình, nền và âm thanh. Lượt gọi được tính vào hạn mức AI của quy trình và workspace. Chọn mô hình Ollama chạy trên máy nếu muốn tránh phí gọi API mô hình. [Mô hình và chi phí Hermes](https://hermes-agent.nousresearch.com/docs/reference/faq)

## Trên máy chạy Hermes

1. Cài Hermes Agent và tạo profile riêng cho workspace bằng `hermes profile create studio`. Dùng `hermes -p studio model` để chọn nhà cung cấp và mô hình. Với Ollama, bật dịch vụ và tải mô hình trước. [Cài Hermes](https://hermes-agent.nousresearch.com/docs/getting-started/installation) · [Profile](https://hermes-agent.nousresearch.com/docs/user-guide/profiles)
2. Trong thư mục profile (thường là `~/.hermes/profiles/studio`), ghép các mục dưới đây vào `config.yaml`. Dùng một profile mới dành cho biên tập và để trống danh sách MCP, plugin bên ngoài. Mỗi bài dùng một yêu cầu riêng; Hermes có thể lưu lịch sử trên máy. [Cấu hình](https://hermes-agent.nousresearch.com/docs/user-guide/configuration) · [Bộ nhớ](https://hermes-agent.nousresearch.com/docs/user-guide/features/memory)

   ```yaml
   platform_toolsets:
     api_server: []
   memory:
     memory_enabled: false
     user_profile_enabled: false
   ```

3. Trong `.env` của **profile Hermes**, đặt `API_SERVER_ENABLED=true`, `API_SERVER_HOST=127.0.0.1`, `API_SERVER_PORT=8642` và `API_SERVER_KEY` bằng một khóa riêng do bạn tạo. Chạy `hermes -p studio gateway` và giữ gateway hoạt động. [API Server](https://hermes-agent.nousresearch.com/docs/user-guide/features/api-server)
4. Ghép máy ở **Studio → Máy kết nối**. Nếu đã ghép, dùng bản `kenh-agent` mới do Studio cung cấp (cùng hệ điều hành và kiến trúc), giữ nguyên `device.json`. Chạy worker trong cùng môi trường mạng với Hermes. Nếu cài Hermes trong WSL, có thể ghép agent Linux ngay trong WSL.
5. Trong terminal của worker, nhập cùng khóa `API_SERVER_KEY`. Khóa chỉ dùng cho kết nối loopback trên máy. Nếu đã đổi cổng trong Hermes, đặt cả `API_SERVER_PORT` ở terminal này.

   **PowerShell 7**
   ```powershell
   $env:API_SERVER_KEY = Read-Host 'Khóa Hermes' -MaskInput
   .\kenh-agent.exe ai hermes hermes-agent
   ```

   **Bash**
   ```bash
   read -rs -p 'Khóa Hermes: ' API_SERVER_KEY
   echo
   export API_SERVER_KEY
   ./kenh-agent ai hermes hermes-agent
   ```

## Trong Studio

1. Mở **Tự động hóa → Dịch vụ AI → AI trên máy agent đã ghép → Cấu hình**. Chọn máy, chọn **Hermes Agent**, nhập tên do gateway công bố tại `/v1/models` (thường là `hermes-agent`, profile riêng có thể dùng `studio`). Dùng đúng tên đó trong lệnh worker. Chọn hạn mức mỗi ngày và lưu.
2. Mở mẫu **Reel Threads hằng ngày → Biên tập bằng AI**. Bật soạn tiêu đề và caption; có thể bật thêm câu kết. Với quy trình đã có, chọn **Sửa quy trình → Dùng AI ngôn ngữ**, chọn nhà cung cấp **AI trên máy agent đã ghép** và đặt hạn mức quy trình lớn hơn 0. Bật viết lại nếu muốn tạo caption. Mỗi Reel thường dùng một lượt cho tiêu đề và các caption, thêm một lượt nếu tạo lời kết. Dịch phụ đề có thể dùng thêm lượt.
3. Thử bằng **Chỉ dựng một Reel ngay** hoặc **Chạy ngay** rồi mở **Kết quả chạy → Duyệt kết quả**. Nút **Dựng thử để duyệt** của trình sửa quy trình dùng văn bản gốc và tắt AI ngôn ngữ cho lượt đó. Khi nhập lời kết thủ công tại bước duyệt, Studio ưu tiên câu bạn nhập.

Nếu terminal báo **401/403**, kiểm tra khóa của đúng profile trong hai tiến trình. Nếu báo **không kết nối được**, kiểm tra gateway, cổng, môi trường chạy và trạng thái máy. Nếu báo **toolset**, kiểm tra lại profile dành cho biên tập, tắt các toolset đã quảng bá cho API server rồi khởi động lại gateway. Nếu gateway báo 404 ở `/v1/toolsets`, kiểm tra phiên bản Hermes có hỗ trợ endpoint đó. Nếu báo **tên model**, đối chiếu alias gateway, tham số cuối lệnh worker và trường Model trong Studio. Khi worker mất kết nối, xem lý do ở Kết quả chạy rồi thử lại sau khi máy sẵn sàng.
