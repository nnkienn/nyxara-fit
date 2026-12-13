from datetime import date
from uuid import uuid4

import pytest

from app.domain.nutrition.dishes import Ingredient
from app.domain.nutrition.energy import nutrition_day, summarize_nutrition
from app.domain.nutrition.estimates import accepts_candidate, checked_trial, summarize_estimate
from app.domain.nutrition.meals import FoodLabel, MealMacros, meal_item, meal_warnings
from app.presentation.cli.eval_dish_estimates import check_results

LABEL = FoodLabel("Mẫu", 200, 100, "g", macros=MealMacros(10, 5, 20))


# nnkienn: tính tay ba lần, lấy đúng công thức trung vị và khoảng khi độ tin thấp
def test_estimate_median_and_plausibility():
    # nnkienn: thử nhiều lượng từ cùng một nguyên liệu tham chiếu
    def ingredients(grams):
        return (Ingredient("sample", grams),)

    trials = tuple(checked_trial("Mẫu", "solid", ingredients(grams), {"sample": LABEL})
                   for grams in (150, 50, 100))
    estimate = summarize_estimate(uuid4(), trials)
    assert estimate.recipe.label.kcal == 200
    assert estimate.recipe.label.macros.protein_g == 10
    assert estimate.error.percent == 100 and estimate.error.low_confidence
    assert (estimate.error.min_kcal, estimate.error.max_kcal) == (100, 300)
    assert meal_item(estimate.recipe.label, 150).estimate_error.max_kcal == 450
    assert accepts_candidate(estimate, 50) and accepts_candidate(estimate, 200)
    assert not accepts_candidate(estimate, 49) and not accepts_candidate(estimate, 201)
    with pytest.raises(ValueError):
        checked_trial("Mẫu", "solid", ingredients(49), {"sample": LABEL})
    with pytest.raises(ValueError):
        checked_trial("Mẫu", "soup", ingredients(100),
                      {"sample": FoodLabel("Mẫu", 201, 100, "g", macros=MealMacros(1, 1, 1))})


# nnkienn: E7 loại mẫu ít kết quả dù sai số bằng 0, nhận đúng biên 90% và 20%
def test_e7_valid_rate():
    trial = checked_trial("Mẫu", "solid", (Ingredient("sample", 100),), {"sample": LABEL})
    estimate = summarize_estimate(uuid4(), (trial, trial, trial))
    with pytest.raises(SystemExit, match="90%"):
        check_results([(200, estimate)] * 8 + [(200, None)] * 2)
    check_results([(250, estimate)] * 9 + [(250, None)])
    with pytest.raises(SystemExit, match="20%"):
        check_results([(300, estimate)] * 10)


# nnkienn: cờ nhập vượt biên và ngày có thể ghi thiếu chỉ áp dụng ngày đã qua
def test_meal_warnings_and_underlogged_days():
    assert meal_warnings((meal_item(LABEL, 25), meal_item(LABEL, 400)), 0) == ()
    warnings = meal_warnings((meal_item(LABEL, 1050),), 3000)
    assert [item.code for item in warnings] == [
        "portion_out_of_range", "item_over_2000", "day_over_5000",
    ]
    yesterday = date(2026, 12, 9)
    today = date(2026, 12, 10)
    missing = nutrition_day(yesterday, 800, 799, 1900, today=today)
    assert missing.status == "possibly_underlogged"
    assert nutrition_day(today, 800, 799, 1900, today=today).status == "within_target"
    assert summarize_nutrition((missing,)).days_in_target == 0
