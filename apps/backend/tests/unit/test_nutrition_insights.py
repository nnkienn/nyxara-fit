from datetime import date, timedelta

from app.application.meals import rescue_suggestions
from app.config import FIXTURE_DIRECTORY
from app.domain.calories import WeighIn, weight_trend
from app.infrastructure.adapters.meals.catalog import load_foods

FOODS = load_foods(FIXTURE_DIRECTORY / "foods.json", FIXTURE_DIRECTORY / "food_portions.json")
TODAY = date(2026, 12, 7)


# nnkienn: gợi ý ưu tiên đạm, giới hạn 200 g, món nhẹ khi đủ đạm và im lặng khi gần hết calo
def test_rescue_suggestions():
    assert rescue_suggestions(FOODS, 149, True) == ()
    protein = rescue_suggestions(FOODS, 1000, True)
    assert [item.food_id for item in protein] == [
        "muc-nang-nau-bang-nhiet-am", "ca-ro-phi-nuong", "tom-nau-bang-nhiet-am",
    ]
    assert [(item.amount_g, item.calories) for item in protein] == [
        (200, 316), (200, 256), (200, 238),
    ]
    light = rescue_suggestions(FOODS, 160, False)
    assert [(item.food_id, item.amount_g) for item in light] == [
        ("sua-chua-hy-lap-khong-beo-nguyen-vi", 200), ("dau-phu", 200),
        ("tom-nau-bang-nhiet-am", 130),
    ]
    assert all(item.calories <= 160 for item in light)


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
