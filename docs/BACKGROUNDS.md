# Chọn nền cho Reel hội thoại

## Dựng Reel đầu tiên

1. Vào **Tự động hóa → Kho video nền**. Chọn nhóm, nhấn vào ảnh hoặc chọn tên mẫu. Bấm **Xem mẫu**, rồi bấm phát. Mỗi mẫu có liên kết đến video gốc và giấy phép.
2. Vào **Tự động hóa → Quy trình**. Mở một quy trình hoặc tạo mới. Bật **Dựng media** và chọn **Đọc bài và bình luận**.
3. Trong **Cách chọn video nền**, chọn **Xoay ngẫu nhiên trong kho**. Chọn **Tất cả các nhóm** để trộn toàn bộ kho hoặc **Minecraft parkour** để chỉ dùng cảnh parkour. Quy trình mới mặc định xoay cả kho khi server đã cài gói nền. Quy trình đang dùng tệp riêng giữ lựa chọn đã lưu. **Dùng một mẫu trong kho** cố định cảnh đã chọn. **Tải nền từ máy** dùng video riêng trong workspace.
4. Chọn tài khoản đích, định dạng **Reel** và chế độ duyệt, rồi **Lưu → Dựng thử để duyệt**. Trong **Kết quả chạy → Duyệt kết quả**, kiểm tra tên nền, video và mô tả của Page. **Duyệt và đưa vào lịch** khi đã vừa ý.

Ví dụ, tạo quy trình “Threads về GTA → Page Góc GTA”, chọn nhóm **Minecraft parkour** và để giọng đọc luân phiên. Bài đầu và bài kế tiếp được rút hai nền khác nhau. Studio dùng hết các mẫu của nhóm rồi mới xáo lại. Nếu nhóm có nhiều mẫu, lượt cuối vòng trước và lượt đầu vòng sau cũng khác nhau. Dựng lại chính lượt bị lỗi giữ lựa chọn của lượt đó. Mỗi quy trình có lịch sử riêng. Các tài khoản đích cùng nhận một video của một lượt dựng. Để hai Page có cách xoay riêng, tạo hai quy trình.

## Footage trong kho

Gói gồm các trích đoạn Minecraft parkour, đường đua GTA V, Subway Surfers, Forza, Roblox và cảnh thiên nhiên. Mỗi MP4 dọc 720 × 1280, 24 hình/giây, dài khoảng 14 giây. Tất cả nền đã bỏ âm thanh. Worker lặp hình đến hết phần đọc. Có thể dùng nền và thẻ chữ hoàn toàn không cần AI. VieNeu-TTS là lựa chọn riêng để đọc lời.

