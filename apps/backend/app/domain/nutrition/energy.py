from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import Literal

from app.domain.numbers import round_half_up
from app.domain.nutrition.targets import BodyProfile, basal_metabolic_rate
from app.domain.tracking import (
    ACTIVE_MINUTES,
    ActivityEntry,
    ActivityKind,
    ActivityOptions,
    FreeActivity,
    Intensity,
    active_day_progress,
)
from app.domain.training.workout import Workout

MAX_EXERCISE_SECONDS = Decimal(20 * 60)
MAX_WORKOUT_SECONDS = Decimal(120 * 60)


# nnkienn: Adult Compendium 2024 và chuẩn cường độ CDC/ACSM cho đủ 7 loại × 3 mức
# https://pacompendium.com/wp-content/uploads/2024/01/2024-adult-compendium_1_2024.pdf
ACTIVITY_MET: dict[tuple[ActivityKind, Intensity], float] = {
    ("walking", "light"): 2.8,        # 17152 đi chậm
    ("walking", "moderate"): 3.8,     # 17190 đi vừa
    ("walking", "vigorous"): 4.8,     # 17200 đi nhanh
    ("running", "light"): 6.0,        # 12010 chạy chậm / chạy xen đi bộ
    ("running", "moderate"): 8.5,     # 12030 chạy 8–8,4 km/h
    ("running", "vigorous"): 9.3,     # 12050 chạy 9,7–10,1 km/h
    ("cycling", "light"): 4.0,        # 01010 đạp xe thư giãn dưới 16 km/h
    ("cycling", "moderate"): 8.0,     # 01030 đạp xe 19–22 km/h
    ("cycling", "vigorous"): 10.0,    # 01040 đạp xe nhanh 22–25,5 km/h hoặc leo dốc
    ("dancing", "light"): 3.0,        # 03040 nhảy chậm, thư giãn
    ("dancing", "moderate"): 5.0,     # 03010 tập nhảy hiện đại
    ("dancing", "vigorous"): 7.3,     # 03015 nhảy cường độ cao
    ("swimming", "light"): 6.0,       # 18310 bơi thư giãn
    ("swimming", "moderate"): 8.0,    # 18240 bơi đều nhịp nhiều vòng
    ("swimming", "vigorous"): 9.8,    # 18230 bơi nhanh liên tục
    ("pickleball", "light"): 4.0,     # đánh giao lưu nhẹ nhàng
    ("pickleball", "moderate"): 5.5,  # đánh đều tay (tham chiếu Older Adult Compendium 5,3)
    ("pickleball", "vigorous"): 7.0,  # đánh căng, di chuyển liên tục
    ("other", "light"): 3.0,          # ngưỡng nhẹ chung theo cường độ tự khai
    ("other", "moderate"): 4.8,       # ngưỡng vừa chung theo cường độ tự khai
    ("other", "vigorous"): 7.0,       # ngưỡng nặng chung theo cường độ tự khai
}


# nnkienn: dùng chung phần tăng thêm sau khi trừ 1 MET nền
def _net_energy(
    weight_kg: float, activities: Iterable[tuple[float, float | Decimal]],
) -> Decimal:
    net_met_seconds = sum(
        (Decimal(str(met)) - 1) * Decimal(str(seconds)) for met, seconds in activities
    )
    return net_met_seconds * Decimal("3.5") * Decimal(str(weight_kg)) / (200 * 60)


# nnkienn: tính mức nền và phần tập thêm sau khi trừ 1 MET nền
def energy_expenditure(
    body: BodyProfile, activities: Iterable[tuple[float, float | Decimal]],
) -> int:
    calories = basal_metabolic_rate(body) * Decimal("1.2") + _net_energy(body.weight_kg, activities)
    return int(round_half_up(calories))


# nnkienn: 1 MET cá nhân hóa theo BMR (giới tính, tuổi, chiều cao, cân nặng), trừ 1 MET nền
def _body_net_energy(body: BodyProfile, met: float, seconds: Decimal) -> Decimal:
    bmr = basal_metabolic_rate(body)
    if bmr <= 0:
        return Decimal(0)
    return (Decimal(str(met)) - 1) * bmr * seconds / Decimal(86_400)


# nnkienn: vận động ngoài lộ trình dùng Corrected MET theo BMR, áp trần 120 phút mỗi lần ghi
def activity_kcal(activity: FreeActivity, body: BodyProfile) -> int | None:
    if (
        body.age < 18
        or body.weight_kg <= 0
        or body.height_cm <= 0
        or activity.intensity is None
    ):
        return None
    met = ACTIVITY_MET.get((activity.kind, activity.intensity))
    if met is None:
        return None
    seconds = min(Decimal(activity.minutes * 60), MAX_WORKOUT_SECONDS)
    return int(round_half_up(_body_net_energy(body, met, seconds)))


