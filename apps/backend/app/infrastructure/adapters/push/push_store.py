from datetime import date
from uuid import UUID, uuid4

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.errors import HealthConflict
from app.domain.health.profile import HealthProfile
from app.domain.ports.push import PushSubscription
from app.domain.push import PushSubscriptionStatus
from app.infrastructure.adapters.health.models import health_profiles
from app.infrastructure.adapters.health.models import push_subscriptions as subscriptions
from app.infrastructure.adapters.health.store import health_schema


# nnkienn: quản lý đăng ký Web Push và ngày gửi gần nhất
class SQLPushStore:
    # nnkienn: dùng session giao dịch của bên gọi
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # nnkienn: không trả địa chỉ bí mật của dịch vụ push hoặc khóa nhận
    async def list_for(self, profile_id: UUID) -> list[PushSubscriptionStatus]:
        rows = await self.db.execute(select(subscriptions.c.id, subscriptions.c.last_sent_day)
                                     .where(subscriptions.c.profile_id == profile_id))
        return [PushSubscriptionStatus(*row) for row in rows]

    # nnkienn: khóa unique theo endpoint và không cho phiên khác chiếm đăng ký
    async def save(
        self, profile_id: UUID, endpoint: str, p256dh: str, auth: str,
    ) -> PushSubscriptionStatus:
        async with self.db.begin():
            keys = {"p256dh": p256dh, "auth": auth}
            statement = insert(subscriptions).values(
                id=uuid4(), profile_id=profile_id, endpoint=endpoint, **keys,
            )
            row = (await self.db.execute(statement.on_conflict_do_update(
                index_elements=[subscriptions.c.endpoint], set_=keys,
                where=subscriptions.c.profile_id == profile_id,
            ).returning(subscriptions.c.id, subscriptions.c.last_sent_day))).one_or_none()
            if row is None:
                raise HealthConflict("Hãy hủy đăng ký hiện tại của trình duyệt rồi đăng ký lại.")
            return PushSubscriptionStatus(*row)

    # nnkienn: thu hồi lặp lại an toàn trong phạm vi tài khoản hiện tại
    async def remove(self, profile_id: UUID, subscription_id: UUID) -> None:
        async with self.db.begin():
            await self.db.execute(delete(subscriptions).where(
                subscriptions.c.id == subscription_id, subscriptions.c.profile_id == profile_id,
            ))

    # nnkienn: chọn các hồ sơ có giờ nhắc và đăng ký Web Push
    async def reminder_profiles(self) -> list[tuple[UUID, HealthProfile]]:
        rows = await self.db.execute(select(
            subscriptions.c.profile_id, health_profiles.c.details,
        ).join(
            health_profiles, health_profiles.c.profile_id == subscriptions.c.profile_id,
        ).where(health_profiles.c.details["preferred_time"].as_string().is_not(None)).distinct())
        return [
            (profile_id, health_schema.validate_python(details)) for profile_id, details in rows
        ]

    # nnkienn: đọc đăng ký chưa gửi, chỉ giữ thông tin cần cho transport
    async def pending(self, profile_id: UUID, today: date) -> list[PushSubscription]:
        rows = await self.db.execute(select(
            subscriptions.c.id, subscriptions.c.endpoint,
            subscriptions.c.p256dh, subscriptions.c.auth,
        ).where(
            subscriptions.c.profile_id == profile_id,
            (subscriptions.c.last_sent_day.is_(None) | (subscriptions.c.last_sent_day < today)),
        ))
        return [PushSubscription(*row) for row in rows]

    # nnkienn: đánh dấu đã gửi hoặc gỡ đăng ký hết hạn nếu khóa chưa được đổi
    async def delivery(self, subscription: PushSubscription, day: date, status: int) -> None:
        if status in (404, 410):
            await self.db.execute(delete(subscriptions).where(
                subscriptions.c.id == subscription.id,
                subscriptions.c.p256dh == subscription.p256dh,
                subscriptions.c.auth == subscription.auth,
            ))
        elif 200 <= status < 300:
            await self.db.execute(update(subscriptions).where(
                subscriptions.c.id == subscription.id,
                (subscriptions.c.last_sent_day.is_(None) | (subscriptions.c.last_sent_day < day)),
            ).values(last_sent_day=day))
