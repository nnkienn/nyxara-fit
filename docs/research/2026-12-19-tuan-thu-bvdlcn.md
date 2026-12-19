# Tranh luận 3 bên về tuân thủ BVDLCN và UI admin · 19/12/2026

> Cuộc rà soát độc lập giữa Claude, Codex và Antigravity về câu hỏi: *"Nyxara Fit có cần làm bộ UI admin quản lý cả app lẫn web theo Luật BVDLCN 91/2025/QH15 và Nghị định 356/2025/NĐ-CP hay không?"*
> Kết luận cuối cùng và danh sách việc theo mốc nằm ở [docs/product/06-tuan-thu-du-lieu.md](../product/06-tuan-thu-du-lieu.md). Khi báo cáo gốc này và tài liệu `06` lệch nhau thì `06` thắng.
>
> **Lưu ý nguồn pháp lý:** Các điều khoản trích dẫn bên dưới được tra cứu từ nguồn công khai trên web, **chưa đối chiếu trực tiếp toàn văn PDF gốc ký số của NĐ 356/2025/NĐ-CP**.

## 1. Câu hỏi mở đầu và bối cảnh tại thời điểm rà soát

- Sản phẩm: app calo + tập luyện + AI đồng hành cho người trẻ (web/PWA + mobile Expo dùng chung backend). Ban đầu dự kiến mở beta kín cuối tháng 12/2026 (~12+ người thử Google Play kín 14 ngày), vận hành 1 người.
- Dữ liệu sức khoẻ là dữ liệu cá nhân nhạy cảm (Luật 91/2025/QH15, NĐ 356/2025/NĐ-CP, hiệu lực 01/01/2026). LLM dự phòng gửi nội dung sang API bên thứ ba khi có đồng ý.
- Hệ thống đã có các đường tự phục vụ cho chủ thể dữ liệu: tải dữ liệu (`GET /profiles/{id}/data`), rút đồng ý (`POST /profiles/{id}/withdraw-consent`), đồng ý sức khoẻ có phiên bản (`PUT /profiles/{id}/health-consent`), xoá tài khoản trong app và trên web (`/delete-account`), `/privacy`, `/terms`, webhook xoá dữ liệu Facebook/Apple.
- Admin hiện chỉ có trên web (`/admin`: duyệt video, chỉ số sản phẩm, chi phí AI; API duyệt món chưa có UI). Chỉ có một vai trò `admin` (bắt buộc 2FA), CLI `promote_admin.py`, chưa có admin trên Expo.

## 2. Lập trường từng bên

### Claude (vòng 1 — mở đầu)

- **Lập trường:** Không làm bộ UI admin quản lý rộng. Luật đòi hỏi quy trình và bằng chứng chứ không đòi màn hình; mở UI admin xem dữ liệu sức khoẻ còn làm tăng rủi ro và trái nguyên tắc tối thiểu hoá. Không làm admin trên Expo vì dùng chung backend.
- **Đề xuất thêm phần nhỏ trong `/admin` sẵn có:** (a) hàng xử lý yêu cầu chủ thể gửi qua email có hạn chót; (b) tra cứu bằng chứng đồng ý theo mã tài khoản (không hiện nội dung sức khoẻ); (c) nhật ký thao tác admin chạm dữ liệu cá nhân; (d) UI cho API duyệt món đã có. Sổ sự cố 72h và DPIA giữ dưới dạng tài liệu/runbook.

### Codex (vòng 1 — phản biện)

