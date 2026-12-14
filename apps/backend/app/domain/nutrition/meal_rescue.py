from dataclasses import dataclass, field
from datetime import date, time

from app.domain.nutrition.dishes import Dish, DishServing
from app.domain.nutrition.meals import MealType


# nnkienn: khung giờ theo giờ địa phương của hồ sơ
@dataclass(frozen=True)
class RescueWindow:
    meal_type: MealType
    start: time
    end: time


WINDOWS = (
    RescueWindow("lunch", time(10, 30), time(12, 30)),
    RescueWindow("dinner", time(16, 30), time(19)),
)


# nnkienn: lựa chọn hiện thẻ và các mã đã trả trong hai ngày gần nhất
@dataclass(frozen=True)
class RescueState:
    enabled: bool = True
    hidden_on: date | None = None
    history: dict[str, tuple[str, ...]] = field(default_factory=dict)


# nnkienn: trạng thái cài đặt được backend tính cho ngày hiện tại
@dataclass(frozen=True)
class RescuePreference:
    enabled: bool
    hidden_today: bool


# nnkienn: một món trong kho cùng phần ăn thông dụng và dinh dưỡng đã tính
@dataclass(frozen=True)
class RescueDish:
    dish_id: str
    name_vi: str
    serving: DishServing


# nnkienn: quyết định hiển thị và khung giờ dùng chung cho thiết bị
@dataclass(frozen=True)
class MealRescue:
    day: date
    timezone: str
    preferences: RescuePreference
    window: RescueWindow | None
    show: bool = False
    suggestions: tuple[RescueDish, ...] = ()
    windows: tuple[RescueWindow, ...] = WINDOWS


# nnkienn: tìm khung hiện tại trong giờ địa phương, gồm hai mốc đầu và cuối
def rescue_window(at: time) -> RescueWindow | None:
    return next((window for window in WINDOWS if window.start <= at <= window.end), None)


# nnkienn: chọn phần lớn nhất vừa ngân sách rồi xếp tối đa ba món
def rescue_suggestions(
    dishes: dict[str, Dish], remaining_calories: int, prioritize_protein: bool,
    previous: tuple[str, ...], preferred: str | None = None,
) -> tuple[RescueDish, ...]:
    if remaining_calories < 150:
        return ()
    budget = min(remaining_calories, 500)
    choices = []
    for dish in dishes.values():
        if not dish.suggestible or not dish.steps:
            continue
        serving = max(
            (part for part in dish.portions if 0 < part.item.calories <= budget),
            key=lambda part: part.item.calories, default=None,
        )
        if serving is not None:
            choices.append(RescueDish(dish.id, dish.name_vi, serving))

    # nnkienn: ưu tiên món quen trong các món phù hợp, vẫn giảm lặp món hôm qua
    def rank(choice: RescueDish) -> tuple[bool, bool, float]:
        item = choice.serving.item
        density = (item.macros.protein_g or 0) / item.calories
        score = -density if prioritize_protein else item.calories
        return choice.dish_id in previous, choice.dish_id != preferred, score

    return tuple(sorted(choices, key=rank)[:3])
