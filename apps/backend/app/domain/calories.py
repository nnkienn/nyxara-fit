from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from typing import Literal

from app.domain.errors import HealthConflict
from app.domain.nutrition import Goal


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


# nnkienn: quyết định chỉnh mục tiêu calo hằng tuần
@dataclass(frozen=True)
class CalorieAdjustment:
    action: Literal["insufficient_data", "keep", "increase", "decrease"]
    new_calories: int
    weekly_change_pct: float | None
    reason: str


# nnkienn: phần chỉnh calo dành cho người dùng tự gõ (§4.4)
def adjust_calories(
    weigh_ins: Sequence[WeighIn],
    today: date,
    current_calories: int,
    goal: Goal,
    floor: int,
    last_adjusted_on: date | None,
) -> CalorieAdjustment:
    raise NotImplementedError
