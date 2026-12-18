from dataclasses import asdict
from datetime import date
from uuid import UUID, uuid4

from pydantic import TypeAdapter
from sqlalchemy import delete, exists, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.errors import HealthConflict
from app.domain.health.profile import HealthProfile
from app.domain.ports.push import PushSubscription
from app.domain.push import (
    DailyLogStatus,
    PushSubscriptionStatus,
    ReminderOptions,
    ReminderState,
    WorkoutReminder,
)
from app.infrastructure.adapters.auth.models import auth_sessions
from app.infrastructure.adapters.health.models import health_profiles
from app.infrastructure.adapters.health.models import notification_preferences as prefs
from app.infrastructure.adapters.health.models import push_subscriptions as subscriptions
from app.infrastructure.adapters.health.store import health_schema
from app.infrastructure.adapters.meals.models import meal_logs
from app.infrastructure.adapters.tracking.models import water_logs
from app.infrastructure.adapters.tracking.store import SQLTrackingStore

options_schema = TypeAdapter(ReminderOptions)


# nnkienn: quản lý đăng ký Web Push và ngày gửi gần nhất
class SQLPushStore:
    # nnkienn: dùng session giao dịch của bên gọi
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # nnkienn: không trả địa chỉ bí mật của dịch vụ push hoặc khóa nhận
    async def list_for(self, profile_id: UUID) -> list[PushSubscriptionStatus]:
        rows = await self.db.execute(select(
            subscriptions.c.id, subscriptions.c.last_sent_day,
        ).select_from(subscriptions.join(prefs).join(auth_sessions)).where(
            subscriptions.c.profile_id == profile_id, auth_sessions.c.revoked_at.is_(None),
            auth_sessions.c.expires_at > func.now(),
        ))
        return [PushSubscriptionStatus(*row) for row in rows]

    # nnkienn: đọc theo phiên còn hoạt động, loại đăng ký đã hết hạn
    async def preferences(self, profile_id: UUID) -> ReminderState:
        sessions = auth_sessions.c
        row = (await self.db.execute(select(
            prefs, sessions.device_name, sessions.expires_at,
        ).select_from(prefs.outerjoin(auth_sessions, (
            (prefs.c.session_id == sessions.id) & sessions.revoked_at.is_(None)
            & (sessions.expires_at > func.now())
        ))).where(prefs.c.profile_id == profile_id))).mappings().one_or_none()
        if not row:
            return ReminderState()
        values = dict(row)
        del values["profile_id"]
        if values["options"]:
            values["options"] = options_schema.validate_python(values["options"])
        else:
            del values["options"]  # Đăng ký trước khi có tùy chọn dùng mặc định của miền.
        values["read_inbox_ids"] = tuple(values.get("read_inbox_ids") or ())
        state = ReminderState(**values)
        if not state.expires_at or not (state.mobile or state.subscription_id):
            state.session_id = state.subscription_id = state.device_name = None
            state.mobile = False
        return state

    # nnkienn: ghi trong cùng giao dịch với khóa hồ sơ
    async def persist(self, profile_id: UUID, state: ReminderState) -> None:
        values = asdict(state)
        del values["device_name"], values["expires_at"]
        values["read_inbox_ids"] = list(state.read_inbox_ids)[-60:]
        statement = insert(prefs).values(profile_id=profile_id, **values)
        await self.db.execute(statement.on_conflict_do_update(
            index_elements=[prefs.c.profile_id], set_=values,
        ))

    # nnkienn: tái sử dụng số lần tưới dùng để dựng Vườn nhỏ
    async def watered(self, profile_id: UUID, today: date) -> int:
        total, _, _ = await SQLTrackingStore(self.db).waterings(profile_id, today, today)
        return total

    # nnkienn: đọc nhanh hôm nay đã có ít nhất một bữa xác nhận và lần uống nước chưa
    async def daily_log_status(self, profile_id: UUID, today: date) -> DailyLogStatus:
        has_meal = bool(await self.db.scalar(select(exists().where(
            meal_logs.c.profile_id == profile_id,
            meal_logs.c.day == today,
            meal_logs.c.confirmed_at.is_not(None),
        ))))
        has_water = bool(await self.db.scalar(select(exists().where(
            water_logs.c.profile_id == profile_id,
            water_logs.c.day == today,
            water_logs.c.amount_ml > 0,
        ))))
        return DailyLogStatus(has_meal=has_meal, has_water=has_water)

    # nnkienn: khóa unique theo endpoint, dọn đăng ký đã hết phiên ở máy dùng chung trước khi lưu
    async def save(
        self, profile_id: UUID, endpoint: str, p256dh: str, auth: str,
    ) -> PushSubscriptionStatus:
        active_owner = exists(
            select(1).select_from(prefs.join(auth_sessions)).where(
                prefs.c.subscription_id == subscriptions.c.id,
                auth_sessions.c.revoked_at.is_(None),
                auth_sessions.c.expires_at > func.now(),
            )
        )
        await self.db.execute(delete(subscriptions).where(
            subscriptions.c.endpoint == endpoint,
            subscriptions.c.profile_id != profile_id,
            ~active_owner,
        ))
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
        await self.db.execute(delete(subscriptions).where(
            subscriptions.c.id == subscription_id, subscriptions.c.profile_id == profile_id,
        ))

    # nnkienn: dọn cả đăng ký cũ không gắn phiên khi tắt hoặc chọn lại máy
    async def clear_web(self, profile_id: UUID, keep: UUID | None = None) -> None:
        query = delete(subscriptions).where(subscriptions.c.profile_id == profile_id)
        if keep:
            query = query.where(subscriptions.c.id != keep)
        await self.db.execute(query)

    # nnkienn: chỉ quét các máy web được chọn và còn phiên cho cả nhắc tập lẫn nhắc cuối ngày
    async def reminder_profiles(self) -> list[tuple[UUID, HealthProfile, ReminderOptions]]:
        rows = await self.db.execute(select(
            prefs.c.profile_id, health_profiles.c.details, prefs.c.options,
        ).select_from(prefs.join(auth_sessions).join(
            health_profiles, health_profiles.c.profile_id == prefs.c.profile_id,
        )).where(
            prefs.c.subscription_id.is_not(None),
            auth_sessions.c.revoked_at.is_(None),
            auth_sessions.c.expires_at > func.now(),
        ))
        return [
            (
                key,
                health_schema.validate_python(value),
                options_schema.validate_python(opts) if opts else ReminderState().options,
            )
            for key, value, opts in rows
        ]

    # nnkienn: một đích duy nhất dù tài khoản đã đăng ký nhiều trình duyệt
    async def pending(self, profile_id: UUID, subscription_id: UUID) -> PushSubscription | None:
        row = (await self.db.execute(select(
            subscriptions.c.id, subscriptions.c.endpoint,
            subscriptions.c.p256dh, subscriptions.c.auth,
        ).where(subscriptions.c.profile_id == profile_id,
                subscriptions.c.id == subscription_id))).one_or_none()
        return PushSubscription(*row) if row else None

    # nnkienn: ghi dấu trên hồ sơ và dọn trạng thái thiết bị khi đăng ký Web Push đã hết hạn
    async def delivery(
        self, profile_id: UUID, subscription: PushSubscription,
        message: WorkoutReminder, status: int,
    ) -> None:
        if status in (404, 410):
            await self.db.execute(update(prefs).where(
                prefs.c.profile_id == profile_id,
                prefs.c.subscription_id == subscription.id,
            ).values(session_id=None, subscription_id=None, revision=prefs.c.revision + 1))
            await self.db.execute(delete(subscriptions).where(
                subscriptions.c.id == subscription.id,
                subscriptions.c.p256dh == subscription.p256dh,
                subscriptions.c.auth == subscription.auth,
            ))
        elif 200 <= status < 300:
            if message.kind == "daily_checkin":
                await self.db.execute(update(prefs).where(
                    prefs.c.profile_id == profile_id,
                    (prefs.c.last_checkin_day.is_(None) | (prefs.c.last_checkin_day < message.day)),
                ).values(last_checkin_day=message.day))
            else:
                values = {"last_day": message.day}
                if message.story:
                    values.update(story_day=message.day, story_key=message.story)
                await self.db.execute(update(prefs).where(
                    prefs.c.profile_id == profile_id,
                    (prefs.c.last_day.is_(None) | (prefs.c.last_day < message.day)),
                ).values(**values))
                await self.db.execute(update(subscriptions).where(
                    subscriptions.c.id == subscription.id,
                ).values(last_sent_day=message.day))
