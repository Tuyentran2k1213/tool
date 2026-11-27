# Việt hóa ảnh và video trên server

Worker nhận file media cục bộ đã chọn trong không gian làm việc. Một lượt dựng video có thể gắn phụ đề, chỉnh một vùng hình ảnh và phối thuyết minh. Đầu ra là MP4 dùng H.264/AAC, ảnh PNG hoặc khung xem trước JPEG. Cùng một công việc trả thêm phụ đề SRT dưới dạng văn bản.

## Chọn cách xử lý âm thanh

| Chế độ | Nguồn âm thanh | Khi dùng |
|---|---|---|
| `original` | Giữ nội dung âm thanh nguồn, mã hóa sang AAC | Chỉ muốn thêm sub Việt hoặc chỉnh hình |
| `duck` | Giữ toàn bộ âm nguồn, hạ âm lượng khi giọng Việt xuất hiện | Có clip thành phẩm gồm thoại và nhạc đã trộn |
| `replace` | Thay toàn bộ âm nguồn bằng lời Việt | Clip chỉ có thoại hoặc bạn chủ động thay cả bản phối |
| `stem` | Phối lời Việt với track nền riêng | Có sẵn track game, hiệu ứng hoặc nhạc tách khỏi lời |

Ở `duck`, tiếng nói gốc vẫn có thể nghe dưới lời Việt. Muốn giữ nguyên nhạc và hiệu ứng trong khi loại thoại gốc, chọn `stem` và cung cấp track không chứa thoại. Track này cần căn từ đầu và bằng thời lượng video, sai số 0,5 giây. Hệ thống hiện dùng track người vận hành cung cấp. Có thể chọn file thuyết minh đã thu thay cho TTS. File đó cần căn thời gian từ đầu video.

Với TTS, mỗi câu có thời điểm bắt đầu, kết thúc và lời đã dịch sang tiếng Việt. Worker sinh từng câu đúng preset, giữ khoảng lặng giữa các câu và điều chỉnh tốc độ tối đa 2 lần nếu lời vượt khung. Nếu cần đọc nhanh hơn mức này, công việc báo câu cần rút gọn. ASR trả **văn bản ngôn ngữ gốc** kèm thời gian. Bước dịch hoặc người biên tập cung cấp câu tiếng Việt trước khi gọi TTS.

## Cài trên máy chủ

