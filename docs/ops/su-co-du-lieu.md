# Runbook xử lý sự cố lộ lọt dữ liệu cá nhân (mốc 72 giờ)

> Áp dụng cho mọi nghi ngờ hoặc xác nhận truy cập trái phép, rò rỉ, mất mát hoặc phá huỷ ngoài ý muốn đối với dữ liệu cá nhân (đặc biệt là dữ liệu sức khoẻ nhạy cảm) trên Nyxara Fit.
>
> **Cảnh báo nguồn pháp lý:** Trích dẫn Điều 23 Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 được đối chiếu qua tra cứu nguồn công khai (**độ chắc chắn cao về mốc 72 giờ và yêu cầu lập biên bản**); cần kiểm tra thêm biểu mẫu/hướng dẫn chi tiết của NĐ 356/2025/NĐ-CP bản gốc ký số trước khi nộp thực tế.

## 1. Chuỗi hành động theo thứ tự ưu tiên

### Bước 1 — Phát hiện và ghi mốc thời gian (T+0 giờ)
- Ghi ngay **thời điểm phát hiện chính xác** (ngày, giờ, múi giờ `Asia/Ho_Chi_Minh`) — đây là mốc tính hạn **72 giờ** theo Điều 23 khoản 1 Luật 91/2025/QH15.
- Tạo mã sự cố (`INC-YYYYMMDD-NN`) và mở ghi chép riêng **ngoài git** để lưu toàn bộ mốc thời gian, lệnh đã chạy và bằng chứng log.

### Bước 2 — Khoanh vùng ngay lập tức (T+0 đến T+2 giờ)
- **Không xoá log** trước khi sao lưu phục vụ điều tra; ưu tiên cắt đường rò rỉ trước:
  - Thu hồi ngay khoá/bí mật nghi lộ: `AUTH_SIGNING_KEY` (ép đăng xuất mọi phiên), `AUTH_TOTP_KEY` (cẩn trọng vì ảnh hưởng 2FA hiện có — chỉ xoay khi xác nhận lộ), `TUNNEL_TOKEN`, `SMTP_PASSWORD`, `LLM_BACKUP_API_KEY`, OAuth client secrets.
  - Nếu nghi lộ máy chủ hoặc database: tách `cloudflared` (`docker compose ... stop cloudflared`) để ngừng nhận lưu lượng ngoài, giữ nguyên Postgres/Redis để chụp bằng chứng.
  - Nếu nghi lộ tệp backup (`~/nyxara-fit-backups`): thu hồi quyền truy cập máy lưu bản sao, đổi mật khẩu/khoá SSH.
- Kiểm tra `auth_events` và log truy cập của Cloudflare/web/API để tìm IP, mốc giờ và điểm xâm nhập.

### Bước 3 — Đánh giá phạm vi và mức độ rủi ro (T+2 đến T+12 giờ)
Xác định rõ 5 câu hỏi:
1. **Dữ liệu nào bị ảnh hưởng?** (Tài khoản/email, hồ sơ sức khoẻ, nhật ký bữa ăn/cân nặng/tập luyện, mã phiên, hay chỉ metadata kỹ thuật?)
2. **Số lượng chủ thể dữ liệu bị ảnh hưởng?** (Ước tính chính xác nhất tại thời điểm đánh giá.)
3. **Dữ liệu đã bị đọc/sao chép, bị sửa đổi, hay chỉ bị truy cập tạm thời?** (Kiểm tra mã hoá: mật khẩu băm Argon2id, refresh token lưu hash, ảnh món không lưu đĩa.)
4. **Nguyên nhân gốc là gì và đã được bịt kín chưa?**
5. **Có nguy cơ gây tổn hại tới quyền và lợi ích hợp pháp của chủ thể dữ liệu hoặc thuộc diện phải thông báo theo Điều 23 Luật 91 không?** (Với dữ liệu sức khoẻ nhạy cảm bị lộ ra ngoài, mặc định coi là **thuộc diện phải thông báo**.)

### Bước 4 — Thông báo Cục A05 (Bộ Công an) trong vòng 72 giờ (Điều 23 khoản 1 Luật 91)
- Chậm nhất **72 giờ** kể từ thời điểm phát hiện (Bước 1), gửi thông báo vi phạm quy định bảo vệ dữ liệu cá nhân tới **Cơ quan chuyên trách bảo vệ dữ liệu cá nhân (Cục An ninh mạng và phòng, chống tội phạm sử dụng công nghệ cao — A05, Bộ Công an)** theo kênh/biểu mẫu quy định tại NĐ 356/2025/NĐ-CP.
- Nếu chưa điều tra xong toàn bộ trong 72 giờ: vẫn gửi báo cáo ban đầu đúng hạn 72 giờ, nêu rõ thông tin đã xác nhận, phần đang tiếp tục điều tra và lịch gửi báo cáo bổ sung. Không chờ điều tra xong hết mới báo.

