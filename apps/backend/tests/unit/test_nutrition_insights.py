from datetime import date, timedelta

from pydantic import TypeAdapter

from app.config import FIXTURE_DIRECTORY
from app.domain.nutrition.calories import WeighIn, weight_trend
from app.domain.nutrition.meal_rescue import rescue_suggestions
from app.infrastructure.adapters.meals.catalog import DishRecord, build_dishes, load_foods

FOODS = load_foods(FIXTURE_DIRECTORY / "foods.json", FIXTURE_DIRECTORY / "food_portions.json")
DISHES = build_dishes(
    TypeAdapter(list[DishRecord]).validate_json((FIXTURE_DIRECTORY / "dishes.json").read_bytes()),
    FOODS,
)
TODAY = date(2026, 12, 7)


# nnkienn: xếp theo đạm/calo, đẩy món hôm qua xuống cuối và chỉ dùng phần vừa ngân sách
def test_rescue_suggestions():
    assert rescue_suggestions(DISHES, 149, True, ()) == ()
    protein = rescue_suggestions(DISHES, 1000, True, ())
    assert [item.dish_id for item in protein][:2] == ["uc-ga-luoc", "tom-luoc"]
    assert all(item.serving.item.calories <= 500 for item in protein)
    rotated = rescue_suggestions(DISHES, 1000, True, ("uc-ga-luoc", "tom-luoc"))
    assert not {"uc-ga-luoc", "tom-luoc"} & {item.dish_id for item in rotated}
    light = rescue_suggestions(DISHES, 160, False, ())
    calories = [item.serving.item.calories for item in light]
    assert len(light) == 3 and calories == sorted(calories) and max(calories) <= 160


# nnkienn: chênh chỉ tính khi lần trước trong 7 ngày, xu hướng cần đủ 3 lần cân mỗi tuần
def test_weight_trend():
    def day(n):
        return TODAY - timedelta(days=n)

    assert weight_trend([], TODAY).latest is None
    gap = weight_trend([WeighIn(day(0), 70.4), WeighIn(day(8), 70.0)], TODAY)
    assert gap.day_change_kg is None and gap.trend_kg is None and not gap.fluctuation
    readings = [WeighIn(day(n), kg) for n, kg in
                [(0, 70.7), (2, 70.0), (4, 70.2), (8, 70.6), (10, 70.5), (12, 70.7)]]
    trend = weight_trend([*readings, WeighIn(day(-1), 99)], TODAY)
    assert trend.latest == readings[0]
    assert trend.day_change_kg == 0.7
    assert trend.trend_kg == -0.3 and trend.fluctuation
    small = weight_trend([WeighIn(day(0), 70.4), WeighIn(day(1), 70.0)], TODAY)
    assert small.day_change_kg == 0.4 and not small.fluctuation
