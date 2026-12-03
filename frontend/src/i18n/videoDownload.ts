export const vd = {
  resolution: (height: number) => height + 'p',
  title: 'Tải video',
  source: 'Nguồn tải',
  youtube: 'Video YouTube hoặc Shorts',
  mp4: 'Link MP4 từ chủ video',
  url: 'Liên kết video',
  quality: 'Độ phân giải tối đa',
  rights: 'Tôi có quyền tải và sử dụng video này.',
  place: 'Nơi tải',
  server: 'Studio · lưu tệp trong workspace',
  local: 'Máy cá nhân · lưu MP4 trên máy',
  start: 'Tải vào Studio',
  save: 'Tải MP4',
  usePublisher: 'Dùng link MP4 gốc của chủ video',
  cookie: 'Chọn tệp cookie YouTube của tôi trên máy cá nhân',
  limit:
    'Tối đa 15 phút và 256 MiB. Mức 720p tính theo cạnh ngắn, ví dụ 1280 × 720 hoặc 720 × 1280. Chất lượng phụ thuộc vào nguồn. Không cần AI.',
  manual:
    'Để dùng bản tải trong quy trình, chọn tệp MP4 ở Biên tập tệp nguồn và gắn đúng liên kết bài. Với nguồn YouTube, quy trình cũng có thể tự tải mỗi lần nhận video mới.',
  setup:
    'Cài Python 3.10+, Node.js phiên bản 22 trở lên và FFmpeg trên máy. Tải script vào một thư mục, mở terminal tại đó rồi chạy hai lệnh sau. Thay python bằng python3 nếu cần.',
  script: 'Tải script Studio',
  install: 'python -m pip install "yt-dlp[default]==2026.11.23"',
  private:
    'Nếu video yêu cầu đăng nhập và tài khoản của bạn có quyền tải, chọn tệp cookie Netscape khi cửa sổ trên máy hỏi. Tệp chỉ dùng trên máy này. Khi nguồn yêu cầu xác minh, dùng chức năng tải chính thức hoặc xin tệp gốc.',
  missing: 'Nhập liên kết YouTube hợp lệ và xác nhận quyền để xem lệnh tải.',
  history: 'Các lượt tải gần đây',
  ready: 'Đã có tệp',
  failed: 'Chưa tải được',
  running: 'Đang tải',
  jobLink: 'Xem hoặc lưu MP4',
  directHint: 'Dán URL HTTPS trỏ thẳng tới tệp MP4. Giữ nguyên chất lượng của tệp gốc.',
  rules:
    'Với nguồn YouTube, mẫu Biên tập tệp nguồn tải video đã chọn bằng yt-dlp. Nếu bạn đã gắn tệp gốc đúng ID hoặc liên kết, Studio dùng tệp đó trước.',
} as const
