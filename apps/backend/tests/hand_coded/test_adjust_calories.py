from datetime import date, timedelta

import pytest

from app.domain.nutrition.calories import WeighIn, adjust_calories

TODAY = date(2026, 12, 15)
NAM = [
    WeighIn(TODAY - timedelta(days=days), weight)
    for days, weight in [(13, 78), (10, 78), (7, 78), (6, 77.85), (3, 77.85), (0, 77.85)]
]


# nnkienn: kiểm tra ranh giới tuần, chu kỳ chỉnh và sàn calo
@pytest.mark.parametrize(
    ("weights", "floor", "adjusted_days", "action", "calories", "change_pct"),
    [
        (NAM, 1500, 7, "decrease", 1730, -0.19),
        (NAM, 1500, 6, "keep", 1880, None),
        (NAM[1:], 1500, None, "insufficient_data", 1880, None),
        (NAM, 1800, None, "decrease", 1800, -0.19),
        (NAM, 1880, None, "keep", 1880, -0.19),
    ],
)
def test_adjust_calories(weights, floor, adjusted_days, action, calories, change_pct):
    last_adjusted = TODAY - timedelta(days=adjusted_days) if adjusted_days is not None else None
    result = adjust_calories(weights, TODAY, 1880, "lose_fat", floor, last_adjusted)
    assert (result.action, result.new_calories, result.weekly_change_pct) == (
        action,
        calories,
        change_pct,
    )
    assert result.reason.strip()
