import asyncio
from datetime import UTC, datetime, timedelta

from celery import Celery
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.application.tracking import TrackingService
from app.config import get_service_settings
from app.domain.errors import NotFound
from app.infrastructure.adapters.health.store import SQLHealthStore
from app.infrastructure.adapters.tracking.models import weigh_ins
from app.infrastructure.adapters.tracking.store import SQLTrackingStore
from app.infrastructure.database import create_database_engine

settings = get_service_settings()
celery = Celery("nyxara_fit", broker=settings.redis_url)
celery.conf.beat_schedule = {
    "weekly-calorie-review": {"task": "fit.review_calories", "schedule": 3600},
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