- **Đồng ý:** Không xây bộ UI admin tổng thể; chỉ cần admin trên web, không làm trên Expo; giữ nguyên hàng rào không cho admin xem hồ sơ sức khoẻ, nhật ký ăn uống, ảnh và hội thoại AI (`authorization.py:67-78`).
- **Phản đối / chỉ ra lỗ hổng nền tảng Claude đánh giá quá lạc quan:**
  1. **Đồng ý chưa có lịch sử:** `health/store.py:153-182` dùng upsert, ghi đè phiên bản và thời điểm cũ (cả sức khoẻ lẫn AI).
  2. **Rút đồng ý làm mất bằng chứng:** `accounts.py:818-819` gọi `reset_profile()`, xoá rồi tạo lại profile; hai bảng consent đều `ON DELETE CASCADE` (`health/models.py:26-31,58-64`).
  3. **Thông báo xin đồng ý thiếu tính nhạy cảm:** `standard.ts:1089-1092` chưa nêu rõ đây là dữ liệu cá nhân nhạy cảm (Điều 6 NĐ 356).
  4. **Thiếu cơ chế hạn chế/phản đối xử lý mà vẫn giữ dữ liệu** (Điều 5 NĐ 356: phản hồi 2 ngày làm việc, thực hiện thường 15 ngày).
  5. **Mốc 60 ngày DPIA/TIA ở `docs/deploy.md:106` bị hiểu sai:** Điều 21(1) Luật 91 tính DPIA từ **ngày đầu tiên xử lý dữ liệu cá nhân**; Điều 20(2) tính TIA từ **ngày đầu tiên chuyển dữ liệu xuyên biên giới**; Điều 38(2)-(3) loại trừ ưu đãi miễn trừ cho doanh nghiệp nhỏ/siêu nhỏ/khởi nghiệp khi trực tiếp xử lý dữ liệu nhạy cảm. Do đó beta kín có dữ liệu thật đã có thể khởi động đồng hồ 60 ngày.
- **Đề xuất ban đầu của Codex:** Sửa nền tảng tuân thủ trước beta; trước phát hành chính thức bổ sung trang nhỏ `/admin/privacy` + tách quyền phụ trách dữ liệu + cờ hạn chế xử lý; tách UI duyệt món ra khỏi phạm vi tuân thủ.

### Antigravity (vòng 1 — kiểm chứng & phản biện cả Claude lẫn Codex)

- **Đồng ý:** Không làm bộ UI admin rộng, không admin trên Expo, không mở quyền xem dữ liệu sức khoẻ; ưu tiên vá nền tảng tuân thủ trước UI; tách UI duyệt món khỏi phạm vi nghị định.
- **Kiểm chứng trích dẫn pháp lý của Codex (tra cứu nguồn công khai, chưa đọc PDF gốc NĐ 356):**
  - Xác nhận Điều 6 NĐ 356, Điều 20(2), Điều 21(1), Điều 23 (72 giờ + lập biên bản xác nhận vi phạm), Điều 38(2)-(3) Luật 91.
  - Bổ sung **Điều 9(2) Luật 91**: đồng ý hợp lệ phải nêu rõ danh tính **Bên kiểm soát dữ liệu**.
  - Chi tiết hoá **Điều 5 NĐ 356**: phản hồi 02 ngày làm việc; hạn thực hiện chia bậc **10 ngày** (xem/sửa/cung cấp, +5 ngày nếu có bên thứ ba), **15 ngày** (rút đồng ý/hạn chế/phản đối, +5 ngày nếu có bên thứ ba), **20 ngày** (xoá, tối đa 30 ngày nếu có bên thứ ba), gia hạn tối đa 1 lần.
  - Chỉ ra hệ quả thứ ba của **Điều 38(2)-(3) Luật 91**: ngoài DPIA/TIA, còn loại trừ miễn trừ **Điều 33(2) Luật 91** (bộ phận/nhân sự bảo vệ DLCN hoặc thuê dịch vụ — theo Điều 13 NĐ 356, độ chắc chắn trung bình–cao, đòi hỏi tiêu chuẩn trình độ/kinh nghiệm/đào tạo và chỉ định bằng văn bản).
- **Phản biện thêm các lỗ hổng code và điểm quá tay Codex bỏ sót:**
  1. **Quá tay nếu làm `/admin/privacy` + tách role trước phát hành khi chỉ có 1 người vận hành:** email + sổ theo dõi có hạn + CLI chỉ đọc an toàn hơn, giảm bề mặt tấn công web.
  2. **Xuất dữ liệu (`GET /profiles/{id}/data`) bị thiếu:** `health/store.py:92-125` chỉ xuất bảng sức khoẻ/nhật ký; thiếu `users` (email, gói Pro), `auth_identities`, `auth_sessions`, `auth_events`, `households`/`household_members`, `push_subscriptions`, `referrals`.
  3. **Đồng ý AI bên thứ ba bị đứt đoạn trên mobile & thiếu nội dung xuyên biên giới:** Expo không có màn gọi `/profiles/me/ai-preferences`; `/privacy` ghi "trong Cài đặt trên web"; `aiNotice` chưa nêu chuyển dữ liệu ra nước ngoài dù production không có GPU và dùng `LLM_BACKUP_*`.
  4. **Màn xin đồng ý thiếu Bên kiểm soát & mobile `standard` thiếu ô tích chọn:** `standard.ts` không nêu tên pháp lý bên kiểm soát; `FIT_CONTACT_EMAIL` không bắt buộc; `coach-setup.tsx` chế độ Tiêu chuẩn không có checkbox như web `health-forms.tsx`.
  5. **Luồng xuyên biên giới ngầm từ hạ tầng ngay cả khi tắt AI:** mọi traffic đi qua Cloudflare Tunnel, cộng thêm SMTP và OAuth Google/Apple/Facebook; tắt AI không tự loại trừ TIA.

