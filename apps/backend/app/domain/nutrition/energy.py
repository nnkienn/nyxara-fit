from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Literal

from app.domain.numbers import round_half_up
from app.domain.nutrition.targets import BodyProfile, basal_metabolic_rate
from app.domain.tracking import ActivityKind, FreeActivity, Intensity
from app.domain.training.workout import Workout

MAX_EXERCISE_SECONDS = Decimal(20 * 60)
MAX_WORKOUT_SECONDS = Decimal(120 * 60)


# nnkienn: Adult Compendium 2024, chỉ các mức có mô tả tương ứng trên form
# https://pacompendium.com/wp-content/uploads/2024/01/2024-adult-compendium_1_2024.pdf
ACTIVITY_MET: dict[tuple[ActivityKind, Intensity], float] = {
    ("walking", "light"): 2.8,       # 17152 đi chậm
    ("walking", "moderate"): 3.8,    # 17190 đi vừa
    ("walking", "vigorous"): 4.8,    # 17200 đi nhanh
    ("running", "moderate"): 8.5,    # 12030 chạy 8–8,4 km/h
    ("running", "vigorous"): 9.3,    # 12050 chạy 9,7–10,1 km/h
    ("cycling", "light"): 4.0,       # 01010 đạp xe thư giãn dưới 16 km/h
    ("cycling", "moderate"): 8.0,    # 01030 đạp xe 19–22 km/h
    ("dancing", "moderate"): 5.0,    # 03010 tập nhảy hiện đại
    ("swimming", "light"): 6.0,      # 18310 bơi thư giãn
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


# nnkienn: vận động ngoài lộ trình chỉ áp trần 120 phút cho từng lần ghi
def activity_kcal(activity: FreeActivity, age: int, weight_kg: float | None) -> int | None:
    if not 19 <= age <= 59 or not weight_kg or activity.intensity is None:
        return None
    met = ACTIVITY_MET.get((activity.kind, activity.intensity))
    if met is None:
        return None
    seconds = min(Decimal(activity.minutes * 60), MAX_WORKOUT_SECONDS)
    return int(round_half_up(_net_energy(weight_kg, [(met, seconds)])))


# nnkienn: giới hạn thời lượng tính MET cho cả dữ liệu tập cũ và mới
def workout_energy(
    body: BodyProfile, workouts: Iterable[Workout], met: Mapping[str, float],
    activities: Iterable[FreeActivity] = (),
) -> tuple[int, bool]:
    finished = [workout for workout in workouts if workout.phase() == "complete"]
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
    extra = sum(activity_kcal(item, body.age, body.weight_kg) or 0 for item in activities)
    return energy_expenditure(body, effort) + extra, bool(finished)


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
