from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import UUID
from zoneinfo import ZoneInfo

from app.application.authorization import ProfileAction, authorize
from app.application.health_profile import require_health, tracking_day
from app.domain.auth import Actor
from app.domain.calories import WeighIn, WeightConfirmationRequired
from app.domain.errors import InvalidTrackingDate
from app.domain.ports.health import HealthStore
from app.domain.ports.tracking import TrackingStore
from app.domain.tracking import (
    ActivityReport,
    Period,
    ReportWindow,
    WaterDay,
    WaterEntry,
    period_bounds,
    summarize,
)


# nnkienn: dùng chung quyền hồ sơ, đồng ý sức khỏe và chuẩn ngày cho các luồng theo dõi
class TrackingService:
    # nnkienn: nhận nhật ký và hồ sơ dùng chung một giao dịch
    def __init__(self, store: TrackingStore, health: HealthStore) -> None:
        self.store = store
        self.health = health

    # nnkienn: giữ các lần đọc tổng và ghi nhật ký nhất quán với bữa ăn và buổi tập
    @asynccontextmanager
    async def _profile(
        self, actor: Actor, action: ProfileAction, profile_id: UUID,
    ) -> AsyncIterator[tuple[str, datetime]]:
        authorize(actor, action, profile_id)
        async with self.health.transaction():
            await self.health.lock_profile(profile_id)
            profile, _ = await require_health(self.health, profile_id)
            yield profile.timezone, datetime.now(UTC)

    # nnkienn: tạo hoặc sửa lần ghi theo mã đã cấp cho thao tác đó
    async def save_water(
        self, actor: Actor, entry_id: UUID, day: date, amount_ml: int,
    ) -> tuple[WaterEntry, bool]:
        async with self._profile(actor, "write_water", actor.profile_id) as (timezone, now):
            tracking_day(day, now.astimezone(ZoneInfo(timezone)).date())
            return await self.store.save_water(actor.profile_id, entry_id, day, amount_ml, now)

    # nnkienn: đọc chi tiết lần ghi theo phiên chính chủ
    async def water(self, actor: Actor, entry_id: UUID) -> WaterEntry:
        async with self._profile(actor, "read", actor.profile_id):
            return await self.store.water(actor.profile_id, entry_id)

    # nnkienn: nếu chưa chọn ngày thì dùng hôm nay của hồ sơ
    async def water_day(
        self, actor: Actor, day: date | None, limit: int, offset: int,
    ) -> WaterDay:
        async with self._profile(actor, "read", actor.profile_id) as (timezone, now):
            day = tracking_day(day, now.astimezone(ZoneInfo(timezone)).date())
            return await self.store.water_day(actor.profile_id, day, limit, offset)

    # nnkienn: xóa lần ghi theo phiên chính chủ và cập nhật tổng ngay ở lần đọc sau
    async def delete_water(self, actor: Actor, entry_id: UUID) -> None:
        async with self._profile(actor, "write_water", actor.profile_id):
            await self.store.delete_water(actor.profile_id, entry_id)

    # nnkienn: lưu số cân thật làm nguồn cho biểu đồ lịch sử
    async def save_weight(
        self, actor: Actor, reading: WeighIn, confirmed_previous: WeighIn | None,
    ) -> bool:
        async with self._profile(actor, "write_weight", actor.profile_id) as (timezone, now):
            tracking_day(reading.day, now.astimezone(ZoneInfo(timezone)).date())
            previous = await self.store.weights(actor.profile_id, reading.day, 1, 0)
            if previous and confirmed_previous != previous[0]:
                change = Decimal(str(reading.weight_kg)) - Decimal(str(previous[0].weight_kg))
                if abs(change) > 3:
                    raise WeightConfirmationRequired(previous[0])
            return await self.store.save_weight(actor.profile_id, reading)

    # nnkienn: trả số cân lịch sử theo thứ tự gần nhất trước
    async def weight_history(
        self, actor: Actor, through: date | None, limit: int, offset: int,
    ) -> tuple[WeighIn, ...]:
        async with self._profile(actor, "read", actor.profile_id) as (timezone, now):
            through = tracking_day(through, now.astimezone(ZoneInfo(timezone)).date())
            return await self.store.weights(actor.profile_id, through, limit, offset)

    # nnkienn: kiểm quyền trước khi tiếp nhận ảnh cân cá nhân
    async def weight_photo_access(self, actor: Actor) -> None:
        authorize(actor, "write_weight", actor.profile_id)
        async with self.health.transaction():
            await require_health(self.health, actor.profile_id)

    # nnkienn: gỡ số cân nhập nhầm khỏi báo cáo của chính chủ
    async def delete_weight(self, actor: Actor, day: date) -> None:
        async with self._profile(actor, "write_weight", actor.profile_id):
            await self.store.delete_weight(actor.profile_id, day)

    # nnkienn: tổng hợp cùng số ngày đã qua của kỳ trước khi kỳ hiện tại còn dở
    async def report(
        self, actor: Actor, profile_id: UUID, period: Period, anchor: date | None,
    ) -> ActivityReport:
        async with self._profile(actor, "read_report", profile_id) as (timezone, now):
            today = now.astimezone(ZoneInfo(timezone)).date()
            start, end = period_bounds(tracking_day(anchor, today), period)
            if start == date.min:
                raise InvalidTrackingDate("Ngày đã chọn quá sớm để so sánh với kỳ trước.")
            through = min(end, today)
            previous_start, previous_end = period_bounds(start - timedelta(days=1), period)
            previous_through = previous_end
            if through < end:
                previous_through = min(previous_end, previous_start + (through - start))
            points = await self.store.report_days(
                profile_id, previous_start, through,
                include_nutrition=profile_id == actor.profile_id,
            )
        current = tuple(point for point in points if point.day >= start)
        previous = tuple(point for point in points if point.day <= previous_through)
        return ActivityReport(
            profile_id, timezone, period,
            ReportWindow(start, end, through, summarize(current)),
            ReportWindow(previous_start, previous_end, previous_through, summarize(previous)),
            current,
        )
