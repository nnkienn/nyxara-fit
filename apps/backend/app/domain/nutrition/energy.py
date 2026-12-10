from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Literal

from app.domain.numbers import round_half_up
from app.domain.nutrition.targets import BodyProfile, basal_metabolic_rate
from app.domain.training.workout import Workout

MAX_EXERCISE_SECONDS = Decimal(20 * 60)
MAX_WORKOUT_SECONDS = Decimal(120 * 60)


# nnkienn: tính mức nền và phần tập thêm sau khi trừ 1 MET nền
def energy_expenditure(
    body: BodyProfile, activities: Iterable[tuple[float, float | Decimal]],
) -> int:
    net_met_seconds = sum(
        (Decimal(str(met)) - 1) * Decimal(str(seconds)) for met, seconds in activities
    )
    calories = (basal_metabolic_rate(body) * Decimal("1.2")
                + net_met_seconds * Decimal("3.5") * Decimal(str(body.weight_kg)) / (200 * 60))
    return int(round_half_up(calories))


# nnkienn: giới hạn thời lượng tính MET cho cả dữ liệu tập cũ và mới
def workout_energy(
    body: BodyProfile, workouts: Iterable[Workout], met: Mapping[str, float],
) -> tuple[int, bool]:
    finished = [workout for workout in workouts
                if workout.finished_at and workout.completed_sets() > 0]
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
    return energy_expenditure(body, effort), bool(finished)


# nnkienn: trạng thái ăn trong ngày, chỉ có số khi ngày có bữa xác nhận
@dataclass(frozen=True)
class NutritionDay:
    day: date
    status: Literal["unlogged", "within_target", "outside_target", "possibly_underlogged"]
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
    day: date, target: int, consumed: int, expenditure: int, *, today: date | None = None,
) -> NutritionDay:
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
