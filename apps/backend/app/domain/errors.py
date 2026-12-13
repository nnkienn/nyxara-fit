from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.domain.nutrition.meals import MealWarning


# nnkienn: lỗi nghiệp vụ của backend
class DomainError(Exception):
    pass


# nnkienn: hồ sơ cơ thể nằm ngoài miền hỗ trợ
class InvalidProfile(DomainError):
    pass


# nnkienn: mục tiêu không đạt điều kiện an toàn
class UnsafeGoal(DomainError):
    pass


# nnkienn: báo lỗi chung khi thiếu phiên hoặc sai thông tin đăng nhập
class Unauthenticated(DomainError):
    pass


# nnkienn: từ chối truy cập ngoài quyền hoặc thiếu CSRF
class Forbidden(DomainError):
    pass


# nnkienn: ẩn sự tồn tại của hồ sơ ngoài quyền
class NotFound(DomainError):
    pass


# nnkienn: thông tin xác thực không hợp lệ
class InvalidAuthInput(DomainError):
    pass


# nnkienn: liên kết video thiếu hoặc sai định dạng khi duyệt
class InvalidVideoURL(DomainError):
    pass


# nnkienn: trả thời gian chờ cho client bị giới hạn đăng nhập
class RateLimited(DomainError):
    message = "Bạn thử quá nhiều lần. Vui lòng thử lại sau."

    # nnkienn: dùng chung thời gian chờ cho lỗi chống spam và trần ngày
    def __init__(self, retry_after: int) -> None:
        super().__init__(self.message)
        self.retry_after = retry_after


# nnkienn: tách trần theo gói khỏi giới hạn chống spam
class AIQuotaExceeded(RateLimited):
    message = "Hôm nay bạn đã hết lượt AI cho tính năng này. Mai mình thử lại nhé!"


# nnkienn: chặn dùng thử lặp lại hoặc khi Pro còn hiệu lực
class TrialUnavailable(DomainError):
    pass


# nnkienn: tài khoản có email cần xác minh trước khi ghi dữ liệu sức khỏe
class EmailVerificationRequired(Forbidden):
    pass


# nnkienn: thiếu điều kiện nghiệp vụ để tiếp tục sức khỏe
class HealthConflict(DomainError):
    pass


# nnkienn: đóng luồng TOTP khi không giải mã được khóa đã đăng ký
class TotpUnavailable(DomainError):
    pass


# nnkienn: báo khi nhà cung cấp xác thực không được cấu hình hoặc đang gián đoạn
class OAuthUnavailable(DomainError):
    pass



# nnkienn: thiếu dữ liệu nhãn hợp lệ để tính khẩu phần
class InvalidMeal(DomainError):
    pass


# nnkienn: nguồn tra mã vạch tạm thời không dùng được
class FoodLookupUnavailable(DomainError):
    pass


# nnkienn: báo ngày nhật ký hoặc báo cáo nằm ngoài lịch có thể đọc
class InvalidTrackingDate(DomainError):
    pass


# nnkienn: ảnh sai định dạng, kích thước hoặc không đọc được
class InvalidPhoto(DomainError):
    pass


# nnkienn: model ảnh chưa cấu hình hoặc đang gián đoạn
class PhotoUnavailable(DomainError):
    pass


# nnkienn: báo trình duyệt khi máy chủ chưa bật kênh Web Push
class PushUnavailable(DomainError):
    pass



# nnkienn: yêu cầu xem lại số trước khi ghi hoặc sửa bữa
class MealConfirmationRequired(HealthConflict):
    def __init__(self, warnings: tuple["MealWarning", ...]) -> None:
        super().__init__("Bạn kiểm tra lại khẩu phần và xác nhận nếu đã nhập đúng nhé.")
        self.warnings = warnings
