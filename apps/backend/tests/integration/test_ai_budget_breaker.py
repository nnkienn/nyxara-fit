import asyncio
import json
import logging
from datetime import datetime, timedelta
from decimal import Decimal
from functools import partial
from io import BytesIO
from unittest.mock import Mock
from zoneinfo import ZoneInfo

import httpx
import pytest
from PIL import Image
from test_meals import MANUAL, prepare_health, sign_in

from app.config import Settings
from app.domain.ports.llm import LLMQuotaExceeded, LLMUnavailable
from app.infrastructure.adapters.auth import rate_limiter
from app.infrastructure.adapters.llm.metrics import NANO_USD
from app.presentation.api import main as api_main


# nnkienn: tạo ảnh JPEG nhỏ để thử nhánh ảnh chạm trần ngân sách
def _jpeg_bytes() -> bytes:
    buf = BytesIO()
    Image.new("RGB", (24, 24)).save(buf, format="JPEG")
    return buf.getvalue()


# nnkienn: cấu hình trần USD nhỏ, đồng hồ qua 00:00 giờ VN và MockTransport bất đồng bộ có usage
@pytest.fixture
async def budget_env(monkeypatch):
    budget_tz = ZoneInfo("Asia/Ho_Chi_Minh")
    budget_usd = Decimal("0.04")
    prices = {
        "api-chat": (Decimal("1.00"), Decimal("2.00")),
        "api-vision": (Decimal("1.00"), Decimal("2.00")),
    }
    # 23:55+07:00 → 00:05+07:00 (cùng ngày UTC, sang ngày mới theo giờ VN) để kiểm đồng bộ reset.
    day1_now = datetime(2027, 1, 15, 23, 55, tzinfo=budget_tz)
    day2_now = day1_now + timedelta(minutes=10)
    clock_state = {"now": day1_now}

    # nnkienn: đồng hồ điều khiển được để kiểm ranh giới sang ngày mới theo ai_budget_timezone
    class BudgetClock(datetime):
        # nnkienn: trả thời điểm giả lập đúng múi giờ được yêu cầu
        @classmethod
        def now(cls, tz=None):
            current = clock_state["now"]
            return current.astimezone(tz) if tz is not None else current.replace(tzinfo=None)

    monkeypatch.setattr(rate_limiter, "datetime", BudgetClock)

    day1_local = day1_now.date()
    day2_local = day2_now.date()
    redis_keys = [
        f"fit:llm-backup:{day1_local}",
        f"fit:llm-budget:{day1_local}",
        f"fit:llm-budget-alert:{day1_local}",
        f"fit:llm-backup:{day2_local}",
        f"fit:llm-budget:{day2_local}",
        f"fit:llm-budget-alert:{day2_local}",
    ]

    tracker = {
        "billed_usd": Decimal(0),
        "total": 0,
        "vision": 0,
        "retry_500": 0,
        "retry_followup": 0,
        "dense": 0,
    }

    # nnkienn: mô phỏng API bất đồng bộ có ảnh, lỗi 500 cần retry và usage thật lớn hơn ước tính cũ
    async def respond(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(0)
        body = json.loads(request.content)
        tracker["total"] += 1
        model = body["model"]
        if model == "api-vision":
            tracker["vision"] += 1
            prompt_tokens, completion_tokens = 1500, 1000
            tracker["billed_usd"] += (
                Decimal("1.00") * prompt_tokens + Decimal("2.00") * completion_tokens
            ) / 1_000_000
            return httpx.Response(
                200,
                json={
                    "choices": [{"message": {"content": '{"scene":"non_food","items":[]}'}}],
                    "usage": {
                        "prompt_tokens": prompt_tokens,
                        "completion_tokens": completion_tokens,
                    },
                },
            )
        last_content = body.get("messages", [{}])[-1].get("content")
        if last_content == "trigger-retry" and tracker["retry_500"] < 2:
            tracker["retry_500"] += 1
            return httpx.Response(500, json={"error": "upstream"})
        if last_content == "sau-retry":
            tracker["retry_followup"] += 1
        if isinstance(last_content, str) and last_content.startswith("phở bò"):
            tracker["dense"] += 1
            # Usage thật (1100 input, 1400 output) lớn hơn ước tính cũ len/2 nhưng vẫn ≤ cận UTF-8.
            prompt_tokens, completion_tokens = 1100, 1400
        else:
            prompt_tokens, completion_tokens = 300, 400
        tracker["billed_usd"] += (
            Decimal("1.00") * prompt_tokens + Decimal("2.00") * completion_tokens
        ) / 1_000_000
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": '{"ok":true}'}}],
                "usage": {
                    "prompt_tokens": prompt_tokens,
                    "completion_tokens": completion_tokens,
                },
            },
        )

    settings = Settings(
        llm_local_base_url="",
        llm_chat_model="",
        llm_vision_model="",
        llm_backup_base_url="https://budget.invalid/v1",
        llm_backup_model="api-chat",
        llm_backup_vision_model="api-vision",
        llm_backup_provider="Hãng mẫu",
        llm_backup_api_key="test-key",
        llm_backup_daily_limit=500,
        ai_prices_per_million=prices,
        ai_image_input_tokens={"api-vision": 4096},
        ai_daily_budget_usd=budget_usd,
        ai_budget_timezone="Asia/Ho_Chi_Minh",
    )
    monkeypatch.setattr(api_main, "get_settings", Mock(return_value=settings))
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        partial(httpx.AsyncClient, transport=httpx.MockTransport(respond)),
    )

    async with api_main.Redis.from_url(settings.redis_url) as redis:
        await redis.delete(*redis_keys)
        try:
            yield {
                "budget_usd": budget_usd,
                "day1_local": day1_local,
                "day2_local": day2_local,
                "day2_now": day2_now,
                "clock": clock_state,
                "tracker": tracker,
            }
        finally:
            await redis.delete(*redis_keys)