1. Cài FFmpeg và FFprobe bản có bộ lọc libass, delogo, sidechaincompress cùng encoder H.264/AAC. Đưa cả hai vào PATH của tài khoản chạy server hoặc đặt trong `media-worker/tools/<platform>-<arch>/`. Ví dụ Windows x64 dùng `media-worker/tools/win32-x64/ffmpeg.exe` và `ffprobe.exe`. Trên Linux, cài thêm font Noto Sans có bộ chữ tiếng Việt. [Bản phát hành FFmpeg](https://ffmpeg.org/download.html) · [Bộ lọc FFmpeg](https://ffmpeg.org/ffmpeg-filters.html)
2. Cài Python 3.11 hoặc 3.12 và tạo môi trường riêng. Từ thư mục gốc trên Linux:

```sh
python3 -m venv media-worker/.venv
media-worker/.venv/bin/python -m pip install -r media-worker/requirements.txt
media-worker/.venv/bin/python media-worker/speech.py prepare tts
media-worker/.venv/bin/python media-worker/speech.py prepare asr
node media-worker/cli.mjs status
```

Trên Windows PowerShell:

```powershell
py -3.12 -m venv media-worker/.venv
& media-worker/.venv/Scripts/python.exe -m pip install -r media-worker/requirements.txt
& media-worker/.venv/Scripts/python.exe media-worker/speech.py prepare tts
& media-worker/.venv/Scripts/python.exe media-worker/speech.py prepare asr
node media-worker/cli.mjs status
```

3. Mỗi lệnh `prepare` cần kết nối Internet để tải model công khai. `prepare tts` thử tạo một câu bằng đúng giọng Hải Đăng rồi mới ghi trạng thái sẵn sàng. Bộ cache ASR và TTS đã kiểm tra chiếm khoảng 757 MB, chưa tính môi trường Python và FFmpeg. Có thể chỉ chuẩn bị model cần dùng. Phụ đề đã cung cấp và xử lý hình bằng FFmpeg vẫn hoạt động độc lập.
4. Giữ nguyên cấu trúc `media-worker/.models/` khi chuyển cache sang máy khác, bao gồm `hf/`, `asr/` và các file `.ready`. Cài lại venv cho đúng hệ điều hành của máy đích. Sau đó chạy `node media-worker/cli.mjs status`. Các cờ `ffmpeg`, `tts` và `asr` cho biết khả năng cục bộ; tiến trình server cập nhật trạng thái trong khoảng một phút. Trong lượt xử lý, tiến trình Python dùng chế độ model offline và từ chối các yêu cầu kết nối socket của Python.

### Docker

Từ thư mục gốc có thể tạo image mở rộng, rồi chuẩn bị model trong named volume dùng lại qua các lần triển khai.

```sh
docker build -t kenh-studio:base .
docker build -f media-worker/Dockerfile --build-arg BASE_IMAGE=kenh-studio:base -t kenh-studio:media .
docker volume create kenh-media-models
docker run --rm -v kenh-media-models:/srv/studio/media-worker/.models --entrypoint /srv/studio/media-worker/.venv/bin/python kenh-studio:media /srv/studio/media-worker/speech.py prepare tts
docker run --rm -v kenh-media-models:/srv/studio/media-worker/.models --entrypoint /srv/studio/media-worker/.venv/bin/python kenh-studio:media /srv/studio/media-worker/speech.py prepare asr
docker run --rm --network none -v kenh-media-models:/srv/studio/media-worker/.models --entrypoint node kenh-studio:media media-worker/cli.mjs status
```

Dùng image `kenh-studio:media` cho dịch vụ web và gắn volume model tại cùng đường dẫn. Giữ nguyên mount dữ liệu ứng dụng và secret đã thiết lập cho server. Cache model chứa dữ liệu SDK và trọng số công khai. Việc sao lưu cơ sở dữ liệu, media người dùng và `APP_SECRET` theo hướng dẫn triển khai vẫn tách riêng. Với máy chủ nhiều khách hàng, giới hạn CPU/RAM và dung lượng scratch của container phù hợp số phút media được phép xử lý.

## Kiểm tra ngoài giao diện

Đặt file video và một file `job.json` trong cùng thư mục. Tên file dùng trong CLI là đường dẫn tương đối bên trong thư mục đó.

```json
{
  "sourcePath":"demo.mp4",
  "outputPath":"demo-vi.mp4",
  "options":{
    "audioMode":"duck",
    "voice":"hai_dang",
    "burnSubtitles":true,
    "cues":[{"start":0.5,"end":3.5,"text":"Chào mừng bạn đến với bản tin hôm nay."}]
  }
}
```

```sh
node media-worker/cli.mjs render /duong-dan/job.json
```

Để tạo transcript, dùng một file JSON gồm `sourcePath` và `language` tùy chọn (ví dụ `en`, `vi`). Chạy `node media-worker/cli.mjs transcribe /duong-dan/asr.json`. Hãy kiểm tra lại tên riêng, số liệu, dấu câu và thời điểm của bản dịch.

### Vùng chỉnh hình và xem trước

Trong `options`, thêm `"cleanup":{"mode":"delogo","x":40,"y":30,"w":100,"h":32}` để nội suy vùng được đánh dấu trên ảnh hoặc video bạn có quyền biên tập. Vùng cần cách mỗi mép ít nhất 1 pixel. Nền chuyển động hoặc chi tiết phức tạp có thể hiện vệt nội suy. Với `mode:"crop"`, hình chữ nhật xác định vùng cần giữ lại. Có thể chọn `"preview":true` cùng `"previewAt":1.2` để lấy JPEG kiểm tra ở giây 1,2. Tọa độ tính theo pixel trong khung đã áp dụng hướng xoay hiển thị. Công cụ xử lý vùng cố định do người biên tập chỉ định.

Một worker xử lý một tác vụ tại một thời điểm, thời hạn 30 phút. Mỗi nguồn tối đa 256 MiB, 15 phút, 9 triệu pixel/khung, tối đa 4096 pixel một chiều và 60 fps. Mỗi bộ phụ đề tối đa 120 câu theo thứ tự thời gian, mỗi câu tối đa 600 ký tự, tổng tối đa 24.000 ký tự. File đầu ra phải là đích mới. Worker ghi ra thư mục tạm và xác minh file bằng FFprobe trước khi công bố kết quả. Khi có lỗi hoặc hủy, worker dừng tiến trình con và dọn thư mục làm việc.

## Model và giấy phép đã đối chiếu

- SDK `vieneu==3.8.5`, chế độ `v3turbo`, CPU ONNX. Mã nội bộ `hai_dang` ánh xạ đúng key Unicode **Hải Đăng** trong `voices_v3_turbo.json`. Worker kiểm tra danh sách preset thực tế trước khi suy luận. Repo SDK và model card của VieNeu-TTS-v3-Turbo ghi Apache-2.0. Snapshot đã kiểm tra là `61b85e3d937fbbacb387714180e8182823512523`. [SDK và preset](https://github.com/pnnbao97/VieNeu-TTS/blob/main/src/vieneu/assets/voices_v3_turbo.json) · [Model card](https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo)
- Codec `OpenMOSS-Team/MOSS-Audio-Tokenizer-Nano-ONNX` ghi Apache-2.0. Snapshot đã kiểm tra là `ceff0d0749bfb3fa2d61149794ec6feef0d1e1ae`. [Model card của codec](https://huggingface.co/OpenMOSS-Team/MOSS-Audio-Tokenizer-Nano-ONNX)
- ASR dùng `faster-whisper==1.2.1` với model đa ngôn ngữ `Systran/faster-whisper-base`, int8 CPU. Repo và model card ghi MIT. Snapshot đã kiểm tra là `ebe41f70d5b6dfa9166e2c581c45c9c0cfc57b66`. Lưu lại cache đã kiểm thử để triển khai cùng phiên bản. [faster-whisper](https://github.com/SYSTRAN/faster-whisper) · [Model ASR](https://huggingface.co/Systran/faster-whisper-base)

Từ thư mục gốc chạy `node --test test/media-pipeline.test.mjs` để kiểm tra crop, delogo, phụ đề, phối âm, giới hạn đầu vào và hủy yêu cầu. Khi cả hai model đã sẵn sàng, kiểm thử chạy luồng tổng hợp Hải Đăng, dựng MP4 rồi nhận dạng ngược lời Việt từ video đó. Các trường hợp media phụ thuộc phần mềm chưa cài được ghi rõ là bỏ qua trong báo cáo kiểm thử.
