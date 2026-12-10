from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Literal

from app.domain.errors import HealthConflict
from app.domain.numbers import round_half_up
from app.domain.nutrition.targets import Goal


# nnkienn: số cân theo ngày
@dataclass(frozen=True)
class WeighIn:
    day: date
    weight_kg: float


# nnkienn: giữ mốc dùng để người dùng xác nhận số cân chênh hơn 3 kg
class WeightConfirmationRequired(HealthConflict):
    # nnkienn: trả mốc thực tế trong nhật ký của phiên chính chủ
    def __init__(self, previous: WeighIn) -> None:
        super().__init__("Số cân lệch hơn 3 kg. Hãy kiểm tra lại trước khi lưu.")
        self.previous = previous


# nnkienn: chênh lần cân gần nhất và xu hướng hai tuần cho thẻ dao động cân
@dataclass(frozen=True)
class WeightTrend:
    latest: WeighIn | None
    day_change_kg: float | None
    trend_kg: float | None
    fluctuation: bool


# nnkienn: chênh so với lần cân trước trong 7 ngày, xu hướng theo cửa sổ §4.4 (01 §3.2)
def weight_trend(weigh_ins: Sequence[WeighIn], today: date) -> WeightTrend:
    readings = sorted((item for item in weigh_ins if item.day <= today),
                      key=lambda item: item.day, reverse=True)
    if not readings:
        return WeightTrend(None, None, None, False)
    latest = readings[0]
    day_change = None
    if len(readings) > 1 and (latest.day - readings[1].day).days <= 7:
        day_change = round_half_up(
            Decimal(str(latest.weight_kg)) - Decimal(str(readings[1].weight_kg)), 2,
        )
    recent = [Decimal(str(item.weight_kg)) for item in readings if (today - item.day).days <= 6]
    previous = [Decimal(str(item.weight_kg)) for item in readings
                if 7 <= (today - item.day).days <= 13]
    trend = None
    if min(len(recent), len(previous)) >= 3:
        trend = round_half_up(sum(recent) / len(recent) - sum(previous) / len(previous), 2)
    return WeightTrend(latest, day_change, trend, day_change is not None and abs(day_change) >= 0.5)


# nnkienn: quyết định chỉnh mục tiêu calo hằng tuần
@dataclass(frozen=True)
class CalorieAdjustment:
    action: Literal["insufficient_data", "keep", "increase", "decrease"]
    new_calories: int
    weekly_change_pct: float | None
    reason: str


# nnkienn: kết quả lần xét tuần, tuần kết thúc theo múi giờ của hồ sơ
@dataclass(frozen=True)
class CalorieReview:
    day: date
    decision: CalorieAdjustment


# nnkienn: chỉnh calo từ hai cửa sổ cân đủ mẫu và giữ sàn an toàn §4.4
def adjust_calories(
    weigh_ins: Sequence[WeighIn],
    today: date,
    current_calories: int,
    goal: Goal,
    floor: int,
    last_adjusted_on: date | None,
) -> CalorieAdjustment:
    if last_adjusted_on is not None and (today - last_adjusted_on).days < 7:
        return CalorieAdjustment(
            "keep", current_calories, None, "Chưa đủ 7 ngày từ lần chỉnh trước.",
        )
    recent: list[Decimal] = []
    previous: list[Decimal] = []
    for reading in weigh_ins:
        days_ago = (today - reading.day).days
        if 0 <= days_ago <= 6:
            recent.append(Decimal(str(reading.weight_kg)))
        elif 7 <= days_ago <= 13:
            previous.append(Decimal(str(reading.weight_kg)))
    if min(len(recent), len(previous)) < 3:
        return CalorieAdjustment("insufficient_data", current_calories, None,
                                 "Cần ít nhất ba lần cân trong mỗi tuần.")
    before = sum(previous) / len(previous)
    change = float(round_half_up((sum(recent) / len(recent) - before) / before * 100, 2))
    low, high = {
        "lose_fat": (-1.0, -0.25), "gain_muscle": (0.1, 0.5),
        "maintain": (-0.5, 0.5), "stay_healthy": (-0.5, 0.5),
    }[goal]
    if change < low:
        return CalorieAdjustment("increase", current_calories + 150, change,
                                 "Thay đổi cân nặng thấp hơn khoảng mục tiêu.")
    if change > high:
        lowered = max(floor, current_calories - 150)
        if lowered < current_calories:
            return CalorieAdjustment("decrease", lowered, change,
                                     "Thay đổi cân nặng cao hơn khoảng mục tiêu.")
        return CalorieAdjustment(
            "keep", current_calories, change, "Đã ở mức tối thiểu an toàn.",
        )
    return CalorieAdjustment(
        "keep", current_calories, change, "Cân nặng đổi trong khoảng mục tiêu.",
    )
