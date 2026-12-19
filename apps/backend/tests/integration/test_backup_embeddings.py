import json
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from functools import partial
from unittest.mock import AsyncMock, Mock
from zoneinfo import ZoneInfo

import httpx
import pytest
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from test_meals import prepare_health, sign_in

from app.application.prompts.dish_estimates import DISH_ANALYSIS_V1
from app.config import Settings
from app.domain.ports.llm import LLMUnavailable
from app.infrastructure.adapters.auth import rate_limiter
from app.infrastructure.adapters.meals.models import usda_foods
from app.presentation.api import dependencies, main
from app.presentation.cli import seed_usda

BACKUP = {
    "llm_backup_base_url": "https://example.invalid/v1", "llm_backup_api_key": "test",
    "llm_backup_model": "chat", "llm_backup_provider": "Hãng mẫu", "llm_backup_daily_limit": 40,
    "llm_backup_embedding_model": "vector-test", "llm_backup_embedding_dimensions": "3",
    "ai_prices_per_million": {
        "chat": (Decimal("0.15"), Decimal("0.60")),
        "vector-test": (Decimal("0.02"), Decimal("0")),
    },
}


# nnkienn: kiểm cấu hình độc lập với các biến AI trong môi trường chạy test
def test_embedding_settings():
    base = dict(database_url="db", redis_url="redis", auth_signing_key="x" * 32)
    empty = Settings(**base, llm_backup_embedding_dimensions="")
    assert empty.llm_backup_embedding_dimensions is None
    assert Settings(**base, **BACKUP).llm_backup_embedding_dimensions == 3
    with pytest.raises(ValidationError, match="LLM_BACKUP_BASE_URL"):
        Settings(**base, llm_backup_embedding_model="vector-test")
    for invalid in (
        {"llm_backup_embedding_dimensions": "0"}, {"llm_backup_embedding_dimensions": "-1"},
        {"llm_backup_embedding_dimensions": "1.5"}, {"llm_backup_embedding_model": ""},
        {"llm_backup_daily_limit": None}, {"llm_backup_api_key": ""},
    ):
        with pytest.raises(ValidationError):
            Settings(**base, **(BACKUP | invalid))


# nnkienn: chặn HTTP cả khi khởi động, ghi nhận riêng truy vấn và lời gọi chat
@pytest.fixture
def requests_to_ai(monkeypatch):
    calls = []

    # nnkienn: kiểm model, số chiều, khóa và trả kết quả đủ cho ba lần phân tích
    def respond(request):
        body = json.loads(request.content)
        calls.append(body)
        if request.url.host == "localhost":
            assert "authorization" not in request.headers
            assert "dimensions" not in body and body["model"] == "bge-m3"
        else:
            assert request.url.host == "example.invalid"
            assert request.headers["authorization"] == "Bearer test"
        if request.url.path == "/v1/embeddings":
            if request.url.host != "localhost":
                assert body["model"] == "vector-test" and body["dimensions"] == 3
            return httpx.Response(200, json={"data": [
                {"index": i, "embedding": [1, 0, 0]} for i in range(len(body["input"]))
            ]})
        assert request.url.path == "/v1/chat/completions" and body["model"] == "chat"
        result = {"0": 991001}
        if body["messages"][0]["content"] == DISH_ANALYSIS_V1:
            result = {"dish_class": "solid", "ingredients": [{"name": "sample", "grams": 100}]}
        return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps(result)}}]})

    settings = Settings(**BACKUP)
    monkeypatch.setattr(main, "get_settings", Mock(return_value=settings))
    monkeypatch.setattr(seed_usda, "get_settings", main.get_settings)
    monkeypatch.setattr(httpx, "AsyncClient", partial(
        httpx.AsyncClient, transport=httpx.MockTransport(respond),
    ))
    return calls


