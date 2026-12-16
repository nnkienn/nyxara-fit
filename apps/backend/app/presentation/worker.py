import asyncio
import logging
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import httpx
from celery import Celery
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.application.push import (
    due_checkin_day,
    due_workout_day,
    pending_daily_checkin,
    pending_reminders,
)
from app.application.tracking.logs import TrackingService
from app.config import get_service_settings
from app.domain.errors import NotFound
from app.domain.ports.push import PushSubscription
from app.domain.push import WorkoutReminder
from app.infrastructure.adapters.health.store import SQLHealthStore
from app.infrastructure.adapters.push.push import send_reminder
from app.infrastructure.adapters.push.push_store import SQLPushStore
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


# nnkienn: mở lại lượt gửi lỗi nếu dấu vẫn thuộc đúng lượt thử này
RELEASE_REMINDER = """
if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
end
"""


# nnkienn: duyệt hồ sơ có lần cân gần đây, mỗi hồ sơ dùng giao dịch riêng
async def run_calorie_reviews(now: datetime) -> int:
    engine = create_database_engine(settings)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    reviewed = 0
    try:
        async with factory() as session:
            profiles = await SQLTrackingStore(session).profiles_with_weights_since(
                now.date() - timedelta(days=15),
            )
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


# nnkienn: giữ khóa Redis chống trùng theo loại nhắc và ghi lại trạng thái gửi vào DB
async def _deliver_push(
    factory: async_sessionmaker, redis: Redis, client: httpx.AsyncClient,
    key, profile_id, message: WorkoutReminder, subscription: PushSubscription, now: datetime,
) -> int:
    prefix = "daily-checkin" if message.kind == "daily_checkin" else "workout-reminder"
    reservation = f"fit:{prefix}:{profile_id}:{message.day}"
    attempt = uuid4().hex
    if not await redis.set(reservation, attempt, nx=True, ex=86400):
        return 0
    ttl = min(1800, int((message.at + timedelta(minutes=30) - now).total_seconds()))
    if ttl < 1:
        await redis.eval(RELEASE_REMINDER, 1, reservation, attempt)
        return 0
    try:
        status = await send_reminder(
            client, subscription.endpoint, subscription.p256dh,
            subscription.auth, key, settings.push_vapid_subject, message, ttl,
        )
    except httpx.HTTPError:
        logger.warning("push_transport_error kind=%s", message.kind)
        status = 0
    async with factory.begin() as session:
        await SQLPushStore(session).delivery(profile_id, subscription, message, status)
    if 200 <= status < 300:
        return 1
    if status:
        logger.warning("push_rejected kind=%s status=%s", message.kind, status)
    if status in (0, 429) or status >= 500:
        await redis.eval(RELEASE_REMINDER, 1, reservation, attempt)
    return 0


# nnkienn: kiểm lịch mới nhất tại giờ địa phương rồi gửi nhắc tập và nhắc ăn uống cuối ngày
async def run_workout_reminders(now: datetime) -> int:
    key = settings.vapid_private_key()
    if key is None:
        return 0
    engine = create_database_engine(settings)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    sent = 0
    try:
        async with factory() as session:
            profiles = await SQLPushStore(session).reminder_profiles()
        async with (
            Redis.from_url(settings.redis_url) as redis,
            httpx.AsyncClient(timeout=5, trust_env=False) as client,
        ):
            for profile_id, snapshot, options in profiles:
                if due_workout_day(snapshot, now) is not None:
                    async with factory() as session:
                        reminders = await pending_reminders(
                            SQLHealthStore(session), SQLPushStore(session), profile_id, now,
                        )
                    if reminders is not None:
                        sent += await _deliver_push(
                            factory, redis, client, key, profile_id,
                            reminders[0], reminders[1], now,
                        )
                if due_checkin_day(snapshot, options, now) is not None:
                    async with factory() as session:
                        checkin = await pending_daily_checkin(
                            SQLHealthStore(session), SQLPushStore(session), profile_id, now,
                        )
                    if checkin is not None:
                        sent += await _deliver_push(
                            factory, redis, client, key, profile_id,
                            checkin[0], checkin[1], now,
                        )
    finally:
        await engine.dispose()
    return sent


# nnkienn: gửi nhắc tập theo phút khi VAPID được cấu hình
@celery.task(name="fit.workout_reminders", ignore_result=True)
def workout_reminders() -> None:
    asyncio.run(run_workout_reminders(datetime.now(UTC)))
