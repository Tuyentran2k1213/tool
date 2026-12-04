# Qwen4-35B-A3B trên máy agent

Studio gửi tác vụ biên tập tới máy đã ghép. Máy chạy mô hình và trả lại văn bản để Studio tạo bản nháp. Khi chỉ suy luận trên máy, mô hình có thể chạy ngoại tuyến sau khi tải. Lúc nhận việc và trả bài, agent cần kết nối với máy chủ Studio.

## Chọn bản theo phần cứng

- **Bản gốc trên vLLM.** Theo cấu hình của vLLM, riêng trọng số FP8 chiếm 39,7 GB bộ nhớ GPU và bảng n-gram chiếm 20,5 GB RAM máy chủ. Với BF16, hai con số là 72,7 GB và 41 GB. Cần thêm bộ nhớ cho lúc chạy. [Thông số của vLLM](https://recipes.vllm.ai/Qwen/Qwen4-35B-A3B)
- **Ollama** cung cấp `qwen4:35b-a3b`. Bản Q4_K_M có dung lượng tải khoảng 37 GB. [Các bản trên Ollama](https://ollama.com/library/qwen4/tags)
- **llama.cpp** có thể chia trọng số giữa GPU và RAM, đồng thời đọc bảng n-gram từ SSD. Unsloth mô tả cấu hình 18 GB RAM cho bản 3-bit với cách nạp phù hợp. Với máy đang dùng bộ nhớ cho phần mềm khác, có thể thử UD-IQ1_S. Hai tệp của bản này chiếm khoảng 21,3 GB trên ổ đĩa. Bản nén mạnh có thể giảm chất lượng câu chữ. Hãy nghe và duyệt Reel mẫu trước khi kích hoạt lịch. [Bản GGUF và hướng dẫn Unsloth](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF)
- Qwen phát hành trọng số theo Apache 2.0. Khi đọc cấu hình, A3B chỉ số tham số hoạt động mỗi token. Bộ nhớ còn phụ thuộc phiên bản nén, độ dài ngữ cảnh, số yêu cầu song song và bộ nhớ trống. [Công bố của Qwen](https://huggingface.co/Qwen/Qwen4-35B-A3B)

## Chọn ổ cho mô hình và llama.cpp trên Windows x64

Tải hai tệp [install-qwen4.ps1](../scripts/install-qwen4.ps1) và [start-qwen4.ps1](../scripts/start-qwen4.ps1) vào cùng một thư mục. Trong PowerShell, chạy `.\install-qwen4.ps1 -InstallRoot 'E:\AI Tools'`, hoặc bỏ tham số để nhập ổ khi chạy. Bộ cài lưu cả llama.cpp và hai tệp GGUF trong thư mục con `kenh-qwen4`, kiểm tra SHA-256 rồi in lệnh mở mô hình. Riêng hai tệp trọng số chiếm 21,3 GB. Chọn lại cùng nơi để dùng những tệp đã tải. Laptop hiện tại đã có bộ này ở `D:\tools\kenh-qwen4`. Có thể chọn ổ cho agent Studio riêng khi ghép máy.

## Windows với llama.cpp

1. Tải llama.cpp cho Windows có hỗ trợ Qwen4. Tải đủ hai tệp GGUF cùng thư mục `UD-IQ1_S` trên Hugging Face vào ổ SSD và giữ tên gốc. [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) · [Hai tệp mô hình](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/tree/main/UD-IQ1_S)
2. Chạy lệnh dưới đây trong PowerShell, thay đường dẫn bằng vị trí trên máy. Giữ cửa sổ mở trong giờ xử lý bài. Dùng Ctrl+C khi muốn giải phóng bộ nhớ. Mặc định đưa 14 lớp lên GPU, xử lý một yêu cầu mỗi lần, ngữ cảnh 8192 token và chỉ lắng nghe trên máy này. Sau 120 giây rảnh, máy chủ cho mô hình ngủ để giải phóng bộ nhớ. Yêu cầu kế tiếp sẽ nạp lại mô hình.

   ```powershell
   .\scripts\start-qwen4.ps1 -LlamaServer 'D:\tools\kenh-qwen4\runtime\llama-server.exe' -ModelPath 'D:\tools\kenh-qwen4\weights\UD-IQ1_S\Qwen4-35B-A3B-UD-IQ1_S-00001-of-00002.gguf'
   ```

3. Vào **Studio → Tự động hóa → Dịch vụ AI → AI trên máy agent đã ghép → Cấu hình**. Chọn máy, chọn **LM Studio / llama.cpp cục bộ** rồi bấm **Chọn Qwen4-35B-A3B**.
4. Trong thư mục chứa `device.json` của máy đã ghép, chạy `.\kenh-agent.exe ai lmstudio qwen4:35b-a3b`. Lưu cấu hình rồi chọn nhà cung cấp này cho quy trình. Dùng **Chạy ngay** để thử một bản nháp.
5. Nếu agent báo sai tên mô hình, mở `http://127.0.0.1:1234/v1/models` trên máy agent và kiểm tra tên `qwen4:35b-a3b`. Nếu cổng đang có dịch vụ khác, kiểm tra cấu hình dịch vụ đó trước khi chạy thêm. Nếu Vulkan báo thiếu VRAM, giảm số lớp trên GPU bằng tham số như `-GpuLayers 8`. Khi thiếu bộ nhớ cho ngữ cảnh, thử giảm `-ContextSize` cho tác vụ ngắn.

## Máy dùng Ollama

Chạy `ollama pull qwen4:35b-a3b` trên máy agent. Trong Studio, chọn **Ollama cục bộ → Chọn Qwen4-35B-A3B**. Chạy lệnh Studio hiển thị, ví dụ `.\kenh-agent.exe ai ollama qwen4:35b-a3b` trên Windows. Chỉ tải bản của công cụ bạn chọn.

## Kết quả thử trên laptop Windows

Với i7-13650HX, RTX 4060 Laptop 8 GB, RAM 24 GB và bản UD-IQ1_S, agent thật đã nhận tác vụ soạn caption rồi gửi lại tiêu đề và nội dung tiếng Việt vào hàng chờ duyệt trong 42,9 giây. Đây là một mẫu ngắn, 172 token đầu vào và 58 token đầu ra. Cấu hình tự phân bổ lớp lên GPU ban đầu gặp lỗi thiếu VRAM. Cấu hình 14 lớp trong script đã chạy được. Bản nháp có lẫn một từ tiếng Anh nên vẫn nên đọc lại trước khi đăng.
