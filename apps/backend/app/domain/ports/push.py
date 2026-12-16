from dataclasses import dataclass, field
from datetime import date
from typing import Protocol
from uuid import UUID

from app.domain.health.profile import HealthProfile
from app.domain.push import (
    DailyLogStatus,
    PushSubscriptionStatus,
    ReminderOptions,
    ReminderState,
    WorkoutReminder,
)


# nnkienn: thông tin gửi chỉ được dùng trong worker
@dataclass(frozen=True)
class PushSubscription:
    id: UUID
    endpoint: str = field(repr=False)
    p256dh: str = field(repr=False)
    auth: str = field(repr=False)


# nnkienn: đọc và lưu đăng ký mà không phụ thuộc kho Postgres
class PushStore(Protocol):
    async def list_for(self, profile_id: UUID) -> list[PushSubscriptionStatus]: ...
    async def save(
        self, profile_id: UUID, endpoint: str, p256dh: str, auth: str,
    ) -> PushSubscriptionStatus: ...
    async def remove(self, profile_id: UUID, subscription_id: UUID) -> None: ...

    # nnkienn: chỉ giữ đăng ký trình duyệt được chọn
    async def clear_web(self, profile_id: UUID, keep: UUID | None = None) -> None: ...

    # nnkienn: đọc máy nhận và tùy chọn trong giao dịch của hồ sơ
    async def preferences(self, profile_id: UUID) -> ReminderState: ...

    # nnkienn: lưu máy nhận, phiên bản và lịch cục bộ
    async def persist(self, profile_id: UUID, state: ReminderState) -> None: ...

    # nnkienn: đọc các hồ sơ có đăng ký web đang hoạt động kèm tùy chọn nhắc
    async def reminder_profiles(self) -> list[tuple[UUID, HealthProfile, ReminderOptions]]: ...

    # nnkienn: lấy đúng đích đã chọn
    async def pending(self, profile_id: UUID, subscription_id: UUID) -> PushSubscription | None: ...

    # nnkienn: ghi kết quả một lượt nhắc cho toàn hồ sơ
    async def delivery(
        self, profile_id: UUID, subscription: PushSubscription,
        message: WorkoutReminder, status: int,
    ) -> None: ...

    # nnkienn: tổng số lần tưới đến ngày hiện tại
    async def watered(self, profile_id: UUID, today: date) -> int: ...

    # nnkienn: kiểm tra hôm nay hồ sơ đã ghi bữa xác nhận và nước uống chưa
    async def daily_log_status(self, profile_id: UUID, today: date) -> DailyLogStatus: ...