# nnkienn: tách pha đồng thời, pha chạm trần fallback và pha reset đồng bộ 00:00 giờ địa phương
@pytest.mark.anyio
async def test_daily_usd_budget_circuit_breaker_concurrent_and_reset(
    budget_env, auth_case, caplog,
):
    caplog.set_level(logging.WARNING)
    client, mail, _ = auth_case
    state = client._transport.app.state
    redis = state.auth_limiter.redis
    chat_model = state.llm_backup
    vision_model = state.llm_backup_vision
    jpeg = _jpeg_bytes()
    budget_usd = budget_env["budget_usd"]
    budget_nano = int(budget_usd * NANO_USD)
    day1_local = budget_env["day1_local"]
    day2_local = budget_env["day2_local"]
    tracker = budget_env["tracker"]

    # Pha 1: 20 request đồng thời gồm ảnh, retry 500 và chữ nhiều dấu (usage > ước tính cũ len/2).
    async def vision_call():
        try:
            await vision_model.complete_json("Đọc ảnh", "Quan sát", image=jpeg)
            return "ok"
        except LLMQuotaExceeded:
            return "quota"

    # nnkienn: một tác vụ chat kèm retry khi gặp lỗi 500
    async def chat_with_retry():
        try:
            await chat_model.complete_json("Hệ thống", "trigger-retry")
            return "ok"
        except LLMQuotaExceeded:
            return "quota"
        except LLMUnavailable:
            try:
                await chat_model.complete_json("Hệ thống", "sau-retry")
                return "ok"
            except LLMQuotaExceeded:
                return "quota"

    # nnkienn: chuỗi nhiều dấu có usage thật vượt ước tính cũ len/2 nhưng không vượt trần mới
    async def dense_chat():
        try:
            await chat_model.complete_json("Hệ thống", "phở bò " * 200)
            return "ok"
        except LLMQuotaExceeded:
            return "quota"

    # nnkienn: một tác vụ chat thông thường
    async def normal_chat():
        try:
            await chat_model.complete_json("Hệ thống", "Hỏi bình thường")
            return "ok"
        except LLMQuotaExceeded:
            return "quota"

    # nnkienn: chạy hai luồng retry trước để sau-retry còn ngân sách, rồi 18 lượt đồng thời
    retries = await asyncio.gather(*(chat_with_retry() for _ in range(2)))
    tasks = [
        *(vision_call() for _ in range(2)),
        dense_chat(),
        *(normal_chat() for _ in range(15)),
    ]
    assert len(retries) + len(tasks) == 20
    results = retries + await asyncio.gather(*tasks)
    assert "ok" in results and "quota" in results
    assert tracker["vision"] >= 1
    assert tracker["retry_500"] >= 1
    assert tracker["retry_followup"] >= 1
    assert tracker["dense"] >= 1
    assert tracker["billed_usd"] <= budget_usd

    spent_nano = int(await redis.get(f"fit:llm-budget:{day1_local}") or 0)
    assert 0 < spent_nano <= budget_nano
    assert int(await redis.get(f"fit:llm-backup:{day1_local}") or 0) == tracker["total"]

    # Pha 2: đặt bộ đếm Redis đúng bằng trần để kiểm dứt khoát fallback và log cảnh báo 1 lần/ngày.
    await redis.set(f"fit:llm-budget:{day1_local}", budget_nano, ex=300)
    await redis.delete(f"fit:llm-budget-alert:{day1_local}")
    caplog.clear()

    before_fallback = tracker["total"]
    for _ in range(3):
        with pytest.raises(LLMQuotaExceeded):
            await chat_model.complete_json("Hệ thống", "Chặn sau trần")
    assert tracker["total"] == before_fallback
    alerts = [r for r in caplog.records if r.getMessage() == "ai_daily_budget_reached"]
    assert len(alerts) == 1

    profile, headers = await sign_in(client, mail)
    await prepare_health(client, profile, headers)
    prefs = "/profiles/me/ai-preferences"
    notice = (await client.get(prefs, headers=headers)).json()["notice"]
    assert (
        await client.put(prefs, headers=headers, json={"notice": notice, "allowed": True})
    ).is_success

    explicit = await client.post(
        "/coach/messages",
        headers=headers,
        json={"message": "Hôm nay còn bao nhiêu calo?"},
    )
    assert explicit.status_code == 200 and explicit.json()["status"] == "answered"
    opened = await client.post(
        "/coach/messages",
        headers=headers,
        json={"message": "hôm nay tình hình của mình ổn chưa nhỉ"},
    )
    assert opened.status_code == 200 and opened.json()["status"] == "insufficient"

    photo = await client.post(
        "/meals/log/photo",
        headers={**headers, "Content-Type": "image/jpeg"},
        content=jpeg,
    )
    assert photo.status_code == 503 and "nhập tay" in photo.json()["detail"].lower()

    draft = await client.post("/meals/drafts", headers=headers, json={"items": [MANUAL]})
    assert draft.status_code == 201
    confirmed = await client.put(
        f"/meals/{draft.json()['id']}/confirmation", headers=headers,
    )
    assert confirmed.status_code == 200
    assert tracker["total"] == before_fallback

    # Pha 3: qua 00:00 giờ VN (dù vẫn cùng ngày UTC) → cả trần lượt lẫn trần USD cùng mở lại.
    budget_env["clock"]["now"] = budget_env["day2_now"]
    reopened = await chat_model.complete_json("Hệ thống", "Ngày mới")
    assert reopened == '{"ok":true}'
    assert tracker["total"] == before_fallback + 1
    assert int(await redis.get(f"fit:llm-backup:{day2_local}") or 0) == 1
    assert int(await redis.get(f"fit:llm-budget:{day2_local}") or 0) > 0


