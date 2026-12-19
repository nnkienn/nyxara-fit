# Kiểm kê luồng dữ liệu cá nhân (phục vụ DPIA & TIA)

> Dùng làm đầu vào cho hồ sơ Đánh giá tác động xử lý dữ liệu cá nhân (DPIA — Điều 21 Luật 91/2025/QH15) và hồ sơ Đánh giá tác động chuyển dữ liệu cá nhân xuyên biên giới (TIA — Điều 20 Luật 91/2025/QH15).
> Các ô ghi **"chủ dự án điền"** là thông tin hạ tầng/hợp đồng thực tế chưa nằm trong mã nguồn; chủ dự án cần điền đủ trước khi mở beta có dữ liệu thật (ngày 0 của hạn 60 ngày).

## 1. Thông tin hạ tầng triển khai (chủ dự án điền)

| Hạng mục | Giá trị thực tế |
|---|---|
| Bên kiểm soát dữ liệu (cá nhân) | `FIT_CONTROLLER_NAME` — **chủ dự án điền** |
| Email liên hệ công khai | `FIT_CONTACT_EMAIL` — **chủ dự án điền** |
| Tên miền production | `AUTH_PUBLIC_WEB_URL` — **chủ dự án điền** |
| Vị trí máy chủ production (VPS / vật lý, nhà cung cấp, quốc gia) | **chủ dự án điền** |
| Cấu hình vùng Cloudflare (gói dịch vụ, có bật Regional Services hay không, PoP xử lý) | **chủ dự án điền** |
| Nhà cung cấp SMTP thực tế (Resend / Brevo / khác) và vùng máy chủ | **chủ dự án điền** |
| Nhà cung cấp AI dự phòng thực tế (`LLM_BACKUP_PROVIDER`, `LLM_BACKUP_BASE_URL`, quốc gia máy chủ, chính sách không dùng dữ liệu huấn luyện) | **chủ dự án điền** |
| Nơi lưu bản sao lưu ngoài máy chủ (nếu có chép `~/nyxara-fit-backups` ra nơi khác) và cách mã hoá | **chủ dự án điền** |

## 2. Kiểm kê theo nhóm dữ liệu và nơi lưu trữ