# nnkienn: hạn mức Redis riêng cho ca test theo ai_budget_timezone, gồm cả chỉ mục lúc khởi động
@pytest.fixture
async def quota_day(monkeypatch):
    tz = ZoneInfo("Asia/Ho_Chi_Minh")
    day = datetime.now(UTC) + timedelta(days=9)
    local_day = day.astimezone(tz).date()

    # nnkienn: cố định thời điểm kiểm thử đúng múi giờ yêu cầu
    class FixedClock(datetime):
        # nnkienn: trả thời điểm cố định đã đổi sang múi giờ yêu cầu
        @classmethod
        def now(cls, zone=None):
            return day.astimezone(zone) if zone is not None else day.replace(tzinfo=None)

    monkeypatch.setattr(rate_limiter, "datetime", FixedClock)
    keys = (
        f"fit:llm-backup:{local_day}",
        f"fit:llm-budget:{local_day}",
        f"fit:llm-budget-alert:{local_day}",
    )
    async with main.Redis.from_url(main.get_settings().redis_url) as redis:
        await redis.delete(*keys)
        try:
            yield keys[0]
        finally:
            await redis.delete(*keys)


# nnkienn: seed bằng API và dùng lại đúng model khi tra pgvector trong giao dịch test
async def seed_public_foods(monkeypatch, connection):
    records = [
        {"fdc_id": key, "name": f"Ingredient {key}", "release": "fixture",
         "kcal": 200.0, "protein_g": 10.0, "fat_g": 5.0, "carb_g": 20.0}
        for key in range(991001, 991006)
    ]
    monkeypatch.setattr(seed_usda, "RELEASES", [("fixture", "fixture", "fixture")])
    monkeypatch.setattr(seed_usda, "download", AsyncMock())
    monkeypatch.setattr(seed_usda, "read_release", Mock(return_value=records))
    monkeypatch.setattr(seed_usda, "AsyncSession", Mock(return_value=AsyncSession(
        connection, join_transaction_mode="create_savepoint",
    )))
    await seed_usda.main()
    assert await connection.scalar(select(usda_foods.c.embedding_model).where(
        usda_foods.c.fdc_id == 991001,
    )) == "vector-test"


# nnkienn: mọi đường gọi API ngoài (gồm build_index, seed_usda, tìm, ước tính) dùng chung ngân sách
@pytest.mark.anyio
async def test_backup_search_and_estimate(requests_to_ai, quota_day, auth_case, monkeypatch):
    client, mail, connection = auth_case
    state = client._transport.app.state
    search = state.food_search
    assert state.exercise_retriever.embedder is None
    assert await search.index_task
    assert search.embedder.client is not state.llm_backup.client
    assert not search.embedder.client.trust_env
    assert search.embedder.client.timeout == state.llm_backup.client.timeout
    await seed_public_foods(monkeypatch, connection)
    redis = state.auth_limiter.redis
    budget_key = quota_day.replace("fit:llm-backup:", "fit:llm-budget:")
    baseline_calls = len(requests_to_ai)
    assert baseline_calls >= 2
    assert int(await redis.get(quota_day) or 0) == baseline_calls
    assert int(await redis.get(budget_key) or 0) > 0
    # Đặt lại bộ đếm còn đúng 11 lượt để kiểm đúng ngưỡng 1 lượt tìm + 10 lượt ước tính.
    start_count = BACKUP["llm_backup_daily_limit"] - 11
    await redis.set(quota_day, start_count, ex=120)
    requests_to_ai.clear()

    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    name = "Chả mẫu"
    query = {"q": name}
    dish = {"name": name}
    url = "/profiles/me/ai-preferences"
    assert (await client.get("/foods", params=query, headers=headers)).json() == []
    exact = await client.get("/foods", params={"q": "Cơm trắng"}, headers=headers)
    assert exact.json()[0]["id"] == "com-trang"
    quote = await client.post("/meals/estimate", json=dish, headers=headers)
    assert quote.json()["status"] == "manual"
    log = await client.post("/meals/log", json={"text": name}, headers=headers)
    assert log.json()["suggestions"][0]["candidates"] == []
    with pytest.raises(LLMUnavailable):
        await search.embed_query(name)
    with pytest.raises(LLMUnavailable):
        await search.nearby_examples(name, set(state.fixture_dishes))
    assert not requests_to_ai

    notice = (await client.get(url, headers=headers)).json()["notice"]
    consent = {"notice": notice, "allowed": True}
    assert (await client.put(url, headers=headers, json=consent)).status_code == 200
    assert (await client.get("/foods", params=query, headers=headers)).json()
    assert requests_to_ai[0]["input"] == [name]
    assert int(await redis.get(quota_day) or 0) == start_count + 1

    original = state.settings
    state.settings = original.model_copy(update={"llm_backup_provider": "Hãng mới"})
    assert (await client.get("/foods", params=query, headers=headers)).json() == []
    state.settings = original
    _, other = await sign_in(client, mail)
    assert (await client.get("/foods", params=query, headers=other)).json() == []
    assert (await client.put(url, headers=headers, json={
        "notice": notice, "allowed": False,
    })).status_code == 200
    assert (await client.get("/foods", params=query, headers=headers)).json() == []
    assert (await client.put(url, headers=headers, json=consent)).status_code == 200
    await client.get("/foods", params={"q": "khó thở"}, headers=headers)
    assert len(requests_to_ai) == 1

    quote = await client.post("/meals/estimate", json=dish, headers=headers)
    assert quote.json()["item"]["food"]["nutrition_source"] == "ai_estimate"
    assert [body["input"] for body in requests_to_ai if "input" in body] == [
        [name], [name], ["sample"], ["sample"], ["sample"],
    ]
    assert int(await redis.get(quota_day) or 0) == BACKUP["llm_backup_daily_limit"]
    assert (await client.get("/foods", params=query, headers=headers)).json() == []
    assert len(requests_to_ai) == 11