# nnkienn: dùng cùng thời lượng và trần MET cho thẻ vận động và tổng tiêu hao
def _workout_effort(
    finished: list[Workout], met: Mapping[str, float],
) -> list[tuple[float, Decimal]]:
    effort: list[tuple[float, Decimal]] = []
    for workout in finished:
        intervals = [
            (met[item.exercise_id], min(Decimal(str(item.elapsed_seconds)), MAX_EXERCISE_SECONDS))
            for item in (*workout.items, *workout.past_exercises)
            if item.sets_completed and item.elapsed_seconds is not None and item.exercise_id in met
        ]
        total = sum(seconds for _, seconds in intervals)
        # Co thời lượng theo tỷ lệ khi vượt trần buổi, giữ phân bố giữa các mức MET.
        scale = MAX_WORKOUT_SECONDS / total if total > MAX_WORKOUT_SECONDS else Decimal(1)
        effort.extend((level, seconds * scale) for level, seconds in intervals)
    return effort


# nnkienn: chỉ tính phần vận động có dữ liệu, tách khỏi năng lượng nền
@dataclass(frozen=True)
class ActivityDay:
    day: date
    minutes: int
    estimated_kcal: int | None
    partial: bool
    progress: float
    goal_minutes: int
    entries: list[ActivityEntry]
    goal_reached: bool = False
    options: ActivityOptions = field(default_factory=ActivityOptions)

    def __post_init__(self) -> None:
        object.__setattr__(self, "goal_reached", self.progress >= 1.0)


# nnkienn: phút ngoài lịch và thời gian tập thực tế không gồm khoảng nghỉ
def activity_day(
    day: date, body: BodyProfile, workouts: Iterable[Workout], met: Mapping[str, float],
    entries: list[ActivityEntry],
) -> ActivityDay:
    finished = [workout for workout in workouts if workout.phase() == "complete"]
    effort = _workout_effort(finished, met)
    items = [item for workout in finished for item in (*workout.items, *workout.past_exercises)
             if item.sets_completed]
    seconds = sum(item.elapsed_seconds or 0 for item in items)
    extra_minutes = sum(item.minutes for item in entries)
    minutes = extra_minutes + int(round_half_up(seconds / 60))
    known = [item.estimated_kcal for item in entries if item.estimated_kcal is not None]
    partial = len(known) < len(entries) or len(effort) < len(items)
    kcal = sum(known) + int(round_half_up(_net_energy(body.weight_kg, effort)))
    return ActivityDay(
        day, minutes, kcal if known or effort else None, partial,
        active_day_progress(len(finished), extra_minutes), ACTIVE_MINUTES, entries,
    )


# nnkienn: giới hạn thời lượng tính MET cho cả dữ liệu tập cũ và mới
def workout_energy(
    body: BodyProfile, workouts: Iterable[Workout], met: Mapping[str, float],
    activities: Iterable[FreeActivity] = (),
) -> tuple[int, bool]:
    finished = [workout for workout in workouts if workout.phase() == "complete"]
    effort = _workout_effort(finished, met)
    extra = sum(activity_kcal(item, body) or 0 for item in activities)
    return energy_expenditure(body, effort) + extra, bool(finished)


# nnkienn: trạng thái ăn trong ngày, chỉ có số khi ngày có bữa xác nhận
@dataclass(frozen=True)
class NutritionDay:
    day: date
    status: Literal[
        "unlogged", "within_target", "outside_target", "possibly_underlogged", "unsafe_goal",
    ]
    calorie_target: int | None = None
    consumed_calories: int | None = None
    expended_calories: int | None = None


# nnkienn: tổng chênh lệch chỉ gồm ngày đã ghi bữa
@dataclass(frozen=True)
class WeeklyNutrition:
    days_in_target: int
    days_logged: int
    net_calories: int | None
    days: tuple[NutritionDay, ...]


# nnkienn: tính ngưỡng ±10% theo mục tiêu của đúng ngày, không xếp loại ngày chưa ghi
def nutrition_day(
    day: date, target: int | None, consumed: int, expenditure: int, *, today: date | None = None,
) -> NutritionDay:
    if target is None:
        return NutritionDay(day, "unsafe_goal", None, consumed, expenditure)
    if today is not None and day < today and consumed < 800:
        return NutritionDay(day, "possibly_underlogged", target, consumed, expenditure)
    status = "within_target" if 90 * target <= 100 * consumed <= 110 * target else "outside_target"
    return NutritionDay(day, status, target, consumed, expenditure)


# nnkienn: cộng nạp trừ tiêu hao cùng các ngày có bữa đã xác nhận
def summarize_nutrition(days: tuple[NutritionDay, ...]) -> WeeklyNutrition:
    balances = [
        point.consumed_calories - point.expended_calories for point in days
        if point.consumed_calories is not None and point.expended_calories is not None
    ]
    return WeeklyNutrition(
        sum(point.status == "within_target" for point in days),
        len(balances), sum(balances) if balances else None, days,
    )
