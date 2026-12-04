import asyncio
import logging
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import httpx
from celery import Celery
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.application.health_profile import HEALTH_CONSENT_VERSION
from app.application.tracking import TrackingService
from app.config import get_service_settings
from app.domain.errors import NotFound
from app.domain.health import HealthProfile
from app.infrastructure.adapters.health.models import health_profiles, push_subscriptions
from app.infrastructure.adapters.health.push import send_reminder
from app.infrastructure.adapters.health.push_store import SQLPushStore
from app.infrastructure.adapters.health.store import SQLHealthStore, health_schema
from app.infrastructure.adapters.tracking.models import weigh_ins
from app.infrastructure.adapters.tracking.store import SQLTrackingStore
from app.infrastructure.database import create_database_engine

settings = get_service_settings()
logger = logging.getLogger(__name__)
celery = Celery("nyxara_fit", broker=settings.redis_url)
celery.conf.beat_schedule = {
    "weekly-calorie-review": {"task": "fit.review_calories", "schedule": 3600},
    "workout-web-push": {
        "task": "fit.workout_reminders", "schedule": 60, "options": {"expires": 55},
    },
}


# nnkienn: duyệt hồ sơ có lần cân gần đây, mỗi hồ sơ dùng giao dịch riêng
async def run_calorie_reviews(now: datetime) -> int:
    engine = create_database_engine(settings)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    reviewed = 0
    try:
        async with factory() as session:
            profiles = (await session.scalars(select(weigh_ins.c.profile_id).where(
                weigh_ins.c.day >= now.date() - timedelta(days=15),
            ).distinct())).all()
        for profile_id in profiles:
            async with factory() as session:
                service = TrackingService(SQLTrackingStore(session), SQLHealthStore(session))
                try:
                    reviewed += await service.review_calories(profile_id, now)
                except NotFound:
                    continue  # Hồ sơ đã xóa sau khi lập danh sách.
    finally:
        await engine.dispose()
    return reviewed


# nnkienn: kích hoạt xét tuần theo múi giờ hồ sơ, chạy lại không cộng calo lần nữa
@celery.task(name="fit.review_calories", ignore_result=True)
def review_calories() -> None:
    asyncio.run(run_calorie_reviews(datetime.now(UTC)))


# nnkienn: kiểm lịch mới nhất tại giờ địa phương rồi gửi duy nhất mỗi trình duyệt một lần
async def run_workout_reminders(now: datetime) -> int:
    key = settings.vapid_private_key()
    if key is None:
        return 0
    engine = create_database_engine(settings)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    sent = 0
    try:
        async with factory() as session:
            profiles = (await session.execute(select(
                push_subscriptions.c.profile_id, health_profiles.c.details,
            ).join(
                health_profiles, health_profiles.c.profile_id == push_subscriptions.c.profile_id,
            ).where(health_profiles.c.details["preferred_time"].as_string().is_not(None))
                .distinct())).all()
        async with httpx.AsyncClient(timeout=5, trust_env=False) as client:
            for profile_id, snapshot in profiles:
                if due_workout_day(health_schema.validate_python(snapshot), now) is None:
                    continue
                async with factory.begin() as session:
                    health = SQLHealthStore(session)
                    try:
                        await health.lock_profile(profile_id)
                    except NotFound:
                        continue
                    if await health.consent_version(profile_id) != HEALTH_CONSENT_VERSION:
                        continue
                    record = await health.health_profile(profile_id)
                    if record is None:
                        continue
                    profile, revision = record
                    today = due_workout_day(profile, now)
                    if today is None:
                        continue
                    screening = await health.latest_screening(profile_id)
                    if screening is None or screening.result == "stop":
                        continue
                    plan = await health.plan(profile_id, today - timedelta(days=today.weekday()),
                                             revision, screening)
                    if plan is None or not any(
                        item.exercise_id for training in plan.sessions if training.day == today
                        for item in training.items
                    ) or await health.workout_days(profile_id, today, today):
                        continue
                    store = SQLPushStore(session)
                    for subscription in await store.pending(profile_id, today):
                        try:
                            status = await send_reminder(
                                client, subscription.endpoint, subscription.p256dh,
                                subscription.auth, key, settings.push_vapid_subject,
                            )
                        except httpx.HTTPError:
                            logger.warning("workout_push_transport_error")
                            continue
                        await store.delivery(subscription.id, today, status)
                        sent += 200 <= status < 300
    finally:
        await engine.dispose()
    return sent


# nnkienn: chỉ thử gửi trong cửa sổ ngắn quanh giờ nhắc theo ngày của hồ sơ
def due_workout_day(profile: HealthProfile, now: datetime) -> date | None:
    if profile.preferred_time is None:
        return None
    local = now.astimezone(ZoneInfo(profile.timezone))
    due = datetime.combine(local.date(), profile.preferred_time, local.tzinfo).astimezone(UTC)
    return local.date() if timedelta(0) <= now - due < timedelta(minutes=5) else None


# nnkienn: gửi nhắc tập theo phút khi VAPID được cấu hình
@celery.task(name="fit.workout_reminders", ignore_result=True)
def workout_reminders() -> None:
    asyncio.run(run_workout_reminders(datetime.now(UTC)))
