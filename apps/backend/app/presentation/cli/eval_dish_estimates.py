import asyncio

import httpx
from pydantic import TypeAdapter
from sqlalchemy.ext.asyncio import AsyncSession

from app.application.nutrition.estimates import DishEstimator
from app.application.nutrition.food_search import FoodSearch
from app.config import FIXTURE_DIRECTORY, get_settings
from app.domain.nutrition.estimates import DishEstimate, estimate_eval_metrics
from app.infrastructure.adapters.llm.openai_compatible import (
    OpenAICompatibleEmbedder,
    OpenAICompatibleLLM,
)
from app.infrastructure.adapters.meals.catalog import DishRecord, build_dishes, load_foods
from app.infrastructure.adapters.meals.estimates import SQLEstimateStore
from app.infrastructure.database import create_database_engine


# nnkienn: đo E7 không dùng cache và không cho món đang đo vào ví dụ
async def main() -> None:
    settings = get_settings()
    if not settings.llm_local_base_url or not settings.llm_chat_model:
        raise SystemExit("Cần model cục bộ để chạy E7.")
    root = FIXTURE_DIRECTORY
    foods = load_foods(root / "foods.json", root / "food_portions.json")
    recipes = TypeAdapter(list[DishRecord]).validate_json((root / "dishes.json").read_bytes())
    dishes = build_dishes(recipes, foods)
    engine = create_database_engine(settings)
    results = []
    try:
        async with (
            httpx.AsyncClient(base_url=str(settings.llm_local_base_url), trust_env=False,
                              timeout=httpx.Timeout(25, connect=2)) as client,
            AsyncSession(engine) as db,
        ):
            model = OpenAICompatibleLLM(client, settings.llm_chat_model)
            embedder = OpenAICompatibleEmbedder(client, settings.llm_embedding_model)
            search = FoodSearch({key: (dish.name_vi,) for key, dish in dishes.items()}, embedder)
            estimator = DishEstimator(SQLEstimateStore(db), search, settings.llm_embedding_model)
            await search.build_index(embedder)
            for key, dish in dishes.items():
                known = next(part.item.calories for part in dish.portions if part.size == "medium")
                result = await estimator.analyze(
                    dish.name_vi, {other: d for other, d in dishes.items() if other != key}, model,
                )
                results.append((known, result))
                print(f"{key} | chuẩn {known} | ước tính "
                      f"{result.recipe.label.kcal if result else 'chưa đủ dữ liệu'}")
    finally:
        await engine.dispose()
    check_results(results)


# nnkienn: E7 phải trả đủ kết quả hợp lệ trước khi xét sai số trung vị
def check_results(results: list[tuple[int, DishEstimate | None]]) -> None:
    error, valid_rate, low_rate = estimate_eval_metrics(results)
    print(f"E7 | sai số trung vị {error} | hợp lệ {valid_rate:.1%} | tin thấp {low_rate:.1%}")
    if valid_rate < 0.9:
        raise SystemExit("E7 chưa đạt tỷ lệ món có kết quả hợp lệ ≥ 90%.")
    if error is None or error > 20:
        raise SystemExit("E7 chưa đạt ngưỡng sai số trung vị ≤ 20%.")


if __name__ == "__main__":
    asyncio.run(main())