| Nhóm dữ liệu | Phân loại | Dữ liệu cụ thể trong hệ thống | Nơi lưu trữ | Thời hạn lưu / xoá | Căn cứ xử lý |
|---|---|---|---|---|---|
| Tài khoản & xác thực | Dữ liệu cơ bản | Email (nullable với hồ sơ được quản lý), mật khẩu băm Argon2id, mã định danh OAuth Google/Apple/Facebook, refresh token Apple (mã hoá Fernet), phiên (hash refresh token), passkey, `auth_events` (id, loại sự kiện, IP rút gọn, tên thiết bị), gói Free/Pro, mã mời & giới thiệu | Postgres 16 (máy chủ production); Redis 7 (rate limit, state tạm, khoá ngắn); cookie phiên web / SecureStore trên app | Trong suốt đời tài khoản; xoá khi xoá tài khoản (dấu băm chống lạm dụng tối đa 24 giờ) | Thực hiện dịch vụ theo Điều khoản sử dụng & xác thực người dùng |
| Hồ sơ thể chất & sàng lọc an toàn | **Dữ liệu cá nhân nhạy cảm** | Ngày sinh, giới tính, chiều cao, cân nặng, mục tiêu, mức vận động, nơi tập, dụng cụ, vùng đau, câu trả lời 9 câu sàng lọc | Postgres 16; bản sao lưu `pg_dump` (`~/nyxara-fit-backups`) | Đến khi sửa, rút đồng ý sức khoẻ hoặc xoá tài khoản | **Đồng ý rõ ràng** xử lý dữ liệu sức khoẻ (không tích sẵn, có phiên bản `HEALTH_CONSENT_VERSION`) |
| Nhật ký ăn uống, tập luyện, cân nặng, vận động | **Dữ liệu cá nhân nhạy cảm** | Bữa ăn, khẩu phần, công thức cá nhân, nước uống, lần cân, lộ trình tuần, hiệp tập, vận động tự do, trạng thái Vườn nhỏ, sở thích cá nhân (`user_memory`) | Postgres 16; bản sao lưu `pg_dump`; bộ nhớ đệm cục bộ trên app Expo (`expo-sqlite`) cho đồng bộ offline | Đến khi xoá từng mục, rút đồng ý sức khoẻ hoặc xoá tài khoản (app dọn cache hồ sơ khi rút đồng ý/đăng xuất) | **Đồng ý rõ ràng** xử lý dữ liệu sức khoẻ |
| Ảnh món ăn & ảnh mặt cân | **Dữ liệu cá nhân nhạy cảm** (xử lý tạm) | Ảnh đã xoá EXIF & nén ≤1MB; mã băm ảnh sạch + kết quả nhận diện tạm; tên món đề xuất đầu tiên | Xử lý trực tiếp trong **RAM** (không lưu ảnh gốc xuống đĩa/DB); Redis giữ băm + kết quả tối đa 10 phút; đối chiếu món đề xuất 24 giờ; mobile giữ tối đa 20 ảnh chờ đồng bộ <7 ngày | Hủy ngay sau xử lý / hết TTL ngắn; dọn khi rút đồng ý hoặc xoá tài khoản | **Đồng ý rõ ràng** sức khoẻ; gửi AI ngoài chỉ khi có **đồng ý AI bên thứ ba** |
| Trò chuyện trợ lý Fit & góp ý AI | **Dữ liệu cá nhân nhạy cảm** | Tin nhắn hiện tại + tối đa 8 lượt gần nhất (gửi theo request để có ngữ cảnh); chỉ số kỹ thuật `ai_calls` (không chứa nội dung sức khoẻ); câu hỏi đánh giá 👎 hoặc phần sửa món/khẩu phần (chỉ khi người dùng chọn chia sẻ) | Lịch sử chat lưu trên thiết bị người dùng; Redis lưu ngữ cảnh ngắn theo phiên; Postgres lưu `ai_calls` và phần góp ý tự chọn | Ngữ cảnh Redis tự hết hạn; góp ý & `ai_calls` gắn hồ sơ xoá khi rút đồng ý hoặc xoá tài khoản | **Đồng ý rõ ràng** sức khoẻ + **đồng ý riêng** cho chia sẻ góp ý / AI dự phòng |
| Nhắc tập & thông báo | Dữ liệu cơ bản | Giờ nhắc địa phương, ngày nhận, endpoint & khoá mã hoá Web Push (web); lịch thông báo cục bộ trên máy (Expo) | Postgres 16 (Web Push + lịch nhắc); hệ điều hành iOS/Android (local notification) | Xoá khi tắt nhắc, đăng xuất, rút đồng ý hoặc xoá tài khoản | Người dùng chủ động bật trong Cài đặt > Thông báo |
| Đo mức sử dụng sản phẩm | Dữ liệu cơ bản (gắn mã hồ sơ) | Ngày đăng ký, ngày hoạt động, loại sự kiện (tải/chia sẻ thẻ tuần, gửi lời mời) — không chứa IP hay nội dung sức khoẻ | Postgres 16 | Xoá khi rút đồng ý hoặc xoá tài khoản | Vận hành & cải thiện độ ổn định sản phẩm (công bố trong `/privacy`) |
| Bằng chứng đồng ý (`consent_events`) | Dữ liệu chứng minh tuân thủ (không chứa nội dung sức khoẻ) | Mã sự kiện, định danh tối thiểu, loại đồng ý (sức khoẻ / AI), hành động (cấp / từ chối / rút), phiên bản thông báo, mốc giờ | Postgres 16 (bảng chỉ ghi thêm, không `ON DELETE CASCADE`) | Lưu tách biệt sau khi rút đồng ý/xoá tài khoản **theo thời hạn cần để chứng minh tuân thủ** | Nghĩa vụ chứng minh đồng ý theo Luật 91/2025/QH15 & NĐ 356/2025/NĐ-CP |

## 3. Kiểm kê bên nhận dữ liệu và luồng xuyên biên giới (TIA)

