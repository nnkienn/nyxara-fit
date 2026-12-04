from dataclasses import replace
from datetime import date
from math import ceil
from uuid import UUID

from app.domain.errors import HealthConflict, InvalidTrackingDate
from app.domain.health import HealthProfile, body_profile
from app.domain.nutrition import (
    Targets,
    basal_metabolic_rate,
    calc_targets,
    calorie_floor,
    with_calories,
)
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


# nnkienn: mục tiêu hiệu lực dùng chung cho trang chỉ số và tổng nhật ký bữa ăn
async def effective_targets(
    store: HealthStore, profile_id: UUID, profile: HealthProfile, revision: UUID, today: date,
) -> Targets:
    body = body_profile(profile, today)
    last_weight = await store.latest_weight(profile_id, today)
    if last_weight is not None:
        body = replace(body, weight_kg=last_weight)
    targets = calc_targets(body)
    changed = await store.calorie_review(profile_id, revision, today, changed_only=True)
    if changed is None:
        return targets
    floor = ceil(calorie_floor(body, basal_metabolic_rate(body)))
    requested = changed.decision.new_calories
    return with_calories(replace(targets, floor_applied=requested <= floor), max(floor, requested))
