from datetime import date, datetime
from typing import Protocol
from uuid import UUID

from app.domain.nutrition.calories import WeighIn
from app.domain.tracking import (
    EventKind,
    FreeActivity,
    ProductMetrics,
    ReportDay,
    WaterDay,
    WaterEntry,
)
from app.domain.training.workout import Workout


# nnkienn: ghi nhật ký và đọc số liệu đã lưu để tổng hợp báo cáo
class TrackingStore(Protocol):
    # nnkienn: lưu sự kiện do chính chủ gửi
    async def record_event(
        self, profile_id: UUID, kind: EventKind, day: date, now: datetime,
    ) -> None: ...

    # nnkienn: tổng hợp theo ngày địa phương
    async def product_metrics(self, now: datetime) -> ProductMetrics: ...

    # nnkienn: thêm một lần vận động ngoài lộ trình
    async def add_activity(self, profile_id: UUID, activity: FreeActivity) -> None: ...

    # nnkienn: nhóm theo ngày để tính tiêu hao cùng các buổi theo lịch
    async def activities_between(
        self, profile_id: UUID, start: date, end: date,
    ) -> dict[date, list[FreeActivity]]: ...

    # nnkienn: xóa đúng hoạt động thuộc hồ sơ
    async def delete_activity(self, profile_id: UUID, entry_id: UUID) -> None: ...

    async def save_water(
        self, profile_id: UUID, entry_id: UUID, day: date, amount_ml: int, now: datetime,
    ) -> tuple[WaterEntry, bool]: ...
    async def water(self, profile_id: UUID, entry_id: UUID) -> WaterEntry: ...
    async def water_day(self, profile_id: UUID, day: date, limit: int, offset: int) -> WaterDay: ...
    async def delete_water(self, profile_id: UUID, entry_id: UUID) -> None: ...
    async def save_weight(self, profile_id: UUID, reading: WeighIn) -> bool: ...
    async def weights(
        self, profile_id: UUID, through: date, limit: int, offset: int,
    ) -> tuple[WeighIn, ...]: ...
    # nnkienn: phiên bản bản ghi để coach phát hiện lần ghi cân khác cùng ngày
    async def weight_revision(self, profile_id: UUID, day: date) -> str | None: ...
    async def delete_weight(self, profile_id: UUID, day: date) -> None: ...
    # nnkienn: lấy nhật ký có thời điểm và thời lượng từng bài
    async def workouts_between(
        self, profile_id: UUID, start: date, end: date,
        exercise_id: str | None = None,
    ) -> dict[date, list[Workout]]: ...

    # nnkienn: tổng hợp trên cùng nhật ký dùng tính kỷ lục
    async def report_days(
        self, profile_id: UUID, start: date, end: date, include_nutrition: bool,
        workouts: dict[date, list[Workout]],
    ) -> tuple[ReportDay, ...]: ...

    # nnkienn: cây thói quen — tổng lượt tưới, ngày gần nhất và số lượt trong kỳ
    async def waterings(
        self, profile_id: UUID, through: date, since: date,
    ) -> tuple[int, date | None, int]: ...
    async def save_watering(self, profile_id: UUID, day: date, now: datetime) -> None: ...

    # nnkienn: chọn hồ sơ có số cân gần đây để xét mục tiêu calo
    async def profiles_with_weights_since(self, day: date) -> list[UUID]: ...