| Bên nhận / Hạ tầng | Vai trò | Dữ liệu đi qua | Có ra nước ngoài không? | Căn cứ & biện pháp kiểm soát |
|---|---|---|---|---|
| **Cloudflare** (`cloudflared` Tunnel / CDN) | Định tuyến kết nối HTTPS giữa người dùng và `web:3000` (không mở cổng trực tiếp trên máy chủ) | Toàn bộ lưu lượng HTTPS (bao gồm xác thực và dữ liệu sức khoẻ trong đường truyền mã hoá TLS, giải mã tại edge Cloudflare rồi mã hoá lại vào tunnel) | **Có thể ra nước ngoài** (tuỳ PoP và cấu hình vùng — **chủ dự án điền** kết quả kiểm tra Cloudflare Regional Services) | Hạ tầng định tuyến bảo mật công bố tại `/privacy`; kiểm tra vùng xử lý & DPA Cloudflare trước khi nộp TIA |
| **Nhà cung cấp email (SMTP)** (Resend / Brevo / khác) | Gửi mã xác minh 6 số, link đặt lại mật khẩu, cảnh báo đăng nhập máy mới / đổi mật khẩu / tắt 2FA | Địa chỉ email người dùng, tiêu đề và nội dung thư xác thực/bảo mật (không kèm dữ liệu sức khoẻ) | **Có** (đa số máy chủ SMTP SaaS đặt ngoài Việt Nam — **chủ dự án điền** vùng máy chủ thật) | Cần thiết để xác thực tài khoản và bảo mật theo Điều khoản; công bố tại `/privacy` |
| **Google LLC** (Google Sign-In) | Xác thực đăng nhập khi người dùng chọn "Tiếp tục với Google" | OAuth token, mã định danh tài khoản Google, địa chỉ email (`openid email`) | **Có** (máy chủ Google đặt ngoài Việt Nam) | Người dùng chủ động chọn đăng nhập bằng Google; phạm vi tối thiểu, tuân thủ Google API Limited Use |
| **Apple Inc.** (Sign in with Apple) | Xác thực đăng nhập và thu hồi uỷ quyền khi người dùng chọn Sign in with Apple | OAuth token, mã định danh Apple, email (hoặc Hide My Email), gọi API thu hồi khi xoá tài khoản | **Có** (máy chủ Apple đặt ngoài Việt Nam) | Người dùng chủ động chọn đăng nhập bằng Apple; chỉ lưu refresh token mã hoá Fernet để thu hồi |
| **Meta Platforms, Inc.** (Facebook Login, nếu bật) | Xác thực đăng nhập và nhận webhook xoá dữ liệu Meta | OAuth token, mã định danh Facebook, email, App Secret Proof, trạng thái xoá dữ liệu | **Có** (máy chủ Meta đặt ngoài Việt Nam) | Người dùng chủ động chọn đăng nhập bằng Facebook; không nhúng Facebook Native SDK |
| **Nhà cung cấp AI dự phòng** (`LLM_BACKUP_*`) | Xử lý chat coach, đọc ảnh món/cân, tìm món theo nghĩa, ước tính món lạ, gợi ý lộ trình khi không có Ollama local | Ảnh đã xoá EXIF, mô tả món ăn, từ khoá tìm món, tin nhắn chat + ngữ cảnh ăn uống/tập luyện; **tuyệt đối không gửi tên, email, số điện thoại** | **Có** (**chủ dự án điền** nhà cung cấp & vùng máy chủ thật) | **Chỉ gửi khi hồ sơ đã đồng ý riêng AI bên thứ ba** (`PUT /profiles/me/ai-preferences` khớp phiên bản `ai_backup_notice`); tắt được bất cứ lúc nào trên web và app |
| **Dịch vụ Web Push của trình duyệt** (Google FCM / Mozilla / Apple Push) | Chuyển gói thông báo nhắc tập trên web | Payload thông báo đã mã hoá đầu cuối bằng khoá P-256 của trình duyệt và URL endpoint Web Push | **Có** (máy chủ push của hãng trình duyệt đặt ngoài Việt Nam) | Chỉ gửi khi người dùng chủ động bật nhắc tập trên web; payload mã hoá, không chứa chi tiết hồ sơ sức khoẻ |
| **Open Food Facts** (`world.openfoodfacts.org`) | Tra cứu thông tin dinh dưỡng công khai theo mã vạch sản phẩm | Chỉ mã vạch sản phẩm (`barcode`) và `User-Agent` của hệ thống — **không gửi thông tin cá nhân người dùng** | Không chuyển dữ liệu cá nhân | Tra cứu dữ liệu công khai theo mã vạch người dùng quét |

## 4. Điểm cần chủ dự án xác nhận trước khi nộp DPIA / TIA

1. Điền đầy đủ toàn bộ bảng §1 (vị trí VPS, cấu hình vùng Cloudflare, nhà cung cấp SMTP, nhà cung cấp AI dự phòng, chính sách lưu backup).
2. Kiểm tra phạm vi áp dụng ngoại lệ TIA (khoản 6 Điều 20 Luật 91/2025/QH15) đối với từng bên nhận ở §3 và đối chiếu PDF gốc NĐ 356/2025/NĐ-CP.
3. Chốt quy trình cập nhật định kỳ file này mỗi khi thêm nhà cung cấp bên thứ ba, đổi máy chủ hoặc thu thập thêm trường dữ liệu sức khoẻ mới.
