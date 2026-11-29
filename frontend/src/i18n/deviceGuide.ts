export const deviceGuide = {
  title: 'Bắt đầu từ con số 0 · tài khoản, Chrome và máy trạm',
  intro: 'Thực hiện trên máy tính mà bạn sẽ dùng để xem và đăng bài. Mở từng bước để làm theo.',
  view: 'Xem ảnh lớn',
  zoom: 'Phóng to',
  fit: 'Thu vừa màn hình',
  accounts: 'Mở quản lý kênh',
  devices: 'Mở danh sách máy',
  steps: [
    {
      title: '1. Vào đúng không gian Studio',
      lines: [
        'Nếu đã có tài khoản Studio, đăng nhập bằng email và mật khẩu. Nếu có người mời bạn, mở liên kết họ gửi, nhập đúng email được mời và làm theo màn hình Nhận lời mời. Người đã đăng ký dùng mật khẩu hiện có.',
        'Để mời đồng đội, chủ nhóm vào Thành viên → Mời thành viên, chọn email và vai trò rồi gửi liên kết riêng. Chủ nhóm hoặc quản trị viên phụ trách ghép máy và thêm kênh. Chọn đúng không gian trước khi cấu hình.',
        'Nếu tự cài Studio mới lần đầu, chủ máy chủ mở trang Studio, điền tên, email, mật khẩu, tên không gian và secret khởi tạo từ cấu hình máy chủ. Với Studio đã có chủ, hãy nhận lời mời của chủ nhóm.',
      ],
      links: [],
    },
    {
      title: '2. Tạo tài khoản mạng xã hội và thêm kênh vào Studio',
      picture: {
        image: 'local-channel',
        alt: 'Biểu mẫu tạo kênh Facebook Group với tên và liên kết nhóm đã điền.',
        caption: 'Điền URL nhóm cụ thể vào Liên kết kênh hoặc nhóm.',
      },
      lines: [
        'Trên trang chính thức của nền tảng, chọn Đăng ký hoặc Tạo tài khoản, xác minh email hoặc số điện thoại rồi đăng nhập. Nếu đã có tài khoản, dùng tài khoản đó. Với YouTube, đăng nhập tài khoản Google rồi tạo hoặc chọn kênh YouTube của bạn.',
        'Trên Facebook, chuyển sang đúng Page bạn quản lý hoặc mở đúng nhóm bạn được phép đăng. Với X hoặc TikTok, mở trang hồ sơ @tên của bạn. Sao chép địa chỉ từ thanh địa chỉ khi đang ở trang đích, ví dụ https://www.facebook.com/groups/ten-nhom hoặc https://www.tiktok.com/@tenkenh.',
        'Trong Studio → Tài khoản kênh → Thêm tài khoản, chọn đúng nền tảng (ví dụ Facebook Group), đặt tên dễ phân biệt, dán địa chỉ vào Liên kết kênh hoặc nhóm rồi lưu. Mỗi Page hoặc nhóm có một mục riêng. Khi soạn bài, chọn phương thức thủ công. Mật khẩu và bước xác minh của mạng xã hội được nhập trực tiếp trên nền tảng.',
      ],
      links: [
        { label: 'Facebook', url: 'https://www.facebook.com/' },
        { label: 'X', url: 'https://x.com/' },
        { label: 'TikTok', url: 'https://www.tiktok.com/' },
        { label: 'YouTube', url: 'https://www.youtube.com/' },
      ],
    },
    {
      title: '3. Nhận biết đúng Chrome profile trước khi ghép',
      lines: [
        'Mở Google Chrome trên máy đăng bài. Bấm ảnh hồ sơ ở góc trên bên phải và chọn hồ sơ đang dùng cho kênh đó. Nếu cần tạo hồ sơ mới, chọn Thêm hồ sơ, đặt tên dễ nhớ rồi đăng nhập vào mạng xã hội trong cửa sổ đó.',
        'Mở chrome://version trong chính cửa sổ này. Ở dòng Profile Path (Đường dẫn hồ sơ), ghi lại đoạn cuối, ví dụ Default hoặc Profile 2. Đây là tên thư mục agent sẽ hỏi. Mỗi mục kênh tự mở trên cùng một agent cần một profile riêng.',
        'Mở URL đã lưu trong Studio ở profile đó. Đối chiếu ảnh đại diện, tên người đăng, tên Page hoặc nhóm. Một Chrome profile có thể đổi tài khoản ngay trong Facebook hoặc X, vì vậy hãy kiểm tra tên người đăng cả khi đến giờ xuất bản.',
      ],
      links: [
        { label: 'Hướng dẫn Chrome profile', url: 'https://support.google.com/chrome/answer/2364824' },
      ],
    },
    {
      title: '4. Cài agent và ghép máy đăng bài',
      picture: {
        image: 'workstation-pair',
        alt: 'Ghép máy Laptop biên tập cho Cộng đồng Game với tùy chọn mở Chrome profile được đánh dấu.',
        caption: 'Chọn tài khoản được giao và bật chế độ Chrome trước khi tạo lệnh cài.',
      },
      lines: [
        'Trong Studio → Máy kết nối → Ghép nối máy, đặt tên máy, đánh dấu tài khoản được giao, rồi bật Mở Chrome profile đã chọn. Nếu cần biên tập bằng mô hình cục bộ hoặc dịch vụ AI trên máy, đánh dấu thêm Cài OpenClaw trên máy đích.',
        'Chọn Windows hoặc Linux/macOS đúng hệ điều hành rồi sao chép toàn bộ lệnh. Trên Windows mở Start → PowerShell; trên macOS hoặc Linux mở Terminal. Dán lệnh vào máy sẽ đăng bài và nhấn Enter trong vòng 10 phút. Lệnh tải agent, kiểm tra bộ cài và đổi mã ghép một lần lấy quyền của máy.',
        'Khi agent hỏi, nhập số của tài khoản, số của thư mục Chrome đã kiểm tra và gõ YES để lưu. Giữ cửa sổ agent chạy trong phiên người dùng đang dùng Chrome. Studio sẽ hiện máy trực tuyến sau nhịp báo trạng thái.',
        'Muốn thêm kênh khác hoặc đổi profile, vào Máy kết nối, chọn Gán tài khoản → Lệnh chạy trên máy đã ghép để lấy lệnh cấu hình lại. Dán vào terminal thứ hai. Có thể tắt mở tự động cho một kênh trong chính trình cấu hình. Nếu bản agent cũ báo lệnh không hợp lệ, ghép máy bằng bộ cài mới rồi thu hồi bản ghép cũ.',
      ],
      links: [],
    },
    {
      title: '5. Cài và kiểm tra OpenClaw khi cần biên tập',
      lines: [
        'Agent tự mở Chrome và chuẩn bị bài độc lập với OpenClaw. Để dùng chức năng biên tập, cài Node.js và npm theo phiên bản trong hướng dẫn OpenClaw rồi mở terminal mới. Kiểm tra bằng node --version và npm --version.',
        'Bật tùy chọn OpenClaw khi ghép, hoặc mở mục chỉnh máy và dùng lệnh cài OpenClaw. Đọc lời nhắc, xác nhận cài nếu đồng ý và hoàn tất trình onboard. Chọn nhà cung cấp hoặc mô hình theo tài khoản của bạn. Nhập thông tin xác thực trực tiếp trong trình cấu hình trên máy.',
        'Chạy openclaw --version để kiểm tra. Trong thư mục agent, chạy kenh-agent jobs để xem ID bài rồi dùng kenh-agent prepare ID_BAI nếu muốn tạo một bản gợi ý. Trên Windows thêm .\\ trước kenh-agent.exe, trên macOS/Linux thêm ./ trước kenh-agent. Phí inference tùy mô hình đã chọn.',
      ],
      links: [
        { label: 'Cài OpenClaw', url: 'https://docs.openclaw.ai/install' },
        { label: 'Yêu cầu Node.js', url: 'https://docs.openclaw.ai/install/node' },
      ],
    },
    {
      title: '6. Hẹn một bài thử, kiểm tra tài khoản và xác nhận',
      lines: [
        'Soạn bài chữ thử cho đúng một kênh, tải ảnh hoặc video lên Studio nếu cần, chọn thủ công và hẹn vài phút tới. Giữ máy thức, Chrome đã đăng nhập và agent đang chạy. Có thể dùng cùng cách gửi này trong quy trình lấy nguồn tự động.',
        'Khi đến lượt, agent mở Chrome theo thư mục đã gắn. Với X và Bluesky, bài chữ ngắn dùng trình soạn có điền sẵn. Với Facebook Page/Group và các đích khác, mở đúng trang, dùng tab Bài chờ đăng để sao chép nội dung. Với tệp nội bộ, chọn Ảnh/video và dán đường dẫn tệp mà agent đã tải. Với tệp bằng URL bên ngoài, mở liên kết trên phiếu để tải.',
        'Kiểm tra tên người đăng, đích đến, nội dung và tệp rồi bấm Đăng trên nền tảng. Xác nhận kết quả trong Studio sau khi nhìn thấy bài. Nếu nhóm đang duyệt, xem bài chờ duyệt trước khi nghĩ tới gửi lại.',
        'Nếu mất mạng ngay lúc mở, xem terminal, thư mục handoffs cạnh agent và kiểm tra trên nền tảng. Server dành mỗi lượt mở cho một máy. Nếu Chrome lỗi sau khi nhận lượt, mở lại phiếu bai-dang.html trên máy đã nhận và kiểm tra thủ công. Bài cũ chưa lưu URL đích khi xếp lịch có thể bàn giao theo cách cũ hoặc sửa và lưu lại lịch trước khi đến giờ.',
        'Hỗ trợ URL kênh thông thường của Facebook, X, Threads, TikTok, YouTube, Instagram, Reddit, Bluesky và LinkedIn trên bản Google Chrome ổn định. Khi giờ đến mà máy tắt, agent kiểm tra lại những bài còn chờ sau khi kết nối lại.',
      ],
      links: [],
    },
  ],
}
