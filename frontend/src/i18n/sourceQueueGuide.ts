export const sourceQueueGuide = {
  title: 'Từ nguồn đến hàng chờ từng tài khoản',
  intro:
    'Thiết lập một lần để Studio tự tìm bài, chuẩn bị từng phiên bản và xếp vào lịch. Ảnh bên dưới chụp từ một không gian minh họa dùng hai tài khoản.',
  steps: [
    {
      title: 'Chọn tài khoản, văn phong và giờ đăng',
      paragraphs: [
        'Trong Tài khoản kênh, thêm từng đích và đặt tên dễ nhận biết. Trong Phong cách → Thêm phong cách, lưu một mẫu có {body}. Quay lại sửa tài khoản, chọn mẫu ở Phong cách nội dung rồi lưu.',
        'Ví dụ, Bản tin Game trên X dùng “Tin nhanh · {body}”. Cộng đồng Game dùng “{body} Bạn sẽ tham gia chứ?”. Nếu nhiều tài khoản dùng chung một mẫu, chọn cùng phong cách cho các tài khoản đó.',
        'Mở Kho bài viết → Hàng chờ theo tài khoản. Chọn Bản tin Game, đánh dấu các ngày trong tuần, nhập 09:00 rồi bấm Lưu khung giờ. Làm tương tự với Cộng đồng Game lúc 19:30. Khung giờ dùng giờ Việt Nam.',
      ],
      image: 'account-hours',
      alt: 'Khung giờ Cộng đồng Game được đặt lúc 19:30 vào cả bảy ngày.',
      caption: 'Mỗi tài khoản lưu lịch tuần riêng. Có thể nhập nhiều giờ trong ngày.',
    },
    {
      title: 'Thêm nguồn sẽ theo dõi',
      paragraphs: [
        'Mở Tự động hóa → Nguồn nội dung → Thêm nguồn. Chọn loại nguồn, đặt tên và điền địa chỉ hoặc định danh mà biểu mẫu yêu cầu. Ví dụ, với Feed JSON của nhà xuất bản, nhập URL HTTPS của feed do đối tác cấp. Thay địa chỉ minh họa trong ảnh bằng feed thật.',
        'Với một trang tin, có thể chọn RSS / Atom hoặc Trang web công khai (crawl HTML). Với Reddit, chọn nguồn bài hot rồi nhập tên subreddit, chẳng hạn gaming, và cấp quyền đọc. Bài mới hay nổi bật được chọn trong chính nguồn đã lưu.',
      ],
      image: 'source-address',
      alt: 'Ô URL feed HTTPS chứa địa chỉ ví dụ của nguồn JSON.',
      caption: 'Địa chỉ của nguồn đọc và tài khoản đích đăng là hai cấu hình riêng.',
    },
    {
      title: 'Đặt cách chọn bài và tần suất lấy nguồn',
      paragraphs: [
        'Trong Quy trình → Tạo quy trình, chọn nguồn vừa lưu và bật Bật lịch tự động. Ví dụ lấy bài nổi, chọn Theo chu kỳ, 15 phút, Nổi bật, 48 giờ và 1 mục mỗi lượt. Studio dùng thứ hạng hoặc điểm tương tác mà nguồn cung cấp. Với feed JSON, nhà xuất bản cần gửi điểm score để dùng Nổi bật.',
        'Ví dụ lấy tin mới, chọn RSS / Atom, Mỗi ngày lúc 07:00 và Mới nhất. Nếu muốn xử lý khi phát hiện bài mới, bật nguồn trong Theo dõi rồi đặt Tần suất thành Khi nguồn có bài mới với loại nguồn hỗ trợ. Thời điểm phát hiện phụ thuộc lần kiểm tra hoặc thông báo của nguồn.',
        'Tần suất đọc và giờ xuất bản độc lập. Với một giờ đăng mỗi ngày, ba bài được duyệt cùng lúc sẽ chiếm ba giờ trống kế tiếp. Cùng một mục nguồn chỉ được nhận một lần trong một quy trình.',
      ],
      image: 'source-ranking',
      alt: 'Quy trình kiểm tra mỗi 15 phút và chọn một bài nổi bật trong 48 giờ gần nhất.',
      caption: 'Giới hạn số mục mỗi lượt giúp kiểm soát tốc độ hàng chờ tăng lên.',
    },
    {
      title: 'Chọn người duyệt hoặc tự xếp lịch',
      paragraphs: [
        'Trong Biên tập và đăng, chọn Cách chọn giờ đăng → Khung giờ riêng của từng tài khoản. Ở Đích đăng và định dạng, thêm từng tài khoản, chọn Bài chữ, ảnh hoặc video phù hợp và cách gửi. Với ảnh hoặc video, bật Dựng media, chọn nguồn có tệp đúng loại và xác nhận quyền sử dụng.',
        'Chọn Duyệt trước khi lên lịch nếu bạn muốn xem và sửa từng bản. Chọn Tự động đưa vào lịch nếu Studio được phép xếp ngay sau khi biên tập. Ví dụ, để X tự đăng còn Facebook chờ bạn duyệt nội dung, tạo hai quy trình dùng cùng nguồn, mỗi quy trình chọn một tài khoản và một chế độ duyệt.',
        'Dùng nội dung nguồn giữ nguyên lời bài và áp mẫu của tài khoản. Để dịch hoặc viết lại theo chỉ dẫn như “viết hai câu tiếng Việt, giữ nguyên tên game”, chọn dịch vụ AI đã cấu hình, đặt hạn mức và điền Chỉ dẫn biên tập riêng cho từng đích. Sau đó bấm Lưu.',
      ],
      image: 'publish-settings',
      alt: 'Biểu mẫu chọn duyệt trước khi lên lịch và khung giờ riêng của từng tài khoản.',
      caption: 'Trong ví dụ này hai kênh dùng mẫu riêng, không cần gọi dịch vụ AI.',
    },
    {
      title: 'Kiểm tra kết quả và lịch từng kênh',
      paragraphs: [
        'Với lịch ngày hoặc chu kỳ, có thể bấm Chạy ngay để thử. Nếu đang ở chế độ tự động, lượt chạy thử này cũng có thể xếp lịch thật. Để xem trước lần đầu, lưu chế độ duyệt trước rồi mở Kết quả chạy → Duyệt kết quả.',
        'Ví dụ bài nguồn ghi “Vòng loại mở lúc 19 giờ thứ Bảy.”. Hai bản trong ảnh có lời mở và kết khác nhau. Sửa nội dung nếu cần, bấm Duyệt và đưa vào lịch rồi Xác nhận duyệt. Chỉ lúc đó Studio mới chọn giờ trống cho từng đích. Nếu duyệt lúc 08:00 và hai khung còn trống, X vào 09:00, nhóm Facebook vào 19:30 cùng ngày.',
        'Mở Kho bài viết → Hàng chờ theo tài khoản → Bài đang chờ đến giờ đăng để kiểm tra. Đến hạn, đích API gửi bằng quyền đã kết nối. Đích thủ công chuyển sang Chờ đăng thủ công để bạn đăng và xác nhận. Đổi khung giờ chỉ ảnh hưởng những bài được xếp sau đó.',
      ],
      image: 'review-versions',
      alt: 'Hai nội dung cho cùng một bài, Bản tin Game có lời mở Tin nhanh và Cộng đồng Game có câu hỏi cuối.',
      caption: 'Phiên bản của từng tài khoản có thể chỉnh riêng trước khi duyệt.',
    },
  ],
  help: 'Nếu hàng chờ chưa có bài',
  troubleshoot: [
    'Mở Kết quả chạy → Lịch sử lấy nguồn. Nếu đọc được bài nhưng chọn 0 mục, kiểm tra tuổi bài, chế độ xếp hạng và xem bài đã được quy trình nhận trước đó chưa. Với nguồn RSS thiếu điểm, chọn Mới nhất.',
    'Nếu bài ở Chờ duyệt, mở Duyệt kết quả để xác nhận. Nếu thiếu giờ trống, lưu thêm giờ cho tài khoản được báo rồi duyệt lại. Các bài đã xếp xem ở Kho bài viết hoặc Lịch nội dung.',
    'Nếu đang dùng Kế hoạch nội dung cho cùng một quy trình, tạm dừng kế hoạch chủ đề trước khi chuyển sang khung giờ của tài khoản.',
  ],
  sourceAction: 'Thiết lập nguồn lấy bài',
  queueAction: 'Thiết lập giờ từng tài khoản',
  recipeAction: 'Mở quy trình xuất bản',
}
