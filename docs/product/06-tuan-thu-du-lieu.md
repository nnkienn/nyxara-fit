# Tuân thủ bảo vệ dữ liệu cá nhân (Luật 91/2025/QH15 & NĐ 356/2025/NĐ-CP)

> Chốt ngày 19/12/2026 sau cuộc rà soát 3 bên (Claude, Codex, Antigravity) và quyết định của chủ dự án.
> Báo cáo tranh luận gốc ở [docs/research/2026-12-19-tuan-thu-bvdlcn.md](../research/2026-12-19-tuan-thu-bvdlcn.md).
>
> **Cảnh báo nguồn pháp lý:** Các điều khoản và thời hạn trong tài liệu này (và bộ tài liệu `docs/ops/`) được trích từ tra cứu nguồn công khai trên web, **chưa đối chiếu trực tiếp toàn văn PDF gốc ký số của Nghị định 356/2025/NĐ-CP**. Trước khi nộp hồ sơ DPIA/TIA lên Cục A05, chủ dự án phải đối chiếu lại với văn bản gốc.

## 1. Quyết định đã chốt (chủ dự án — 19/12/2026)

1. **Tư cách pháp lý:** Nyxara Fit **đứng tên cá nhân** — chủ dự án là **Bên kiểm soát dữ liệu cá nhân** (công bố tên thật qua `FIT_CONTROLLER_NAME` và email liên hệ qua `FIT_CONTACT_EMAIL`, bắt buộc khi chạy production).
2. **Mốc beta và đồng hồ 60 ngày:** **Lùi beta** để hoàn thiện nền tảng tuân thủ trước khi nhận dữ liệu thật. **Ngày mở beta có dữ liệu thật của người dùng là ngày 0** của thời hạn 60 ngày lập và nộp hồ sơ DPIA (Điều 21 Luật 91) và TIA (Điều 20 Luật 91) tới Cục A05 (Bộ Công an).
3. **Không làm bộ UI admin quản lý rộng, không làm admin trên Expo, không mở quyền cho admin xem dữ liệu sức khoẻ/chat/ảnh** (giữ nguyên hàng rào `authorize(...)`).
4. **Kế hoạch mở rộng nhân sự:** Sau này **sẽ có thêm người vận hành**, nên trang `/admin/privacy` tối thiểu + tách quyền quản trị + nhật ký thao tác admin sẽ làm **trước khi người vận hành mới vào hệ thống** (không làm trong đợt trước beta).
5. **Tách vận hành sản phẩm khỏi tuân thủ:** UI duyệt món (`dish-candidates`, `missing-dishes`, `dish-photo-quality`) giữ ở backlog sản phẩm, không thuộc phạm vi nghị định.

## 2. Danh sách việc theo mốc và trạng thái

### Mốc A — Trước khi mở beta có dữ liệu thật (bắt buộc)