# nnkienn: thay chỉ mục sau khi duyệt món vẫn giữ kiểm tra đồng ý và tính đủ lượt rebuild vào trần
@pytest.mark.anyio
async def test_published_search(requests_to_ai, quota_day, auth_case, monkeypatch):
    client, mail, _ = auth_case
    state = client._transport.app.state
    assert await state.food_search.index_task
    redis = state.auth_limiter.redis
    before_calls = int(await redis.get(quota_day) or 0)
    requests_to_ai.clear()
    dish = replace(next(iter(state.fixture_dishes.values())), id="approved-test",
                   aliases=("Món đã duyệt",))
    monkeypatch.setattr(dependencies, "approved_dishes", AsyncMock(return_value={dish.id: dish}))
    _, headers = await sign_in(client, mail)
    query = {"q": "Món mẫu"}
    assert (await client.get("/foods", params=query, headers=headers)).json() == []
    assert not requests_to_ai
    consent = {"notice": state.settings.ai_backup_notice, "allowed": True}
    response = await client.put("/profiles/me/ai-preferences", headers=headers, json=consent)
    assert response.status_code == 200
    assert (await client.get("/foods", params=query, headers=headers)).json()
    assert any("Món đã duyệt" in call["input"] for call in requests_to_ai)
    assert requests_to_ai[-1]["input"] == ["Món mẫu"]
    assert int(await redis.get(quota_day) or 0) == before_calls + len(requests_to_ai)


# nnkienn: có Ollama thì cả chỉ mục và câu tìm đều ở local, không cần đồng ý
@pytest.mark.anyio
async def test_local_precedes_backup(requests_to_ai, monkeypatch):
    settings = Settings(**BACKUP, llm_local_base_url="http://localhost:11434/v1",
                        llm_chat_model="chat-local")
    monkeypatch.setattr(main, "get_settings", Mock(return_value=settings))
    app = main.create_app()
    async with main.lifespan(app):
        search = app.state.food_search
        assert await search.index_task
        assert await search.search("Món mẫu", 1)
        assert requests_to_ai[-1]["input"] == ["Món mẫu"]
        assert settings.food_embedding_model == "bge-m3"


# nnkienn: CLI báo thiếu model trước khi tải USDA nếu chỉ cấu hình chat
@pytest.mark.anyio
async def test_seed_requires_embedding_model(monkeypatch):
    settings = Settings(**(BACKUP | {
        "llm_backup_embedding_model": "", "llm_backup_embedding_dimensions": "",
    }))
    monkeypatch.setattr(seed_usda, "get_settings", Mock(return_value=settings))
    with pytest.raises(SystemExit, match="LLM_LOCAL_BASE_URL.*LLM_BACKUP_EMBEDDING_MODEL"):
        await seed_usda.main()