Hai kênh YouTube **GameplaysForFree** và **Orbital – No Copyright Gameplay** cung cấp gameplay cho video đã biên tập. Khi chọn mỗi video, nhóm dự án đối chiếu trường giấy phép YouTube với chỉ dẫn trong phần mô tả của tác giả. **GameplaysForFree** cũng dẫn tới kênh TikTok của mình. Các trích đoạn ở đây lấy từ bản tác giả đăng trên YouTube. Cảnh thiên nhiên lấy từ trang tệp Wikimedia Commons ghi CC0. Danh sách bên dưới có đủ tác giả, nguồn và giấy phép cho từng cảnh. [GameplaysForFree trên YouTube](https://www.youtube.com/channel/UCyjMmPUSDB8yzb4GutNbasw) · [TikTok của tác giả](https://www.tiktok.com/@gameplaysforfree) · [Orbital trên YouTube](https://www.youtube.com/channel/UCTGjE7hWuBRNqU-OnVSzq3Q) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/)

Nguồn gameplay yêu cầu ghi công. Studio thêm tên tác giả, link gốc, link giấy phép và thông tin biên tập vào mô tả của đích đăng khi dùng các mẫu CC BY. Nếu sửa mô tả ở màn duyệt, Studio bổ sung lại dòng còn thiếu lúc xếp lịch. Khi tải MP4 rồi tự đăng trên Facebook, TikTok hoặc YouTube, sao chép cả mô tả. Tác giả hướng dẫn dùng footage làm nền cho nội dung đã biên tập. Video thành phẩm vẫn chịu quy định nội dung và kiếm tiền của từng nền tảng. Gỡ watermark tự nó không cấp thêm quyền. [Giấy phép của YouTube](https://support.google.com/youtube/answer/2797468) · [Minecraft Usage Guidelines](https://www.minecraft.net/en-us/usage-guidelines) · [Quy định sở hữu trí tuệ của TikTok](https://www.tiktok.com/legal/page/global/copyright-policy/en) · [Meta về nội dung nguyên gốc](https://about.fb.com/news/2026/03/rewarding-original-creators-on-facebook/)

## Sao lưu và khôi phục gói nền

MP4, ảnh thu nhỏ, danh mục và bảng SHA-256 nằm trong thư mục **reel-backgrounds** dưới thư mục dữ liệu Studio. Trên VPS hiện tại đây là volume mà container Studio gắn vào **/srv/studio/data**. GitHub chứa mã ứng dụng, hướng dẫn và danh mục nguồn. Video nằm trong gói dữ liệu dành cho Studio và được phục vụ cho thành viên đã đăng nhập. Worker dựng từ đĩa của server, kể cả khi nguồn bên ngoài tạm thời không truy cập được.

Sao lưu cả thư mục **reel-backgrounds** cùng nhau. Công cụ sao lưu SQLite và media của workspace xử lý một kho dữ liệu khác. Khi chuyển máy, giải nén gói vào thư mục tạm riêng, chạy `sha256sum -c SHA256SUMS` ngay bên trong thư mục đó, rồi đặt thư mục đã kiểm tra vào volume dữ liệu dưới tên **reel-backgrounds**. Khởi động lại riêng Studio để nạp danh mục. Trong giao diện quản trị, mở **Kho video nền**, kiểm tra số mẫu và phát thử một mục. Với máy chưa cài gói, quản trị viên vẫn có thể tải video nền từ máy vào quy trình.

## Danh mục 50 mẫu

Bản gói **studio-reel-backgrounds-v1.tar**, 442,818,560 byte. SHA-256 `fa931a249be4fd478e425834af1fa87ace33368cab949f5cb16ed628cce0b48d`.

| Nhóm | Mẫu | Tác giả và video gốc | Giấy phép |
| --- | --- | --- | --- |
| Minecraft parkour | Băng xanh ven biển | [GameplaysForFree](<https://www.youtube.com/watch?v=3m6zubSVaeg>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Tán lá trên sườn núi | [GameplaysForFree](<https://www.youtube.com/watch?v=g9JQdSQZUlw>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Hang đuốc dưới trời sao | [GameplaysForFree](<https://www.youtube.com/watch?v=YDl4BQ5cMdg>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Cầu gỗ qua thung lũng | [GameplaysForFree](<https://www.youtube.com/watch?v=zJUivkFl3yU>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Anh đào dưới trăng | [GameplaysForFree](<https://www.youtube.com/watch?v=yE17OyiAycU>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Lối đi giữa hai sườn tuyết | [GameplaysForFree](<https://www.youtube.com/watch?v=8M6NDSHiXJ8>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Rừng thông tới hồ dung nham | [GameplaysForFree](<https://www.youtube.com/watch?v=TKwRTRXIOcs>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Bậc thềm sa thạch | [GameplaysForFree](<https://www.youtube.com/watch?v=U44KYqRYaDk>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Hành lang tím và cam | [GameplaysForFree](<https://www.youtube.com/watch?v=c3Db9IMwGNM>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Nhảy qua sông dung nham | [GameplaysForFree](<https://www.youtube.com/watch?v=BuRJi_2TE6w>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Mái đá sát làng | [GameplaysForFree](<https://www.youtube.com/watch?v=rWN0dWfxWvA>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Từ tuyết sang thành đỏ | [GameplaysForFree](<https://www.youtube.com/watch?v=DnsO0LgWvrk>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Cầu đá trên vực lửa | [GameplaysForFree](<https://www.youtube.com/watch?v=UbRFJAxGGhM>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Đường mòn dưới vòm đá | [GameplaysForFree](<https://www.youtube.com/watch?v=TRh012AksXA>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Rừng Nether xanh ngọc | [GameplaysForFree](<https://www.youtube.com/watch?v=mNgvoAcATUY>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Thang gỗ lên vách đá | [GameplaysForFree](<https://www.youtube.com/watch?v=ZKe3lItO5bs>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Từ tán cây tới đỉnh tuyết | [GameplaysForFree](<https://www.youtube.com/watch?v=2_5IHrUa7TI>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Mỏ quặng trên sườn núi | [GameplaysForFree](<https://www.youtube.com/watch?v=itYbszhzaNI>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Trụ đá tím ngoài đảo End | [GameplaysForFree](<https://www.youtube.com/watch?v=VWdgaUp5d20>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Căn phòng hồng trên dòng nham | [GameplaysForFree](<https://www.youtube.com/watch?v=SYqlmH3MXr8>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Bậc đen giữa hồ lửa | [GameplaysForFree](<https://www.youtube.com/watch?v=Mv_eQfSnqYM>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Từ địa đạo tới vườn hoa | [GameplaysForFree](<https://www.youtube.com/watch?v=vIONJG0TTqQ>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Mê cung tường khảm màu | [GameplaysForFree](<https://www.youtube.com/watch?v=FaSdXNQW6-g>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Ban công gỗ nhìn ra biển | [GameplaysForFree](<https://www.youtube.com/watch?v=hLKtm_zQQXM>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Những khối nổi trong thành đỏ | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=wM4rjuWCo20>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Đảo cỏ giữa vách xám | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=k4_TrpOwDBQ>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Lạch xanh giữa hai hang đá | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=7JdH1lsMWRM>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Minecraft parkour | Thang gỗ trong thư viện | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=RCJFLkSNpII>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Subway Surfers | Đường ray qua phố nắng | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=PSxT3HBdSN8>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Subway Surfers | Đường hầm tím | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=ClIGGnY_1c8>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Subway Surfers | Chạy dọc con kênh | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=AwQSObT2VCo>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Subway Surfers | Đường ray dưới biển | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=m2XZ_HLq43o>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Subway Surfers | Đồi xanh và mái toa tàu | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=4NDZvILKOL8>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Subway Surfers | Cầu thép vào thành phố | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=atR41nYVjB0>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Subway Surfers | Đường ray qua phố đèn | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=dgHIsHzK3b8>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| GTA V · Mega Ramp | Xe cam trên dốc sắc màu | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=bEQTUMAPFZQ>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| GTA V · Mega Ramp | Xe tím rơi xuống sân cỏ | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=YozKD4xkz1c>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| GTA V · Mega Ramp | Xe đỏ vượt lòng máng | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=tW-HIBg3HU8>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| GTA V · Mega Ramp | Nhào lộn trên máng gỗ | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=weAUrmRLpnk>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| GTA V · Mega Ramp | Xe vàng trên đường dốc | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=Wgl06wsEuq8>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Bầu trời đêm | Cực quang trong sương | [Fritzchens Fritz](<https://commons.wikimedia.org/wiki/File:Foggy_Aurora_DSC03334.webm>) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Forza | Đường rừng phủ tuyết | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=Jd0g9nNfeuY>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Roblox parkour | Nhảy qua thành cát | [Orbital - No Copyright Gameplay](<https://www.youtube.com/watch?v=mCopnSsyc8c>) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Thiên nhiên | Thác Delaneys Falls | [Psypherium](<https://commons.wikimedia.org/wiki/File:Delaneys_Falls.webm>) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Thiên nhiên | Bình minh trên bãi biển | [JaredMcKenzie](<https://commons.wikimedia.org/wiki/File:Sunrise_Glow_Over_Surf_Beach_with_Pink_Horizon_and_Vibrant_Sand_Tones.webm>) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Thiên nhiên | Suối rừng bán đảo Tsimpsean | [Extemporalist](<https://commons.wikimedia.org/wiki/File:Overlooking_a_forest_creek_in_the_Tsimpsean_Peninsula.webm>) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Thiên nhiên | Mây trên núi Okanagan | [Extemporalist](<https://commons.wikimedia.org/wiki/File:Winter_Timelapse_of_Clouds_Roiling_over_Rimrock_on_Okanagan_Mountain.webm>) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Thiên nhiên | Sứa bờm sư tử | [Benoît Prieur](<https://commons.wikimedia.org/wiki/File:VIDEO_Lion%27s_mane_jelly_Aquarium_of_the_Pacific_July_2023.webm>) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Thiên nhiên | Tuyết bên suối Bear Creek | [Extemporalist](<https://commons.wikimedia.org/wiki/File:Snow_crystals_scintillate_over_Bear_Creek.webm>) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Thiên nhiên | Ghềnh Diana Creek | [Extemporalist](<https://commons.wikimedia.org/wiki/File:Diana_Creek_Rapids.webm>) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