| Hạng mục | Mô tả | Trạng thái |
|---|---|---|
| Nhật ký bằng chứng đồng ý chỉ ghi thêm (`consent_events`) | Lưu sự kiện cấp / từ chối / rút đồng ý sức khoẻ và AI; không bị xoá theo `ON DELETE CASCADE` khi rút đồng ý hoặc xoá tài khoản (migration `0037_consent_events`) | **Đã xong** (nhánh chính — Claude) |
| Mở rộng xuất dữ liệu (`GET /profiles/{id}/data`) | Xuất thêm `account`, `auth_identities`, `auth_sessions`, `auth_events`, `auth_passkeys`, `households`, `referrals`, `push_subscriptions`, `consent_events` (đã lọc trường nhạy cảm như password hash, token, khoá push) | **Đã xong** (nhánh chính — Claude) |
| Cấu hình & API Bên kiểm soát dữ liệu | Đọc `FIT_CONTROLLER_NAME` và `FIT_CONTACT_EMAIL` trong `config.py` (bắt buộc ở production), trả qua `GET /profiles/{id}/health` (`data_controller`) | **Đã xong** (nhánh `agy/privacy-consent`) |
| Nội dung xin đồng ý sức khoẻ & tăng phiên bản | Nêu rõ dữ liệu cá nhân nhạy cảm, mục đích, tên bên kiểm soát + email từ backend, quyền rút/tải/xoá (Tiêu chuẩn + Đơn giản + Anh); đổi `HEALTH_CONSENT_VERSION` sang `"2026-12-19"` | **Đã xong** (nhánh `agy/privacy-consent`) |
| Thông báo AI bên thứ ba xuyên biên giới | Cập nhật `aiNotice` (VI/EN + Đơn giản) nêu rõ AI chạy qua `{provider}` (có thể chuyển ra nước ngoài) cho trò chuyện và ảnh món/nhãn/mặt cân, ẩn định danh trong chữ còn ảnh gửi nguyên hình (đã xoá EXIF), chỉ khi đồng ý và đổi lúc nào cũng được; tăng phiên bản hash lên `fit-ai-backup-v3` (API thành model chính 18/12, ảnh gửi nguyên hình) | **Đã xong** (v3 — nhánh `agy/api-primary`) |
| Mobile Expo — ô tích chọn đồng ý & màn AI | Thêm checkbox bắt buộc ở chế độ Tiêu chuẩn trong `coach-setup.tsx` + hiện tên/email bên kiểm soát; thêm màn `Quyền riêng tư của AI` trong `home-settings.tsx` (đạt chuẩn Đơn giản) | **Đã xong** (nhánh `agy/privacy-consent`) |
| Trang `/privacy` | Nêu rõ bên kiểm soát cá nhân (`FIT_CONTROLLER_NAME`), sửa câu "Cài đặt trên web" sang web & app, liệt kê luồng xuyên biên giới (Cloudflare, SMTP, OAuth, AI dự phòng), ghi thời hạn lưu bằng chứng đồng ý "theo thời hạn cần để chứng minh tuân thủ" | **Đã xong** (nhánh `agy/privacy-consent`) |
| Tài liệu vận hành & sửa mốc `deploy.md` | Sửa mốc 60 ngày ở `docs/deploy.md`; tạo [sổ yêu cầu chủ thể](../ops/so-yeu-cau-chu-the.md), [runbook sự cố 72h](../ops/su-co-du-lieu.md), [kiểm kê luồng dữ liệu](../ops/luong-du-lieu.md) | **Đã xong** (nhánh `agy/privacy-consent`) |
| Thiết lập `.env.production` & hộp thư tiếp nhận | Chủ dự án điền `FIT_CONTROLLER_NAME`, `FIT_CONTACT_EMAIL`, lập hộp thư riêng tiếp nhận yêu cầu quyền dữ liệu và mở bản sao sổ theo dõi ngoài git | **Chờ chủ dự án** |
| Điền phần hạ tầng thực tế trong kiểm kê luồng dữ liệu | Chủ dự án điền vị trí máy chủ VPS, cấu hình vùng Cloudflare, nhà cung cấp SMTP và AI dự phòng thật trong `docs/ops/luong-du-lieu.md` | **Chờ chủ dự án** |
| Đối chiếu PDF gốc NĐ 356 & rà nghĩa vụ nhân sự BVDLCN | Kiểm tra nguyên văn PDF ký số NĐ 356 (Điều 5, Điều 6, Điều 13) và xác minh nghĩa vụ bộ phận/nhân sự BVDLCN (Điều 33(2) Luật 91) áp dụng cho **cá nhân** kiểm soát dữ liệu nhạy cảm | **Chờ chủ dự án** |

### Mốc B — Trong vòng 60 ngày kể từ ngày mở beta có dữ liệu thật (ngày 0)

