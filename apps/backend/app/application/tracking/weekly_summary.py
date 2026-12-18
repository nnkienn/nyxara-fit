import asyncio
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.application.ai_calls import attempt, local_result
from app.domain.habit_tree import GardenMessageKey, GardenProgress, weekly_garden_message_key
from app.domain.nutrition.calories import CalorieReview
from app.domain.nutrition.energy import WeeklyNutrition
from app.domain.ports.llm import LLMClient, LLMUnavailable
from app.domain.tracking import ActivityReport, ReportTotals

WEEK_MESSAGES = {
    "consistent": "Bạn đã duy trì thói quen tập luyện trong tuần này.",
    "started": "Bạn đã có một bước khởi đầu trong tuần này.",
    "ready": "Lịch tuần sẽ giúp bạn chọn buổi phù hợp khi sẵn sàng.",
}


# nnkienn: tóm tắt cùng dữ liệu đã tính và kết quả chỉnh mục tiêu nếu có quyền xem
@dataclass(frozen=True)
class WeeklySummary:
    report: ActivityReport
    calorie_review: CalorieReview | None
    message: str
    workout_streak_weeks: int
    nutrition: WeeklyNutrition | None = None
    trend_kg: float | None = None
    garden: GardenProgress | None = None
    watered_days: int | None = None
    garden_message_key: GardenMessageKey | None = None
    is_empty: bool = False

    def __post_init__(self) -> None:
        totals = self.report.current.totals
        if self.garden_message_key is None and self.garden is not None:
            object.__setattr__(
                self, "garden_message_key",
                weekly_garden_message_key(
                    totals.completed_workouts,
                    self.watered_days or 0,
                    totals.activity_minutes,
                    totals.nutrition.confirmed_meals if totals.nutrition else 0,
                ),
            )
        object.__setattr__(
            self, "is_empty", self.report.is_empty and not (self.watered_days or 0),
        )


# nnkienn: chỉ tính chuỗi tuần có buổi hoàn tất và cho tuần hiện tại thời gian để bắt đầu
def weekly_streak(days: tuple[date, ...], week_start: date, week_in_progress: bool) -> int:
    active_weeks = {day - timedelta(days=day.weekday()) for day in days}
    active = week_start
    if week_in_progress and active not in active_weeks:
        active -= timedelta(days=7)
    consecutive = 0
    while active in active_weeks:
        consecutive += 1
        active -= timedelta(days=7)
    return consecutive


# nnkienn: chỉ nhận biến thể lời nhắn đã duyệt, không để model phát sinh số liệu
class SummaryChoice(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    message: Literal["consistent", "started", "ready"]


# nnkienn: gửi tín hiệu tổng hợp thay cho tên, nội dung nhật ký và số đo
async def weekly_message(
    totals: ReportTotals, local: LLMClient | None,
    backup: Callable[[], Awaitable[LLMClient | None]] | None,
) -> str:
    choices = (
        ["consistent", "started"] if totals.completed_workouts >= 2 else
        ["started"] if totals.completed_workouts else ["ready"]
    )
    prompt = json.dumps({"choices": choices, "has_pain": totals.days_with_pain > 0})
    system = (
        "Chọn lời động viên tiếng Việt phù hợp cho tuần này. "
        "Trả JSON {\"message\": <một khóa có trong choices>}."
    )
    for index in range(2):
        model = local if index == 0 else (await backup() if backup else None)
        if model is None:
            continue
        try:
            with attempt("weekly", "weekly_v1", model):
                async with asyncio.timeout(5):
                    raw = await model.complete_json(system, prompt)
                    choice = SummaryChoice.model_validate_json(raw)
                if choice.message in choices:
                    return WEEK_MESSAGES[choice.message]
                raise ValueError
        except (LLMUnavailable, TimeoutError, ValueError):
            continue
    if local or backup:
        local_result("weekly", "weekly_v1")
    return WEEK_MESSAGES[choices[0]]
