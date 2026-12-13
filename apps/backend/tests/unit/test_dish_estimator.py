import asyncio
from unittest.mock import Mock

import pytest

from app.application.nutrition.estimates import DishEstimator
from app.application.nutrition.food_search import FoodSearch
from app.domain.nutrition.dishes import Ingredient
from app.domain.nutrition.estimates import checked_trial
from app.domain.nutrition.meals import FoodLabel, MealMacros
from app.domain.ports.llm import Embedder, LLMClient, LLMUnavailable
from app.domain.ports.meals import EstimateStore


# nnkienn: đo song song, kiểm đồng ý một lần và bỏ kết quả khi lần thử lại lỗi
@pytest.mark.anyio
@pytest.mark.parametrize("retry_fails", [False, True])
async def test_estimator_runs_parallel_trials_with_one_retry(monkeypatch, retry_fails):
    estimator = DishEstimator(Mock(spec=EstimateStore), FoodSearch({}, Mock(spec=Embedder)), "fake")
    local, external = Mock(spec=LLMClient), Mock(spec=LLMClient)
    started = asyncio.Event()
    calls = {"local": 0, "external": 0, "consent": 0}
    trial = checked_trial(
        "Món mẫu", "solid", (Ingredient("sample", 100),),
        {"sample": FoodLabel("Mẫu", 200, 100, "g", macros=MealMacros(10, 5, 20))},
    )

    # nnkienn: chỉ thả lỗi model nội bộ khi cả ba lần đo đã chạy tới điểm chờ
    async def measure(name, examples, model, *, allow_backup):
        assert allow_backup == (model is external)
        if model is local:
            calls["local"] += 1
            if calls["local"] == 3:
                started.set()
            await started.wait()
            raise LLMUnavailable
        assert model is external
        calls["external"] += 1
        if retry_fails and calls["external"] == 3:
            raise ValueError("Công thức ngoài miền hợp lệ.")
        return trial

    # nnkienn: kiểm một lần cho cùng hồ sơ kể cả lúc cả ba lần đo cùng lỗi
    async def backup():
        calls["consent"] += 1
        await asyncio.sleep(0)
        return external

    monkeypatch.setattr(estimator, "_trial", measure)
    async with asyncio.timeout(2):
        result = await estimator.analyze("Món mẫu", {}, local, backup)
    assert calls == {"local": 3, "external": 3, "consent": 1}
    if retry_fails:
        assert result is None
    else:
        assert result is not None and result.recipe.label.kcal == 200
