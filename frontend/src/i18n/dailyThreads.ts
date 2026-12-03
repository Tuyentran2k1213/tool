export const dailyThreads = {
  feedExample: {
    items: [
      {
        url: 'https://www.threads.com/@studio/post/ViDu',
        publishedAt: new Date().toISOString(),
        text: 'Bạn thích chặng đua nào?',
        topicKey: 'gta-duong-dua-ven-bien',
        likes: 150,
        replies: [{ id: 'r1', text: 'Đường đua ven biển.', author: 'minh', likes: 42 }],
      },
    ],
  },
  dedup:
    'Mỗi Page có lịch sử chủ đề riêng. Studio bỏ qua bài đã nhận, chủ đề trùng hoặc tiêu đề gần giống, kể cả từ nguồn khác. Feed có thể dùng cùng topicKey cho nhiều cách diễn đạt một sự kiện.',
  styling: 'Ảnh Threads, nhạc, meme và lời kết',
  screen: 'Giao diện trong video',
  cards: 'Thẻ chữ của Page',
  prefer: 'Ưu tiên ảnh Threads thật, thiếu ảnh thì dùng thẻ',
  required: 'Chỉ dùng ảnh Threads thật',
  music: 'Nhạc nền',
  mix: 'Xoay 3 bản chill',
  off: 'Tắt nhạc',
  memes: 'Chèn mèo cười hoặc hiệu ứng bất ngờ ở khoảng nghỉ khi bình luận phù hợp',
  outro: 'Lời kết do Page đọc',
  pickEnding: 'Chọn một câu kết mẫu',
  noEnding: 'Bỏ lời kết',
  listen: 'Nghe thử nhạc nền',
  screenHelp:
    'Studio chụp khung nhìn công khai khớp văn bản hoặc dùng ảnh gốc từ feed. Với feed, có thể gửi screenshotUrl cho bài và từng bình luận trên cùng máy chủ feed. Gửi thêm url của từng bình luận để mở đúng vị trí.',
  captured: (n: number, total: number) => 'Ảnh giao diện gốc dùng trong Reel: ' + n + '/' + total,
  editEnding: 'Sửa lời kết riêng cho video này',
  renderEnding: 'Dựng lại với lời kết này',
  endingChanged: 'Dựng lại để nghe lời kết mới trước khi duyệt.',
  title: 'Reel Threads hằng ngày',
  open: 'Dùng mẫu Reel Threads hằng ngày',
  source: 'Nguồn Threads',
  page: 'Facebook Page đích',
  chooseSource: 'Chọn nguồn có lượt tim',
  choosePage: 'Chọn Facebook Page',
  activate: 'Kích hoạt quy trình',
  description:
    '08:00 mỗi ngày (giờ Việt Nam), Studio xét bài trong 24 giờ qua theo độ hot của nguồn. Mỗi lượt dựng tối đa một Reel từ 10–20 bình luận khác nhau có ít nhất một tim, nhiều tim nhất trước. Giọng Việt đổi theo từng bình luận và nền xoay trong nhóm Minecraft parkour.',
  review:
    'Bạn xem và nghe Reel ở Kết quả chạy → Duyệt kết quả. Studio đề xuất 19:00 giờ Việt Nam gần nhất còn ở tương lai. Bạn có thể đổi giờ rồi xác nhận.',
  rights: 'Kích hoạt cho phép Studio dựng Reel từ nội dung bạn có quyền sử dụng.',
  sourceHelp:
    'Chọn nguồn Threads đã lưu. Với từ khóa hoặc @hồ sơ công khai, cấu hình khóa InfoMiner một lần ở Nguồn nội dung. Gói và hạn mức do nhà cung cấp quy định. Bạn cũng có thể dùng feed JSON của chủ nguồn có số tim. Một URL bài đơn lẻ chỉ dùng để dựng một bài.',
  connect: 'Kết nối số tim',
  addSource: 'Thiết lập nguồn Threads',
  addPage: 'Mở Tài khoản kênh để thêm Page',
  guide: 'Xem ví dụ feed JSON',
  noPage: 'Workspace chưa có Facebook Page.',
  noSource: 'Chưa có nguồn Threads cung cấp lượt tim.',
  readiness: 'Máy chủ cần FFmpeg, giọng Việt và kho Minecraft parkour để dựng mẫu này.',
  activated: 'Đã bật quy trình hằng ngày. Chọn Chạy ngay để lấy bài đầu tiên hoặc chờ đến 08:00.',
  exists:
    'Cặp nguồn và Page này đã có quy trình. Bạn có thể xem trạng thái hoặc sửa quy trình bên dưới.',
  manual: 'Page này dùng lịch nhắc đăng. Tới giờ, bạn tự bấm Đăng trên Page.',
  api: 'Page có ID và token. Khi bạn duyệt, Studio sẽ dùng API của Page để gửi Reel đúng lịch.',
  skipped:
    'Nếu một bài thiếu 10 bình luận đạt điều kiện, Studio xét bài tiếp theo. Với InfoMiner, mỗi lượt đọc bình luận của tối đa 3 bài mới đứng đầu để giới hạn số yêu cầu.',
  count: (n: number) => n + ' bình luận đã lọc theo lượt tim',
  example:
    'Mỗi bài trong items có liên kết Threads, thời điểm đăng và điểm hot (score hoặc likes). Mỗi bình luận có text và likes là số tim thực tế. Thêm ít nhất 10 bình luận khác nhau có tim cho một bài để đủ điều kiện. Studio nạp lại URL feed mỗi ngày.',
}
