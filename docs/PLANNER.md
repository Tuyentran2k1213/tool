# Kế hoạch nội dung

Mở [Kế hoạch nội dung](https://tool.allinonecr7.com/#planner) hoặc vào **Kho bài viết → Kế hoạch nội dung**. Kho bản nháp chứa bài đã biên tập riêng cho các kênh đích. Mục lịch hiển thị khung giờ đã có bài và khung giờ còn thiếu bài trong bảy ngày, theo giờ Việt Nam.

1. Trong **Tự động hóa → Nguồn nội dung**, thêm nguồn có ngày xuất bản. Ví dụ, chọn **Google Trends · tìm kiếm đang tăng**, điền `VN` hoặc `US`. Có thể tạo nhiều nguồn cho nhiều thị trường. Chế độ **Mới nhất** dựa vào ngày của mục trong feed. **Hot** xếp các mục theo lượng tìm kiếm ước tính do Google trả về. Liên kết của mục dẫn tới tin liên quan đầu tiên nếu feed cung cấp. Xu hướng thay đổi theo thời điểm và khu vực. [Google Trending Now](https://trends.google.com/trending)
2. Trong **Quy trình**, chọn nguồn, cách lấy, tài khoản đích, định dạng, style và chế độ **chờ duyệt**. Bật quy trình để máy chủ tự lấy bài định kỳ, hoặc chọn **Khi nguồn có bài mới** và bật nguồn trong mục **Theo dõi**. Có thể chọn **Chạy ngay** cho quy trình định kỳ. Video, Shorts và Reels cần tệp video nguồn phù hợp và cấu hình xử lý media. Lỗi xử lý tệp hiện trong **Tự động hóa → Kết quả chạy**. [Hướng dẫn media](AUTOMATION.md)
3. Trong **Kế hoạch nội dung → Thêm chủ đề**, chọn quy trình chờ duyệt vừa tạo. Chọn mẫu hoặc nhập chủ đề riêng, các cụm từ cách nhau bằng dấu phẩy, giờ đăng mỗi ngày và tuổi bài tối đa. Hệ thống so khớp cụm trong tiêu đề hoặc nội dung nguồn trước khi gọi AI, có bỏ dấu và không phân biệt hoa thường. Để trống từ khóa nếu cần tin tổng hợp. Người tạo chủ đề là người duyệt mặc định. Quản trị viên có thể chỉ định thành viên khác trong cùng workspace. Mỗi quy trình có một cấu hình chủ đề. Có thể dùng nhiều quy trình cho cùng chủ đề để lấy nhiều nguồn hay sản xuất định dạng khác nhau.
4. Trong **Kho bản nháp**, chọn **Xem bản nháp**, kiểm tra bài gốc, xem media và sửa nội dung từng đích trước khi duyệt. Hoặc đánh dấu tối đa 30 bài, xem lại danh sách, kênh và giờ, rồi xác nhận cả nhóm. Nếu một bài đã đổi khung giờ hoặc cấu hình, nhóm cần được kiểm tra lại trước khi hệ thống lên lịch.
5. Bài được duyệt sẽ xuất hiện trong **Lịch nội dung**. Mục **Theo dõi xuất bản** cho biết tình trạng giao thực tế. Đích API được gửi khi bộ lập lịch đến giờ. Đích thủ công vẫn cần người đăng. Việc chọn chủ đề và lưu quy trình chờ duyệt không tự cấp phép xuất bản.

### Chọn nguồn cho từng chủ đề

| Chủ đề | Cách thiết lập |
|---|---|
| Game / GTA 6 | Nhập các cụm `GTA 6, GTA VI, Grand Theft Auto VI`. Có thể lấy bản tin hoặc video từ kênh của nhà phát hành. Khi duyệt tin phát hành, đối chiếu thông báo gốc. [Rockstar Newswire](https://www.rockstargames.com/newswire?tag=vi) |
| Giá vàng | Lấy từ nguồn báo giá có ngày giờ, thị trường, đơn vị và loại giá. Chọn tuổi tối đa ngắn (ví dụ 4 giờ) và khung giờ phù hợp với lúc nguồn cập nhật. Trước khi duyệt, kiểm tra mua/bán, VND/lượng hoặc USD/ounce và thời điểm báo giá. Từ khóa đang tăng trên Google chỉ giúp chọn đề tài. Dữ liệu giá cần đến từ nguồn giá. [Dữ liệu giá quốc tế của World Gold Council](https://www.gold.org/goldhub/data/gold-prices) |
| Tin thế giới / tổng hợp | Tạo các nguồn theo thị trường hoặc chuyên mục, chọn mẫu tin tổng hợp và để trống từ khóa. Gắn cùng nhãn chủ đề nếu nhiều nguồn cùng phục vụ một chuyên mục. Các mẫu giờ đăng có thể chỉnh theo khán giả của kênh. |

### Khi lịch thay đổi

- Mỗi chủ đề có tối đa 8 giờ mỗi ngày. Lịch giữ khung giờ đã đề xuất khi còn hợp lệ. Bản nháp không được duyệt trước giờ sẽ được xét cho khung sau còn đủ mới. Nếu quá hạn, kho hiển thị **Tin quá hạn**. Khi chưa đủ bài, khung giờ để trống.
- Studio xét tối đa 200 bản chờ duyệt cho mỗi quy trình trong một lượt, ưu tiên giữ chỗ đã đề xuất. Cùng một tài khoản sẽ không nhận hai đề xuất trong cùng phút. Kế hoạch đối chiếu cả các bài đã vào lịch và tránh dùng lại cùng liên kết nguồn trên cùng kênh trong cửa sổ bảy ngày. Tin từ các URL khác nhau về cùng một sự kiện vẫn cần người biên tập nhận diện.
- Mở lại chủ đề để đổi giờ hoặc tạm dừng phân bổ. Những bài đã duyệt được quản lý riêng trong lịch đăng. Tuổi tin được xét theo thời điểm xuất bản nguồn và khung giờ dự kiến. Độ trễ khi gửi thật phụ thuộc nền tảng và trạng thái kết nối.
