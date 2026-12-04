from datetime import date
from uuid import UUID

from app.domain.errors import HealthConflict, InvalidTrackingDate
from app.domain.health import HealthProfile
from app.domain.ports.health import HealthStore

HEALTH_CONSENT_VERSION = "2026-12-03"


# nnkienn: xác thực ngày địa phương cho các nhật ký sức khỏe
def tracking_day(day: date | None, today: date) -> date:
    if day is not None and day > today:
        raise InvalidTrackingDate("Ngày đã chọn không thể ở trong tương lai.")
    return day if day is not None else today


# nnkienn: xác nhận quyền xử lý dữ liệu ở phiên bản hiện hành
async def require_consent(store: HealthStore, profile_id: UUID) -> None:
    if await store.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
        raise HealthConflict("Bạn cần đồng ý xử lý dữ liệu sức khỏe trước khi tiếp tục.")


# nnkienn: kiểm điều kiện đọc dữ liệu sức khỏe cho các luồng tính toán
async def require_health(store: HealthStore, profile_id: UUID) -> tuple[HealthProfile, UUID]:
    await require_consent(store, profile_id)
    record = await store.health_profile(profile_id)
    if record is None:
        raise HealthConflict("Bạn cần hoàn tất hồ sơ sức khỏe trước khi tiếp tục.")
    return record
