from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Literal

from app.application.tracking.weekly_summary import weekly_streak
from app.domain.health.profile import HealthProfile, Plan, Setting
from app.domain.nutrition.calories import WeighIn, WeightTrend, weight_trend
from app.domain.nutrition.targets import Goal
from app.domain.training.exercises import Joint

PartOfDay = Literal["morning", "afternoon", "evening"]


# nnkienn: tóm tắt hôm nay đã tính sẵn để web và app cá nhân hóa màn chính
@dataclass(frozen=True)
class TodayBrief:
    day: date
    part_of_day: PartOfDay
    goal: Goal
    setting: Setting
    painful_joints: tuple[Joint, ...]
    sessions_per_week: int
    week_completed: int
    week_planned: int
    streak_weeks: int
    next_day: date | None
    weight: WeightTrend


# nnkienn: buổi sáng từ 4 giờ, buổi chiều từ 11 giờ, buổi tối từ 18 giờ theo giờ của hồ sơ
def part_of_day(now: datetime) -> PartOfDay:
    if 4 <= now.hour < 11:
        return "morning"
    return "afternoon" if 11 <= now.hour < 18 else "evening"


# nnkienn: buổi xong trong tuần, chuỗi tuần, buổi kế tiếp sau hôm nay và xu hướng cân
def today_brief(
    health: HealthProfile, plan: Plan | None, now: datetime,
    completed_days: Collection[date], weigh_ins: Sequence[WeighIn],
) -> TodayBrief:
    today = now.date()
    week_start = today - timedelta(days=today.weekday())
    sessions = plan.sessions if plan else ()
    upcoming = sorted(session.day for session in sessions if session.day > today)
    return TodayBrief(
        today, part_of_day(now), health.goal, health.setting,
        tuple(sorted(health.painful_joints)), health.sessions_per_week,
        sum(week_start <= day <= today for day in completed_days), len(sessions),
        weekly_streak(tuple(completed_days), week_start, week_in_progress=True),
        upcoming[0] if upcoming else None,
        weight_trend(weigh_ins, today),
    )
