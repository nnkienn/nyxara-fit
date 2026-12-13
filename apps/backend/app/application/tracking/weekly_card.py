from dataclasses import dataclass
from datetime import date
from urllib.parse import urljoin

from app.application.tracking.logs import TrackingService
from app.domain.auth.accounts import Actor
from app.domain.errors import Forbidden


# nnkienn: giới hạn dữ liệu có thể đưa lên thẻ tuần
@dataclass(frozen=True)
class WeeklyCard:
    start_day: date
    end_day: date
    completed_workouts: int
    workout_streak_weeks: int
    days_in_target: int
    homepage_url: str


# nnkienn: dùng tổng kết của phiên hiện tại, bỏ bước gọi AI viết lời nhắn
async def weekly_card(
    service: TrackingService, actor: Actor, day: date | None, web_url: str,
) -> WeeklyCard:
    tracking = TrackingService(service.store, service.health, exercise_met=service.exercise_met)
    summary = await tracking.weekly_summary(actor, actor.profile_id, day)
    if summary.nutrition is None:
        raise Forbidden("Chỉ chính chủ được chia sẻ thẻ tuần.")
    week = summary.report.current
    return WeeklyCard(
        start_day=week.start_day,
        end_day=week.end_day,
        completed_workouts=week.totals.completed_workouts,
        workout_streak_weeks=summary.workout_streak_weeks,
        days_in_target=summary.nutrition.days_in_target,
        homepage_url=urljoin(web_url, "/"),
    )
