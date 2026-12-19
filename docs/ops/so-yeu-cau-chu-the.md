# Quy trình và hàng chờ theo dõi yêu cầu của chủ thể dữ liệu

> **Vận hành chính thức trên `/admin/privacy`:** Khi nhận yêu cầu qua email (`FIT_CONTACT_EMAIL`), trong ứng dụng hoặc kênh khác, người phụ trách có vai trò `privacy_admin` hoặc `admin` (đã bật xác thực hai bước 2FA) tạo và cập nhật yêu cầu trực tiếp trong hàng chờ `/admin/privacy` thay cho sổ ghi tay. **Không ghi dữ liệu người thật vào file này trong git.**
>
> **Cảnh báo nguồn pháp lý:** Bảng thời hạn bên dưới tổng hợp từ tra cứu nguồn công khai về Điều 5 Nghị định 356/2025/NĐ-CP (**mức chắc chắn: trung bình–cao, chưa đối chiếu trực tiếp PDF gốc ký số NĐ 356**). Chủ dự án cần kiểm tra lại bản gốc trước khi áp dụng chính thức.

## 1. Bảng thời hạn xử lý theo Điều 5 NĐ 356/2025/NĐ-CP

| Loại yêu cầu của chủ thể dữ liệu | Hạn phản hồi / xác nhận tiếp nhận | Hạn thực hiện tiêu chuẩn | Khi có bên thứ ba liên quan | Gia hạn tối đa |
|---|---|---|---|---|
| Yêu cầu xem, chỉnh sửa, cung cấp bản sao dữ liệu | **02 ngày làm việc** | **10 ngày** | +05 ngày (tổng tối đa 15 ngày) | Tối đa 01 lần (thông báo lý do cho chủ thể) |
| Rút lại đồng ý, hạn chế xử lý, phản đối xử lý | **02 ngày làm việc** | **15 ngày** | +05 ngày (tổng tối đa 20 ngày) | Tối đa 01 lần |
| Yêu cầu xoá dữ liệu | **02 ngày làm việc** | **20 ngày** | Tối đa **30 ngày** | Tối đa 01 lần |

*Lưu ý:* Với các yêu cầu người dùng đã tự thực hiện qua self-service (tải JSON `GET /profiles/{id}/data`, rút đồng ý `POST /profiles/{id}/withdraw-consent`, xoá tài khoản trong app hoặc `/delete-account`, callback xoá dữ liệu Facebook), hệ thống xử lý tức thì nên không cần ghi tay trừ khi phát sinh khiếu nại, lỗi kỹ thuật hoặc yêu cầu bổ sung qua email.

## 2. Quy trình xác minh danh tính trước khi thực hiện

1. **Yêu cầu gửi từ đúng email đã đăng ký và đã xác minh:** gửi mã/thư xác nhận lại vào chính địa chỉ email đó, đối chiếu mã hồ sơ nếu có.
2. **Yêu cầu gửi từ email khác hoặc hồ sơ được quản lý (không có email):**
   - Không tiết lộ sự tồn tại của tài khoản trước khi xác minh xong.
   - Hướng dẫn chủ thể tự dùng chức năng tự phục vụ trong app/web (đã xác thực phiên + mật khẩu/OAuth/2FA/mã 6 số), hoặc đối chiếu bằng chứng sở hữu tài khoản trước khi xử lý thủ công.
3. **Nguyên tắc tối thiểu hoá trong sổ theo dõi:** chỉ ghi mã tài khoản/mã yêu cầu và loại quyền; **tuyệt đối không chép nội dung sức khoẻ, nhật ký ăn uống, cân nặng hay tin nhắn chat vào sổ**.

## 3. Thao tác trên hàng chờ `/admin/privacy`

1. Đăng nhập tài khoản có vai trò `privacy_admin` hoặc `admin` đã hoàn tất 2FA và mở `/admin/privacy`.
2. Ở khối **Hàng chờ yêu cầu quyền riêng tư**, chọn kênh tiếp nhận (`email` / `in_app` / `other`), loại yêu cầu (`access`, `correction`, `deletion`, `withdrawal`, `restriction`, `objection`, `complaint`, `other`), gắn `profile_id` (nếu đã biết) và đánh dấu `identity_verified` khi đã xác minh danh tính.
   - Hệ thống tự tính `respond_by` (02 ngày làm việc theo giờ Việt Nam, bỏ thứ 7 & CN, chưa trừ ngày nghỉ lễ) và `complete_by` (10 / 15 / 20 ngày theo bảng ở §1), đồng thời sắp yêu cầu theo hạn gần nhất và gắn cờ `Quá hạn` / `Sắp đến hạn`.
   - Biểu mẫu **không có ô ghi chú tự do** để tránh chép nhầm nội dung sức khoẻ, món ăn hay hội thoại vào hàng chờ.
3. Khi cần đối chiếu bằng chứng đồng ý, dùng khối **Tra bằng chứng đồng ý** bằng email hoặc `profile_id` (nếu tài khoản đã xoá và tra bằng email không thấy, nhập `profile_id` vẫn tra được lịch sử `consent_events`). Màn hình chỉ trả trạng thái tài khoản và danh sách sự kiện đồng ý, không hiển thị dữ liệu sức khoẻ.
4. Cập nhật trạng thái yêu cầu (`open` → `waiting_identity` / `in_progress` → `done` / `rejected`). Mọi thao tác tạo, cập nhật yêu cầu và mỗi lần tra bằng chứng đồng ý đều tự động ghi vào bảng `admin_audit_events` dạng chỉ ghi thêm.

## 4. Lưu trữ bằng chứng xử lý

- Hàng chờ `privacy_requests`, nhật ký `consent_events` và nhật ký thao tác `admin_audit_events` là nguồn bằng chứng tuân thủ chính (đều không gắn khoá ngoại xoá dây chuyền theo `users`/`profiles`, nên còn nguyên sau khi xoá tài khoản).
- Nếu có trao đổi thư từ xác minh danh tính ngoài hệ thống (hộp thư `FIT_CONTACT_EMAIL`), lưu tách biệt ngoài git theo mã yêu cầu, không lưu kèm dữ liệu sức khoẻ đã bị xoá.