### Codex (vòng 2 — đối chiếu và rút đề xuất)

- **Xác nhận 3 phát hiện code của Antigravity:**
  1. `export_data` thiếu bảng tài khoản/xác thực/gia đình/push/giới thiệu — **xác nhận** (lưu ý lọc bỏ mật khẩu băm, token, khoá push và dữ liệu người khác).
  2. Mobile thiếu `/profiles/me/ai-preferences` — **xác nhận**.
  3. Cloudflare Tunnel đi qua hạ tầng ngoài ngay cả khi tắt AI — **xác nhận một phần** (cần kiểm tra cấu hình vùng thực tế và Cloudflare Regional Services theo Điều 20 Luật 91).
- **Rút lại đề xuất `/admin/privacy` trước phát hành:** đồng ý với Antigravity rằng đội 1 người dùng email + sổ theo dõi + CLI chỉ đọc phù hợp hơn; chỉ xây UI khi lượng yêu cầu hoặc nhiều người vận hành thực sự đòi hỏi.
- **Giữ quan điểm:** đưa khả năng thực thi quyền chủ thể (xuất đủ dữ liệu, hạn chế xử lý, kiểm chứng thao tác) lên sớm khi bắt đầu nhận dữ liệu thật.

## 3. Chỗ ba bên lệch và cách chốt

| Chủ đề | Lệch giữa ba bên | Cách chốt |
|---|---|---|
| Bộ UI admin quản lý rộng & admin trên Expo | Cả ba đồng ý ngay từ vòng 1 | **Không làm.** Admin chỉ ở web và không xem dữ liệu sức khoẻ/chat/ảnh. |
| UI duyệt món (`dish-candidates`...) | Claude ghép vào `/admin` đề xuất ban đầu; Codex & Antigravity phản đối | **Tách riêng** sang backlog vận hành sản phẩm, không thuộc hạng mục tuân thủ nghị định. |
| Trang `/admin/privacy` + tách quyền + nhật ký thao tác admin | Claude & Codex vòng 1 đề xuất làm sớm; Antigravity phản đối cho đội 1 người; Codex vòng 2 đồng ý rút khỏi mốc trước phát hành | **Chủ dự án chốt (19/12/2026):** sau này **sẽ có thêm người vận hành**, nên `/admin/privacy` + tách quyền + nhật ký thao tác admin **không làm trước beta**, nhưng **bắt buộc làm trước khi người vận hành mới vào hệ thống**. |
| Bằng chứng đồng ý, xuất đủ dữ liệu, consent & AI trên mobile | Claude ban đầu đánh giá đã đủ self-service; Codex & Antigravity chỉ ra thiếu lịch sử, cascade-delete, thiếu bảng xuất, thiếu màn AI và checkbox trên mobile | **Làm ngay trước beta** (Claude làm bảng `consent_events` + mở rộng `export_data`; Antigravity làm cấu hình bên kiểm soát, copy consent/AI/`/privacy`, checkbox & màn AI trên mobile, bộ tài liệu vận hành). |
| Mốc 60 ngày DPIA/TIA & thời điểm mở beta | `docs/deploy.md` ghi "vận hành chính thức"; Codex & Antigravity chỉ ra tính từ ngày đầu xử lý / chuyển dữ liệu thật | **Chủ dự án chốt (19/12/2026):** **lùi beta**; ngày mở beta có dữ liệu thật = **ngày 0** của hạn 60 ngày nộp DPIA/TIA. |
| Tư cách pháp lý bên kiểm soát dữ liệu | Cả Codex và Antigravity đều đặt câu hỏi mở (cá nhân / hộ kinh doanh / doanh nghiệp) | **Chủ dự án chốt (19/12/2026):** Nyxara Fit **đứng tên cá nhân** (chủ dự án là bên kiểm soát dữ liệu). |
