# nnkienn: kiểm quyền đăng ký và điều kiện gửi nhắc tập
from datetime import UTC, date, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from app.application.auth.authorization import authorize
from app.application.health.profile import HEALTH_CONSENT_VERSION
from app.domain.auth.accounts import Actor
from app.domain.errors import NotFound, PushUnavailable
from app.domain.health.profile import HealthProfile
from app.domain.ports.health import HealthStore
from app.domain.ports.push import PushStore, PushSubscription
from app.domain.push import PushSubscriptionStatus


# nnkienn: áp dụng quyền chính chủ trước khi truy cập đăng ký trình duyệt
class PushService:
    # nnkienn: dùng khóa VAPID công khai đã nạp trong cấu hình
    def __init__(self, store: PushStore, public_key: str | None) -> None:
        self.store = store
        self.public_key = public_key

    # nnkienn: trả khóa công khai và đăng ký của phiên hiện tại
    async def settings(self, actor: Actor) -> tuple[str | None, list[PushSubscriptionStatus]]:
        authorize(actor, "push_preferences", actor.profile_id)
        return self.public_key, await self.store.list_for(actor.profile_id)

    # nnkienn: chỉ nhận đăng ký khi backend đã bật Web Push
    async def subscribe(
        self, actor: Actor, endpoint: str, p256dh: str, auth: str,
    ) -> PushSubscriptionStatus:
        authorize(actor, "push_preferences", actor.profile_id)
        if self.public_key is None:
            raise PushUnavailable("Máy chủ chưa bật thông báo trên web.")
        return await self.store.save(actor.profile_id, endpoint, p256dh, auth)

    # nnkienn: bỏ đăng ký của chính chủ theo mã
    async def unsubscribe(self, actor: Actor, subscription_id: UUID) -> None:
        authorize(actor, "push_preferences", actor.profile_id)
        await self.store.remove(actor.profile_id, subscription_id)


# nnkienn: chỉ thử gửi trong cửa sổ ngắn quanh giờ nhắc theo ngày của hồ sơ
def due_workout_day(profile: HealthProfile, now: datetime) -> date | None:
    if profile.preferred_time is None:
        return None
    local = now.astimezone(ZoneInfo(profile.timezone))
    due = datetime.combine(local.date(), profile.preferred_time, local.tzinfo).astimezone(UTC)
    return local.date() if timedelta(0) <= now - due < timedelta(minutes=5) else None


# nnkienn: chốt đăng ký đủ điều kiện trong một giao dịch ngắn với hồ sơ
async def pending_reminders(
    health: HealthStore, store: PushStore, profile_id: UUID, now: datetime,
) -> tuple[date, list[PushSubscription]] | None:
    async with health.transaction():
        try:
            await health.lock_profile(profile_id)
        except NotFound:
            return None
        if await health.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
            return None
        record = await health.health_profile(profile_id)
        if record is None:
            return None
        profile, revision = record
        today = due_workout_day(profile, now)
        if today is None:
            return None
        screening = await health.latest_screening(profile_id)
        if screening is None or screening.result == "stop":
            return None
        plan = await health.plan(profile_id, today - timedelta(days=today.weekday()),
                                 revision, screening)
        if plan is None or not any(
            item.exercise_id for training in plan.sessions if training.day == today
            for item in training.items
        ) or await health.workout_days(profile_id, today, today):
            return None
        return today, await store.pending(profile_id, today)