| Hạng mục | Mô tả | Trạng thái |
|---|---|---|
| Nộp hồ sơ DPIA tới Cục A05 | Hoàn thiện và gửi hồ sơ đánh giá tác động xử lý dữ liệu cá nhân theo Điều 21 Luật 91/2025/QH15 trong hạn 60 ngày từ ngày đầu tiên xử lý dữ liệu thật | **Chờ mở beta (ngày 0)** |
| Nộp hồ sơ TIA tới Cục A05 | Hoàn thiện và gửi hồ sơ đánh giá tác động chuyển dữ liệu cá nhân xuyên biên giới theo Điều 20 Luật 91/2025/QH15 trong hạn 60 ngày từ ngày đầu tiên phát sinh chuyển xuyên biên giới (Cloudflare, SMTP, OAuth, AI dự phòng — tuỳ phạm vi ngoại lệ khoản 6 Điều 20) | **Chờ mở beta (ngày 0)** |
| Rà soát hợp đồng / DPA với nhà cung cấp | Lưu điều khoản xử lý dữ liệu (DPA) và kiểm tra tùy chọn vùng máy chủ (Cloudflare Regional Services, nhà cung cấp SMTP, nhà cung cấp AI dự phòng) | **Chưa làm** |

### Mốc C — Trước khi có người vận hành mới vào hệ thống

| Hạng mục | Mô tả | Trạng thái |
|---|---|---|
| Trang `/admin/privacy` tối thiểu trên web | Hàng chờ yêu cầu chủ thể (trạng thái, hạn phản hồi/thực hiện, cờ quá hạn/sắp đến hạn tính ở backend), tra cứu bằng chứng đồng ý theo email hoặc `profile_id` và xem nhật ký thao tác admin — **tuyệt đối không hiển thị dữ liệu sức khoẻ/chat/ảnh** | **Đã xong** (nhánh `agy/privacy-consent`) |
| Tách quyền quản trị | Tách `admin`, `content_admin` (duyệt video, món, chỉ số, chi phí AI) và `privacy_admin` (hàng chờ yêu cầu quyền riêng tư, tra bằng chứng đồng ý, nhật ký admin) qua `authorize(...)` (`admin_content` / `admin_privacy`), bắt buộc 2FA với mọi vai trò quản trị | **Đã xong** (nhánh `agy/privacy-consent`) |
| Bảng nhật ký thao tác admin (`admin_audit_events`) | Ghi nhận mọi thao tác ghi của admin và mọi lần tra bằng chứng đồng ý trong cùng transaction, dạng chỉ ghi thêm, không khoá ngoại và không lưu email hay nội dung sức khoẻ (migration `0038_admin_roles_audit`) | **Đã xong** (nhánh `agy/privacy-consent`) |

### Mốc D — Trước phát hành chính thức (mở công khai trên Store / chiến dịch)

| Hạng mục | Mô tả | Trạng thái |
|---|---|---|
| Cờ hạn chế / phản đối xử lý (`processing_restricted`) | Cho phép chủ thể yêu cầu tạm ngừng xử lý mới / AI mà không xoá dữ liệu hiện có, đồng bộ ngừng gửi sang bên thứ ba | **Chưa làm (ngoài phạm vi đợt này)** |
| Công cụ CLI chỉ đọc tra bằng chứng | Đã thay bằng giao diện tra cứu có kiểm quyền `privacy_admin`, bắt buộc 2FA và ghi nhật ký `admin_audit_events` trên `/admin/privacy` | **Đã thay bằng `/admin/privacy`** |
| Đối chiếu tờ khai Store | Đồng bộ `docs/store/data-inventory.md`, Google Play Data safety và Apple App Privacy với đúng danh mục dữ liệu và trang `/privacy` mới nhất | **Chưa làm** |

## 3. Việc KHÔNG làm cho mục tiêu tuân thủ

- Không xây bộ UI admin quản lý toàn diện hoặc dashboard xem hồ sơ sức khoẻ, nhật ký ăn uống, cân nặng, ảnh hay hội thoại AI của người dùng.
- Không làm màn hình admin trên ứng dụng mobile Expo.
- Không gom UI duyệt món vào danh mục bắt buộc theo nghị định.
- Không tự viết phần mềm quản lý DPIA/TIA hay ghi số năm lưu bằng chứng đồng ý không có căn cứ pháp lý.
