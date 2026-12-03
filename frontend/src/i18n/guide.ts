export const guide = {
  intro:
    'Cấu hình nguồn, văn phong và giờ đăng cho từng kênh. Chọn các bước bên dưới để xem ví dụ có ảnh hoặc hướng dẫn dựng video hội thoại.',
  accountsTitle: '1. Chọn tài khoản sẽ đăng',
  accounts:
    'Thêm một kênh cho mỗi tài khoản đích. Đặt tên dễ phân biệt và dán liên kết đúng kênh, Page hoặc nhóm.',
  count: 'Tài khoản đã thêm trong không gian này',
  login:
    'Để đăng tay lên Facebook, đăng nhập trên trình duyệt của bạn và chuyển sang đúng hồ sơ hoặc Page. Trong Studio, lưu kênh rồi chọn cách đăng thủ công. Phiên đăng nhập nằm trên trình duyệt đó. Với đích hỗ trợ API, quản trị viên cấu hình ứng dụng và cấp quyền cho từng tài khoản.',
  capability: 'Kênh của tôi nhận video bằng cách nào?',
  autoFormats: 'Đăng qua API',
  manualFormats: 'Bàn giao thủ công',
  pinned:
    'YouTube, X, Facebook Page, Reddit và TikTok có nguồn “dán liên kết bài”. Cấu hình thông tin truy cập một lần cho mỗi nguồn. YouTube dùng API key hoặc OAuth, X dùng bearer token có Recent Search, Reddit dùng OAuth read, Facebook dùng token Page. TikTok cần Business ID và Business Access Token có quyền đọc bình luận video của chủ kênh. Threads hỗ trợ bài theo ID hoặc liên kết @tác_giả/post khi token có quyền đọc hồ sơ và trả lời. Với liên kết bài Threads hoặc link Facebook dạng pfbid, Studio tìm trong tối đa 200 bài gần nhất của nguồn được cấp quyền.',
  sourcesTitle: '2. Chọn bài và bình luận',
  manual:
    'Nếu nguồn hạn chế bình luận, chọn Hội thoại · nhập nguyên văn. Dán URL, chủ đề và mỗi bình luận trên một dòng. Có thể thêm số tương tác và tên theo dạng 42 | @minh | Đoạn cuối thế nào? Tên và số là tùy chọn.',
  example: '42 | Đoạn cuối thế nào?',
  automatic:
    'Để lấy bài nổi, chọn Reddit theo subreddit, YouTube theo vùng, Threads hoặc X theo từ khóa, Facebook theo Page hoặc TikTok theo kênh đã kết nối. Chọn xếp hạng nổi trong quy trình. Mỗi nguồn xếp hạng trong phạm vi riêng. Điểm Reddit là số điểm do Reddit trả về. Lượt thích chỉ được xếp theo dữ liệu đọc được trong mẫu. Với Threads, thứ tự TOP dành cho bài, thứ tự bình luận theo nguồn.',
  renderTitle: '3. Dựng một video cho nhiều kênh',
  render:
    'Tạo quy trình, chọn nguồn, bật Dựng media → Đọc bài và bình luận. Tải một video nền. Chọn thẻ trắng, thẻ viền cam có nhãn dán, hoặc phụ đề trên nền mờ. Thẻ viền cam có sẵn hình mèo và nhận ảnh PNG riêng của bạn. Chọn tối đa 10 hoặc 20 bình luận và thứ tự đọc.',
  voice:
    'Với Đổi giọng theo từng bình luận, Hải Đăng đọc chủ đề rồi các giọng VieNeu có sẵn luân phiên đọc bình luận. Tắt Dùng AI ngôn ngữ cho quy trình để giữ nguyên lời nguồn. Chuẩn bị nội dung tiếng Việt nếu bạn muốn lời đọc tiếng Việt và nghe lại tên riêng trước khi duyệt.',
  targets:
    'Thêm từng tài khoản đích. Chọn Shorts, Reel hoặc Video cùng cách gửi cho từng tài khoản. YouTube Shorts cần video tối đa 3 phút. Nếu lời đọc quá dài, giảm số bình luận hoặc chuyển sang Video.',
  reviewTitle: '4. Nghe thử, duyệt và lên lịch',
  review:
    'Sau khi lưu, bấm Dựng thử để duyệt. Dán một liên kết cùng nền tảng hoặc để trống để thử một bài theo nguồn đã cấu hình. Mở Kết quả chạy, chọn bản nháp, nghe video và kiểm tra tài khoản đích. Sau đó duyệt và chọn giờ. Để tự chạy hằng ngày, bật quy trình và chọn giờ lấy nguồn. Trong Kế hoạch nội dung, bạn có thể đặt khung giờ đăng và người duyệt cho từng chủ đề.',
  handoff:
    'Đến giờ, đích API gửi theo quyền đã kết nối. Với đích thủ công, mở bài trong kho, sao chép nội dung, tải MP4, mở kênh rồi bấm đăng trên nền tảng. Quay lại xác nhận khi bạn thấy bài đã xuất hiện.',
  role: 'Chủ không gian hoặc quản trị viên phụ trách cấu hình nguồn, tài khoản và quy trình.',
}
