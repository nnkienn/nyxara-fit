# nnkienn: hợp đồng lưu đăng ký và ghi kết quả Web Push
from dataclasses import dataclass, field
from datetime import date
from typing import Protocol
from uuid import UUID

from app.domain.health.profile import HealthProfile
from app.domain.push import PushSubscriptionStatus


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

    # nnkienn: đọc các hồ sơ có đăng ký và đã chọn giờ nhắc
    async def reminder_profiles(self) -> list[tuple[UUID, HealthProfile]]: ...

    # nnkienn: lấy đăng ký còn hạn chưa gửi trong ngày
    async def pending(self, profile_id: UUID, today: date) -> list[PushSubscription]: ...

    # nnkienn: ghi kết quả sau khi đã gửi
    async def delivery(self, subscription: PushSubscription, day: date, status: int) -> None: ...
