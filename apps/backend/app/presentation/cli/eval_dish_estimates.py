import asyncio

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.domain.nutrition.estimates import DishEstimate, estimate_eval_metrics
from app.infrastructure.adapters.llm.openai_compatible import (
    OpenAICompatibleEmbedder,
    OpenAICompatibleLLM,
)
from app.infrastructure.adapters.meals.estimates import SQLEstimateStore
from app.infrastructure.database import create_database_engine
from app.presentation.cli.eval_meals import preview_service

MIN_VALID = .9
MAX_MDAPE_PCT = 20


# nnkienn: đo E7 không dùng cache và không cho món đang đo vào ví dụ
async def main() -> None:
    settings = get_settings()
    if not settings.llm_local_base_url or not settings.llm_chat_model:
        raise SystemExit("Cần model cục bộ để chạy E7.")
    engine = create_database_engine(settings)
    try:
        async with (
            httpx.AsyncClient(base_url=str(settings.llm_local_base_url), trust_env=False,
                              timeout=httpx.Timeout(25, connect=2)) as client,
            AsyncSession(engine) as db,
        ):
            model = OpenAICompatibleLLM(client, settings.llm_chat_model)
            embedder = OpenAICompatibleEmbedder(client, settings.llm_embedding_model)
            meals = preview_service(embedder, SQLEstimateStore(db), settings.llm_embedding_model)
            await meals.search.build_index(embedder)
            try:
                results = await evaluate_estimates(meals.estimator, meals.dishes, model)
            finally:
                await meals.search.close()
    finally:
        await engine.dispose()
    check_results(results)


# nnkienn: dùng chung E7, mỗi lần bỏ đúng món cần đo khỏi các ví dụ
async def evaluate_estimates(estimator, dishes, model) -> list[tuple[int, DishEstimate | None]]:
    results = []
    for key, dish in dishes.items():
        known = next(part.item.calories for part in dish.portions if part.size == "medium")
        result = await estimator.analyze(
            dish.name_vi, {k: d for k, d in dishes.items() if k != key}, model,
        )
        results.append((known, result))
    return results


# nnkienn: E7 phải trả đủ kết quả hợp lệ trước khi xét sai số trung vị
def check_results(results: list[tuple[int, DishEstimate | None]]) -> None:
    error, valid_rate, low_rate = estimate_eval_metrics(results)
    print(f"E7 | sai số trung vị {error} | hợp lệ {valid_rate:.1%} | tin thấp {low_rate:.1%}")
    if valid_rate < MIN_VALID:
        raise SystemExit("E7 chưa đạt tỷ lệ món có kết quả hợp lệ ≥ 90%.")
    if error is None or error > MAX_MDAPE_PCT:
        raise SystemExit("E7 chưa đạt ngưỡng sai số trung vị ≤ 20%.")


if __name__ == "__main__":
    asyncio.run(main())
