from dataclasses import dataclass, field
from datetime import date
from urllib.parse import urljoin

from app.application.tracking.logs import TrackingService
from app.domain.auth.accounts import Actor
from app.domain.errors import Forbidden
from app.domain.habit_tree import GardenProps, Scene, StoryKey


# nnkienn: giới hạn dữ liệu có thể đưa lên thẻ tuần
@dataclass(frozen=True)
class WeeklyCard:
    start_day: date
    end_day: date
    completed_workouts: int
    workout_streak_weeks: int
    days_in_target: int
    tree_stage_index: int
    mature_tree_count: int
    story_key: StoryKey
    homepage_url: str
    scene: Scene = "window"
    props: GardenProps = field(default_factory=GardenProps)


# nnkienn: dùng tổng kết của phiên hiện tại, bỏ bước gọi AI viết lời nhắn
async def weekly_card(
    service: TrackingService, actor: Actor, day: date | None, web_url: str,
) -> WeeklyCard:
    summary = await service.weekly_summary(actor, actor.profile_id, day, use_model=False)
    garden = summary.garden
    if summary.nutrition is None or garden is None:
        raise Forbidden("Chỉ chính chủ được chia sẻ thẻ tuần.")
    week = summary.report.current
    return WeeklyCard(
        tree_stage_index=garden.stage_index,
        mature_tree_count=garden.mature_tree_count,
        story_key=garden.story_key,
        start_day=week.start_day,
        end_day=week.end_day,
        completed_workouts=week.totals.completed_workouts,
        workout_streak_weeks=summary.workout_streak_weeks,
        days_in_target=summary.nutrition.days_in_target,
        homepage_url=urljoin(web_url, "/"),
        scene=garden.scene,
        props=garden.props,
    )
