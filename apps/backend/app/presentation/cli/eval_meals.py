import json
from collections import Counter
from contextlib import nullcontext
from statistics import median
from time import perf_counter
from uuid import UUID

from pydantic import TypeAdapter

from app.application.health.profile import HEALTH_CONSENT_VERSION
from app.application.nutrition.estimates import DishEstimator
from app.application.nutrition.food_search import FoodSearch
from app.application.nutrition.meals import CatalogFood, FoodPortion, MealService
from app.config import FIXTURE_DIRECTORY
from app.domain.auth.accounts import Actor
from app.domain.errors import DomainError
from app.domain.nutrition.meals import meal_item
from app.domain.ports.llm import Embedder, LLMClient
from app.infrastructure.adapters.meals.catalog import (
    DishRecord,
    build_dishes,
    export_catalog,
    load_foods,
)
from app.presentation.cli.eval_metrics import Scores, errors, percentile, ratio

ACTOR = Actor(UUID(int=1), UUID(int=2), UUID(int=3), True, frozenset(), False)


# nnkienn: hồ sơ giả chỉ đọc, không có phương thức ghi hoặc xác nhận nhật ký
class PreviewStore:
    transaction = staticmethod(nullcontext)

    # nnkienn: tác vụ kiểm thử không dùng hạn mức của người dùng
    async def limit(self, key):
        return None

    # nnkienn: phiên giả dùng phiên bản đồng ý hiện hành
    async def consent_version(self, profile):
        return HEALTH_CONSENT_VERSION

    # nnkienn: chỉ mô phỏng trạng thái đã thiết lập của hồ sơ giả
    async def health_profile(self, profile):
        return (None, profile)

    # nnkienn: không lấy khẩu phần riêng khi so model
    async def portions(self, profile):
        return {}

    # nnkienn: không lấy công thức cá nhân
    async def recipes(self, profile):
        return []


# nnkienn: dựng danh mục đã duyệt bằng đúng công thức dùng tại API
def preview_service(embedder: Embedder | None, store, embedding_model: str) -> MealService:
    foods = load_foods(FIXTURE_DIRECTORY / "foods.json", FIXTURE_DIRECTORY / "food_portions.json")
    records = TypeAdapter(list[DishRecord]).validate_json(
        (FIXTURE_DIRECTORY / "dishes.json").read_bytes()
    )
    dishes = build_dishes(records, foods)
    foods = {
        dish.id: CatalogFood(
            dish.id, dish.portions[0].item.food, dish.aliases,
            tuple(FoodPortion(part.unit, part.item.amount, dish.source)
                  for part in dish.portions if part.size == "medium"),
        ) for dish in dishes.values()
    } | foods
    search = FoodSearch({k: (f.label.name, *f.aliases) for k, f in foods.items()}, embedder)
    profile = PreviewStore()
    return MealService(
        profile, profile, None, profile.limit, foods, search, profile.limit,
        dishes=dishes, tracking=None, exercise_met={}, dish_catalog=export_catalog(dishes),
        estimator=DishEstimator(store, search, embedding_model), photos=None,
    )


# nnkienn: mỗi món chỉ ghép một lần, chỉ đo kcal khi có đủ dự đoán cho cả bữa
async def evaluate_text(meals: MealService, model: LLMClient | None) -> Scores:
    cases = json.loads((FIXTURE_DIRECTORY / "meal_golden_v1.json").read_text())
    correct = predicted = expected = review = failed = 0
    times, pairs = [], []
    for text, labels in cases:
        start = perf_counter()
        try:
            result = await meals.log(ACTOR, text, model, None)
            if result.status != "review" or result.meal is not None:
                raise RuntimeError("Bữa chưa xác nhận bị ghi.")
            items = result.suggestions
        except DomainError:
            items = ()
            failed += 1
        times.append((perf_counter() - start) * 1000)
        want = Counter(key for key, _ in labels if key)
        got = Counter(item.food_id for item in items if item.food_id)
        correct += (want & got).total()
        expected += want.total()
        predicted += got.total()
        review += any(not item.food_id for item in items)
        actual = sum(i.calories for i in items) if items and all(
            i.calories is not None for i in items
        ) else None
        reference = sum(meal_item(meals.foods[k].label, grams).calories for k, grams in labels
                        ) if all(k and grams for k, grams in labels) else None
        pairs.append((reference, actual))
    return {
        "n": len(cases), "tp": correct, "expected": expected, "predicted": predicted,
        "f1": ratio(2 * correct, expected + predicted), "ask": ratio(review, len(cases)),
        "errors": failed, "p50_ms": median(times), "p95_ms": percentile(times, .95),
        **{f"kcal.{k}": v for k, v in errors(pairs).items()},
    }