# nnkienn: gom cả 20 lượt (ảnh, retry 500, chữ nhiều dấu) vào một đợt, không xếp trước nhánh retry:
# không vượt trần USD và mọi lượt chỉ kết thúc bằng kết quả, hết hạn mức hoặc rơi về luồng không AI
@pytest.mark.anyio
async def test_daily_usd_budget_single_burst_never_exceeds_cap(budget_env, auth_case):
    client, _, _ = auth_case
    state = client._transport.app.state
    redis = state.auth_limiter.redis
    chat_model = state.llm_backup
    vision_model = state.llm_backup_vision
    jpeg = _jpeg_bytes()
    budget_usd = budget_env["budget_usd"]
    budget_nano = int(budget_usd * NANO_USD)
    day1_local = budget_env["day1_local"]
    tracker = budget_env["tracker"]

    # nnkienn: mỗi lượt chỉ được kết thúc bằng kết quả hoặc LLMQuotaExceeded/LLMUnavailable
    async def call(kind: str) -> str:
        try:
            if kind == "vision":
                await vision_model.complete_json("Đọc ảnh", "Quan sát", image=jpeg)
            elif kind == "retry":
                try:
                    await chat_model.complete_json("Hệ thống", "trigger-retry")
                except LLMUnavailable:
                    await chat_model.complete_json("Hệ thống", "sau-retry")
            elif kind == "dense":
                await chat_model.complete_json("Hệ thống", "phở bò " * 200)
            else:
                await chat_model.complete_json("Hệ thống", "Hỏi bình thường")
            return "ok"
        except LLMQuotaExceeded:
            return "quota"
        except LLMUnavailable:
            return "unavailable"

    kinds = ["retry"] * 2 + ["vision"] * 2 + ["dense"] + ["normal"] * 15
    results = await asyncio.gather(*(call(kind) for kind in kinds))
    assert len(results) == 20 and "ok" in results
    assert tracker["billed_usd"] <= budget_usd
    spent_nano = int(await redis.get(f"fit:llm-budget:{day1_local}") or 0)
    assert 0 < spent_nano <= budget_nano
