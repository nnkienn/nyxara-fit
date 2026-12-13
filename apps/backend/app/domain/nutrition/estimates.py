from dataclasses import dataclass, replace
from decimal import Decimal
from statistics import median
from typing import Literal
from uuid import UUID

from app.domain.numbers import round_half_up
from app.domain.nutrition.dishes import Ingredient, recipe_label
from app.domain.nutrition.meals import EstimateError, FoodLabel, meal_item


# nnkienn: nguồn USDA dùng chung lúc nạp, tìm nguyên liệu và tính công thức
@dataclass(frozen=True)
class USDAFood:
    fdc_id: int
    label: FoodLabel


# nnkienn: một công thức hợp lý được quy gram và tính từ bản ghi USDA
@dataclass(frozen=True)
class RecipeTrial:
    dish_class: Literal["solid", "soup"]
    ingredients: tuple[Ingredient, ...]
    label: FoodLabel


# nnkienn: kết quả dùng để xem trước, chọn ghi và đưa vào hàng chờ duyệt
@dataclass(frozen=True)
class DishEstimate:
    id: UUID
    recipe: RecipeTrial
    error: EstimateError


# nnkienn: dữ liệu duyệt tổng hợp, không mang định danh người đã xác nhận
@dataclass(frozen=True)
class DishCandidate:
    estimate: DishEstimate
    profile_count: int
    median_grams: float
    status: Literal["pending", "approved", "rejected"]


# nnkienn: tổng hợp kết quả nhận diện ảnh trong bảy ngày
@dataclass(frozen=True)
class PhotoQuality:
    total: int
    changed: int
    changed_rate: float | None
    needs_review: bool


# nnkienn: khoảng năng lượng của các kịch bản còn hợp lý
@dataclass(frozen=True)
class CalorieRange:
    min_kcal: int
    max_kcal: int


# nnkienn: dùng cỡ lân cận, mở rộng khoảng khi dấu hiệu khẩu phần kém rõ
def photo_calorie_range(
    label: FoodLabel, grams: float, factors: tuple[float, ...], factor: float,
    confidence: Literal["high", "medium", "low"],
) -> CalorieRange:
    index = factors.index(factor)
    span = {"high": 1, "medium": 2, "low": 3}[confidence]
    peak = Decimal(str(grams)) / Decimal(str(factor))
    bounds = (factors[max(0, index - span)], factors[min(len(factors) - 1, index + span)])
    return CalorieRange(*(meal_item(label, float(peak * Decimal(str(value)))).calories
                          for value in bounds))


# nnkienn: khoảng ảnh dùng hai công thức biên từ lượng nguyên liệu nhìn thấy
def photo_recipe_label(
    central: RecipeTrial, low: FoodLabel, high: FoodLabel, *, low_confidence: bool,
) -> FoodLabel:
    minimum = int(round_half_up(low.kcal))
    maximum = int(round_half_up(high.kcal))
    spread = float(round_half_up(100 * (Decimal(str(high.kcal)) - Decimal(str(low.kcal)))
                                 / Decimal(str(central.label.kcal)), 2))
    return replace(central.label, nutrition_source="ai_estimate",
                   estimate_error=EstimateError(spread, low_confidence, minimum, maximum))


# nnkienn: tổng gram công thức là gram khẩu phần và kiểm mật độ theo loại món
def checked_trial(
    name: str, dish_class: Literal["solid", "soup"], ingredients: tuple[Ingredient, ...],
    foods: dict[str, FoodLabel],
) -> RecipeTrial:
    label = recipe_label(name, ingredients, foods)
    lower, upper = (30, 200) if dish_class == "soup" else (20, 600)
    if not 50 <= label.reference_amount <= 1200 or not (
        lower * Decimal(str(label.reference_amount))
        <= Decimal(str(label.kcal)) * 100
        <= upper * Decimal(str(label.reference_amount))
    ):
        raise ValueError("Khối lượng hoặc mật độ năng lượng cần kiểm tra lại.")
    return RecipeTrial(dish_class, ingredients, label)


# nnkienn: giữ nguyên công thức của lần có calo trung vị, đo độ phân tán từ ba công thức
def summarize_estimate(
    key: UUID, trials: tuple[RecipeTrial, RecipeTrial, RecipeTrial],
) -> DishEstimate:
    low, middle, high = sorted(trials, key=lambda trial: trial.label.kcal)
    span = Decimal(str(high.label.kcal)) - Decimal(str(low.label.kcal))
    midpoint = Decimal(str(middle.label.kcal))
    spread = 100 * span / midpoint
    low_confidence = spread > 20
    error = EstimateError(
        float(round_half_up(spread, 2)), low_confidence,
        int(round_half_up(low.label.kcal)) if low_confidence else None,
        int(round_half_up(high.label.kcal)) if low_confidence else None,
    )
    label = replace(middle.label, nutrition_source="ai_estimate", estimate_error=error)
    return DishEstimate(key, replace(middle, label=label), error)


# nnkienn: chỉ nhận gram người dùng đã xác nhận trong khoảng hợp lệ của công thức gốc
def accepts_candidate(estimate: DishEstimate, grams: float) -> bool:
    weight = Decimal(str(estimate.recipe.label.reference_amount))
    return weight <= 2 * Decimal(str(grams)) <= 4 * weight


# nnkienn: dùng trung vị gram của các hồ sơ độc lập để duyệt khẩu phần
def candidate_grams(values: list[float]) -> float:
    return float(round_half_up(median(Decimal(str(value)) for value in values), 2))


# nnkienn: tỉ lệ đổi món theo các bữa ảnh đã có kết quả xác nhận
def photo_quality(total: int, changed: int) -> PhotoQuality:
    rate = float(round_half_up(Decimal(changed) / total, 4)) if total else None
    return PhotoQuality(total, changed, rate, changed * 100 > total * 30)


# nnkienn: tính sai số trung vị và hai tỉ lệ E7 từ cùng số backend
def estimate_eval_metrics(
    results: list[tuple[int, DishEstimate | None]],
) -> tuple[float | None, float, float]:
    valid = [(expected, result) for expected, result in results if result is not None]
    if not valid:
        return None, 0.0, 0.0
    errors = [abs(Decimal(str(result.recipe.label.kcal)) - expected) * 100 / expected
              for expected, result in valid]
    return (
        float(round_half_up(median(errors), 2)),
        len(valid) / len(results),
        sum(result.error.low_confidence for _, result in valid) / len(valid),
    )



# nnkienn: quy gram công thức đã duyệt về đúng khẩu phần trung vị
def approved_ingredients(candidate: DishCandidate) -> tuple[Ingredient, ...]:
    recipe = candidate.estimate.recipe
    factor = Decimal(str(candidate.median_grams)) / Decimal(str(recipe.label.reference_amount))
    return tuple(replace(part, grams=float(Decimal(str(part.grams)) * factor))
                 for part in recipe.ingredients)
