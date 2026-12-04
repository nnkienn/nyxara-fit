from datetime import date
from uuid import UUID, uuid4

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.errors import HealthConflict
from app.domain.push import PushSubscriptionStatus
from app.infrastructure.adapters.health.models import push_subscriptions as subscriptions


# nnkienn: quản lý đăng ký Web Push và khóa mỗi trình duyệt lúc gửi
class SQLPushStore:
    # nnkienn: dùng cùng session với giao dịch giữ đăng ký đến lúc gửi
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

    # nnkienn: đọc địa chỉ gửi đồng thời khóa đăng ký chưa gửi trong ngày
    async def pending(self, profile_id: UUID, today: date):
        return (await self.db.execute(select(subscriptions).where(
            subscriptions.c.profile_id == profile_id,
            (subscriptions.c.last_sent_day.is_(None) | (subscriptions.c.last_sent_day < today)),
        ).with_for_update(skip_locked=True))).all()

    # nnkienn: đánh dấu đã nhận hoặc gỡ ngay đăng ký hết hạn do nhà cung cấp trả về
    async def delivery(self, subscription_id: UUID, day: date, status: int) -> None:
        if status in (404, 410):
            await self.db.execute(delete(subscriptions).where(
                subscriptions.c.id == subscription_id,
            ))
        elif 200 <= status < 300:
            await self.db.execute(update(subscriptions).where(subscriptions.c.id == subscription_id)
                                  .values(last_sent_day=day))