### Bước 5 — Lập biên bản xác nhận vi phạm (Điều 23 khoản 2 Luật 91)
- Bắt buộc lập và lưu **Biên bản xác nhận vi phạm quy định bảo vệ dữ liệu cá nhân** (mẫu ở §2 bên dưới), ký xác nhận của Bên kiểm soát dữ liệu (chủ dự án) và các bên liên quan (nếu có). Lưu bản biên bản cùng log bằng chứng ngoài git.

### Bước 6 — Thông báo người dùng bị ảnh hưởng (nếu cần)
- Khi sự cố có nguy cơ ảnh hưởng tới quyền, lợi ích hoặc an toàn tài khoản của người dùng (lộ email, lộ dữ liệu sức khoẻ, chiếm phiên): gửi thông báo trực tiếp tới người dùng bị ảnh hưởng qua email đã đăng ký (hoặc thông báo trong app).
- Nội dung thông báo cho người dùng cần ngắn gọn, trung thực: chuyện gì đã xảy ra, nhóm dữ liệu bị ảnh hưởng, hệ thống đã làm gì để chặn, người dùng cần làm gì (ví dụ đổi mật khẩu nếu dùng lại mật khẩu đó ở nơi khác, bật 2FA, cảnh giác email lừa đảo), và email liên hệ (`FIT_CONTACT_EMAIL`).

### Bước 7 — Khắc phục triệt để và rút kinh nghiệm (Post-mortem)
- Vá nguyên nhân gốc trong code/cấu hình, bổ sung test hồi quy hoặc kiểm tra tự động trong CI.
- Cập nhật hồ sơ DPIA/TIA nếu thay đổi kiến trúc bảo mật hoặc nhà cung cấp.
- Ghi báo cáo rút kinh nghiệm (không chứa dữ liệu người thật): nguyên nhân gốc, thời gian phát hiện → khoanh vùng → thông báo, bài học hành động.

---

## 2. Mẫu biên bản xác nhận sự cố vi phạm (Điều 23 khoản 2 Luật 91)

```text
BIÊN BẢN XÁC NHẬN SỰ CỐ VI PHẠM QUY ĐỊNH BẢO VỆ DỮ LIỆU CÁ NHÂN

Mã sự cố: INC-YYYYMMDD-NN
Thời gian lập biên bản: HH:MM ngày DD/MM/YYYY (Asia/Ho_Chi_Minh)

1. Bên kiểm soát dữ liệu cá nhân:
   - Họ và tên cá nhân vận hành: [FIT_CONTROLLER_NAME]
   - Sản phẩm / hệ thống: Nyxara Fit
   - Email liên hệ: [FIT_CONTACT_EMAIL]

2. Diễn biến và mốc thời gian:
   - Thời điểm sự cố xảy ra (ước tính): ...
   - Thời điểm phát hiện: ...
   - Thời điểm khoanh vùng hoàn tất: ...
   - Thời điểm gửi thông báo tới Cục A05: ... (trước mốc +72 giờ: Có / Không, lý do nếu chậm)

3. Mô tả sự cố và nguyên nhân ban đầu:
   - Mô tả kỹ thuật: ...
   - Nguyên nhân gốc (hoặc giả thuyết đang điều tra): ...

4. Phạm vi dữ liệu cá nhân bị ảnh hưởng:
   - Nhóm dữ liệu cơ bản bị ảnh hưởng: ...
   - Nhóm dữ liệu cá nhân nhạy cảm (sức khoẻ) bị ảnh hưởng: ...
   - Số lượng chủ thể dữ liệu bị ảnh hưởng (ước tính): ...

5. Biện pháp đã áp dụng:
   - Biện pháp khoanh vùng kỹ thuật: ...
   - Biện pháp giảm thiểu hậu quả cho chủ thể dữ liệu: ...
   - Việc thông báo cho chủ thể dữ liệu bị ảnh hưởng: Đã gửi lúc ... / Chưa cần (nêu lý do)

6. Biện pháp khắc phục tiếp theo và hạn hoàn thành:
   - ...

7. Xác nhận:
   Bên kiểm soát dữ liệu cá nhân (ký, ghi rõ họ tên): ____________________
   Người liên quan / hỗ trợ kỹ thuật (nếu có):        ____________________
```
